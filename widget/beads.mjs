// MANAGED BY AGENTCANVAS: overwritten on every `agentcanvas` start. Do not edit.
// Adapter around the Beads CLI (`bd`). Beads keeps issues in an embedded Dolt database that is not a plain
// file, so everything goes through `bd ... --json` (array args, no shell). Calls are serialized because the
// embedded database allows one writer at a time. Used by the dev-server plugin and by `agentcanvas watch`.
import fs from 'node:fs'
import path from 'node:path'
import { execFile } from 'node:child_process'

const BD = process.env.AGENTCANVAS_BD || 'bd'
const STATUSES = ['open', 'in_progress', 'blocked', 'deferred', 'closed']
const TYPES = ['task', 'bug', 'feature', 'epic', 'chore']
const ID = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/
const LABEL = /^[^\s,"'\\]{1,60}$/

let chain = Promise.resolve()
export function bd(cwd, args, { actor, timeout = 20000 } = {}) {
  const job = () => new Promise((resolve, reject) => {
    const full = actor ? ['--actor', actor, ...args] : args
    execFile(BD, full, { cwd, timeout, maxBuffer: 20 * 1024 * 1024, env: { ...process.env, NO_COLOR: '1' } }, (err, stdout, stderr) => {
      if (err) { const e = new Error((stderr || stdout || err.message).trim().split('\n')[0] || 'bd failed'); e.code = err.code; e.stderr = stderr; return reject(e) }
      resolve(stdout)
    })
  })
  const p = chain.then(job, job)
  chain = p.catch(() => {})
  return p
}
const json = async (cwd, args, o) => { const out = await bd(cwd, [...args, '--json'], o); return out.trim() ? JSON.parse(out) : null }

// state: ok | no-bd (binary missing) | no-db (not initialised for this project)
export async function status(cwd) {
  try { await bd(cwd, ['where']); return { state: 'ok' } } catch (e) {
    if (e.code === 'ENOENT') return { state: 'no-bd', hint: 'Install Beads: https://github.com/gastownhall/beads' }
    return { state: 'no-db', hint: 'No Beads database here. Run `bd init` in the project directory.' }
  }
}

export async function list(cwd) {
  const [all, ready] = await Promise.all([json(cwd, ['list', '--all', '-n', '0', '--sort', 'updated']), json(cwd, ['ready', '-n', '0'])])
  const readyIds = new Set((ready || []).map((i) => i.id))
  return (all || []).map((i) => ({ ...i, ready: readyIds.has(i.id) }))
}

export async function show(cwd, id) {
  if (!ID.test(id)) throw new Error('bad id')
  const [s, comments] = await Promise.all([json(cwd, ['show', id]), json(cwd, ['comments', id])])
  const issue = Array.isArray(s) ? s[0] : s
  if (!issue) throw new Error('not found')
  return { ...issue, comments: comments || [] }
}

const s = (v, max) => (typeof v === 'string' ? v.slice(0, max) : undefined)

// One write operation from the UI. Only whitelisted fields reach bd; values are single argv entries.
export async function change(cwd, op, b, actor = 'human') {
  const o = { actor }
  const id = b.id
  if (op !== 'create' && !ID.test(String(id || ''))) throw new Error('bad id')
  if (op === 'create') {
    const title = (s(b.title, 300) || '').replace(/[\r\n]+/g, ' ').trim()
    if (!title) throw new Error('title required')
    const args = ['create', title]
    if (b.description) args.push('-d', s(b.description, 20000))
    if (Number.isInteger(b.priority) && b.priority >= 0 && b.priority <= 4) args.push('-p', String(b.priority))
    if (TYPES.includes(b.issue_type)) args.push('-t', b.issue_type)
    if (Array.isArray(b.labels) && b.labels.length) args.push('-l', b.labels.filter((l) => LABEL.test(l)).join(','))
    if (b.external_ref) args.push('--external-ref', s(b.external_ref, 200))
    return json(cwd, args, o)
  }
  if (op === 'update') {
    const args = ['update', id]
    if (typeof b.title === 'string' && b.title.trim()) args.push('--title', s(b.title.replace(/[\r\n]+/g, ' '), 300))
    if (typeof b.description === 'string') args.push('-d', s(b.description, 20000))
    if (typeof b.notes === 'string') args.push('--notes', s(b.notes, 20000))
    if (typeof b.design === 'string') args.push('--design', s(b.design, 20000))
    if (typeof b.acceptance === 'string') args.push('--acceptance', s(b.acceptance, 20000))
    if (STATUSES.includes(b.status) && b.status !== 'closed') args.push('-s', b.status)
    if (Number.isInteger(b.priority) && b.priority >= 0 && b.priority <= 4) args.push('-p', String(b.priority))
    if (TYPES.includes(b.issue_type)) args.push('-t', b.issue_type)
    if (typeof b.assignee === 'string') args.push('-a', s(b.assignee, 100))
    if (args.length === 2) throw new Error('nothing to update')
    return json(cwd, args, o)
  }
  if (op === 'close') return json(cwd, ['close', id, ...(b.reason ? ['--reason', s(b.reason, 500)] : []), ...(b.force ? ['--force'] : [])], o)
  if (op === 'reopen') return json(cwd, ['reopen', id], o)
  if (op === 'comment') {
    const text = (s(b.text, 20000) || '').trim()
    if (!text) throw new Error('text required')
    return json(cwd, ['comments', 'add', id, text], o)
  }
  if (op === 'label') {
    if (!LABEL.test(String(b.label || ''))) throw new Error('bad label')
    return json(cwd, ['update', id, b.remove ? '--remove-label' : '--add-label', b.label], o)
  }
  if (op === 'dep') {
    if (!ID.test(String(b.on || ''))) throw new Error('bad dependency id')
    return bd(cwd, ['dep', b.remove ? 'remove' : 'add', id, b.on], o).then(() => ({ ok: true }))
  }
  throw new Error('unknown operation')
}

// Cheap change detector: newest mtime + file count under .beads (the Dolt files change on every write).
// Looks upward like bd does, so a project subdirectory still finds the database.
export function beadsDir(cwd) {
  for (let d = path.resolve(cwd); ; d = path.dirname(d)) {
    if (fs.existsSync(path.join(d, '.beads'))) return path.join(d, '.beads')
    if (path.dirname(d) === d) return null
  }
}
export function signature(cwd) {
  const root = beadsDir(cwd)
  if (!root) return ''
  let newest = 0, n = 0
  const walk = (d, depth) => {
    let es = []
    try { es = fs.readdirSync(d, { withFileTypes: true }) } catch { return }
    for (const e of es) {
      const p = path.join(d, e.name)
      if (e.isDirectory()) { if (depth < 8) walk(p, depth + 1); continue }
      try { newest = Math.max(newest, fs.statSync(p).mtimeMs); n++ } catch {}
    }
  }
  walk(root, 0)
  return `${newest}:${n}`
}

// What the agent needs to hear about: compare two lists, name the issues that are new or changed.
const keyOf = (i) => [i.title, i.status, i.priority, i.issue_type, i.assignee || '', (i.labels || []).join(','), i.comment_count, i.dependency_count, i.dependent_count, i.description || '', i.updated_at].join('\u0001')
export function diff(prev, next) {
  const before = new Map(prev.map((i) => [i.id, i]))
  const events = []
  for (const i of next) {
    const p = before.get(i.id)
    if (!p) { events.push({ kind: 'new', issue: i }); continue }
    if (keyOf(p) === keyOf(i)) continue
    const what = []
    if (p.status !== i.status) what.push(`status ${p.status} → ${i.status}`)
    if (p.priority !== i.priority) what.push(`priority P${p.priority} → P${i.priority}`)
    if (p.title !== i.title) what.push(`title was "${p.title}"`)
    if ((p.assignee || '') !== (i.assignee || '')) what.push(`assignee ${p.assignee || '—'} → ${i.assignee || '—'}`)
    if ((p.labels || []).join() !== (i.labels || []).join()) what.push(`labels ${(i.labels || []).join(', ') || '—'}`)
    if (p.comment_count !== i.comment_count) what.push(`comments ${p.comment_count} → ${i.comment_count}`)
    if (p.dependency_count !== i.dependency_count || p.dependent_count !== i.dependent_count) what.push('dependencies changed')
    if ((p.description || '') !== (i.description || '')) what.push('description edited')
    events.push({ kind: 'changed', issue: i, what: what.length ? what : ['edited'], newComments: Math.max(0, i.comment_count - p.comment_count) })
  }
  const now = new Set(next.map((i) => i.id))
  for (const p of prev) if (!now.has(p.id)) events.push({ kind: 'gone', issue: p })
  return events
}
