// MANAGED BY AGENTCANVAS: overwritten on every `agentcanvas` start. Do not edit.
// Adds a small comments API to the Slidev dev server and pushes live updates.
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { spawn, spawnSync } from 'node:child_process'
import type { IncomingMessage, ServerResponse } from 'node:http'
import * as beads from './beads.mjs'
import * as wiki from './wiki.mjs'

const dir = process.env.AGENTCANVAS_DIR || process.cwd()
const file = path.join(dir, 'comments.json')
const boardsDir = path.dirname(dir) // .agentcanvas/boards; this server serves boardsDir/<active>
const active = path.basename(dir)
const project = process.env.AGENTCANVAS_PROJECT || path.resolve(dir, '..', '..', '..')
const NAME = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/

function listBoards() {
  let names: string[] = []
  try { names = fs.readdirSync(boardsDir, { withFileTypes: true }).filter((e) => e.isDirectory() && NAME.test(e.name)).map((e) => e.name) } catch {}
  return names.sort().map((name) => {
    let title = name, open = 0, mtime = 0
    try {
      const head = fs.readFileSync(path.join(boardsDir, name, 'slides.md'), 'utf8').match(/^---\n([\s\S]*?)\n---/)
      const m = head && head[1].match(/^title:\s*(.+)$/m)
      if (m) title = m[1].trim().replace(/^["']|["']$/g, '')
      mtime = fs.statSync(path.join(boardsDir, name, 'slides.md')).mtimeMs
    } catch {}
    try { open = JSON.parse(fs.readFileSync(path.join(boardsDir, name, 'comments.json'), 'utf8')).comments.filter((c: any) => c.status === 'open').length } catch {}
    return { name, title, active: name === active, open, mtime }
  })
}

type Store = { version: 1; comments: any[] }

function read(): Store {
  try {
    const raw = JSON.parse(fs.readFileSync(file, 'utf8'))
    // Tolerant: one damaged entry must not discard the others.
    const comments = Array.isArray(raw?.comments) ? raw.comments.filter((c: any) => c && typeof c.id === 'string') : []
    return { version: 1, comments }
  } catch {
    return { version: 1, comments: [] }
  }
}

function write(store: Store) {
  const tmp = `${file}.${process.pid}.tmp`
  fs.writeFileSync(tmp, JSON.stringify(store, null, 2) + '\n')
  fs.renameSync(tmp, file) // atomic replace
}

function body(req: IncomingMessage): Promise<any> {
  return new Promise((resolve, reject) => {
    let size = 0
    const chunks: Buffer[] = []
    req.on('data', (c: Buffer) => {
      size += c.length
      if (size > 200_000) { reject(new Error('too large')); req.destroy() } else chunks.push(c)
    })
    req.on('end', () => { try { resolve(JSON.parse(Buffer.concat(chunks).toString() || '{}')) } catch (e) { reject(e) } })
    req.on('error', reject)
  })
}

const str = (v: unknown, max: number) => (typeof v === 'string' ? v.slice(0, max) : '')

function sameOrigin(req: IncomingMessage) {
  const origin = req.headers.origin
  if (!origin) return false // state-changing requests must come from our own page
  try { return new URL(origin).host === req.headers.host } catch { return false }
}

function send(res: ServerResponse, code: number, data: unknown) {
  res.statusCode = code
  res.setHeader('content-type', 'application/json')
  res.setHeader('cache-control', 'no-store')
  res.end(JSON.stringify(data))
}

export default {
  plugins: [{
    name: 'agentcanvas-comments',
    configureServer(server: any) {
      fs.mkdirSync(dir, { recursive: true })
      server.watcher.add(file)
      const notify = (p: string) => {
        // Compare real paths: the watcher reports /private/var/... for a project under a symlinked /var (macOS tmp, symlinked checkouts).
        const real = (x: string) => { try { return fs.realpathSync(x) } catch { return path.resolve(x) } }
        if (path.basename(p) === 'comments.json' && real(path.dirname(p)) === real(dir)) server.ws.send({ type: 'custom', event: 'agentcanvas:comments', data: {} })
      }
      server.watcher.on('change', notify)
      server.watcher.on('add', notify)

      // ---- issues (Beads): read-write view of the project's `bd` database ----
      // The database is not a plain file, so changes are detected by a cheap signature of .beads/ and pushed over the websocket.
      let sig = beads.signature(project)
      const timer = setInterval(() => {
        const now = beads.signature(project)
        if (now !== sig) { sig = now; server.ws.send({ type: 'custom', event: 'agentcanvas:issues', data: {} }) }
      }, 1200)
      timer.unref?.()
      server.httpServer?.on('close', () => clearInterval(timer))

      server.middlewares.use('/__agentcanvas/issues', async (req: IncomingMessage, res: ServerResponse) => {
        try {
          const rest = (req.url || '/').replace(/^\//, '').split('?')[0]
          if (req.method === 'GET') {
            const st = await beads.status(project)
            if (st.state !== 'ok') return send(res, 200, { ...st, issues: [] })
            if (rest) return send(res, 200, await beads.show(project, decodeURIComponent(rest)))
            return send(res, 200, { ...st, issues: await beads.list(project) })
          }
          if (req.method !== 'POST') return send(res, 405, { error: 'method not allowed' })
          if (!sameOrigin(req)) return send(res, 403, { error: 'forbidden origin' })
          const b = await body(req)
          const out = await beads.change(project, rest, b, 'human')
          send(res, 200, { ok: true, result: out })
        } catch (e: any) {
          send(res, 400, { error: String(e?.message || e) })
        }
      })

      // ---- wiki: ./wiki (or $AGENTCANVAS_WIKI), Markdown + YAML frontmatter + [[wikilinks]], read from the files ----
      const wdir = wiki.wikiDir(project)
      let wsig = wiki.signature(wdir)
      const wtimer = setInterval(() => {
        const now = wiki.signature(wdir)
        if (now !== wsig) { wsig = now; server.ws.send({ type: 'custom', event: 'agentcanvas:wiki', data: {} }) }
      }, 1500)
      wtimer.unref?.()
      server.httpServer?.on('close', () => clearInterval(wtimer))

      server.middlewares.use('/__agentcanvas/wiki-file', (req: IncomingMessage, res: ServerResponse) => {
        try {
          const p = new URL(req.url || '/', 'http://x').searchParams.get('p') || ''
          const f = wiki.file(wdir, p)
          res.setHeader('content-type', f.type)
          res.setHeader('cache-control', 'no-store')
          fs.createReadStream(f.abs).pipe(res)
        } catch { send(res, 404, { error: 'not found' }) }
      })

      server.middlewares.use('/__agentcanvas/wiki', (req: IncomingMessage, res: ServerResponse) => {
        try {
          if (req.method !== 'GET') return send(res, 405, { error: 'method not allowed' })
          if (!fs.existsSync(wdir)) return send(res, 200, { exists: false, dir: path.relative(project, wdir) || wdir, pages: [] })
          const u = new URL(req.url || '/', 'http://x')
          const target = decodeURIComponent(u.pathname.replace(/^\//, ''))
          if (target) return send(res, 200, wiki.page(wdir, target))
          send(res, 200, { exists: true, dir: path.relative(project, wdir) || wdir, pages: wiki.list(wdir, u.searchParams.get('q') || '') })
        } catch (e: any) {
          send(res, 404, { error: String(e?.message || e) })
        }
      })

      server.middlewares.use('/__agentcanvas/boards', async (req: IncomingMessage, res: ServerResponse) => {
        try {
          if (req.method === 'GET') return send(res, 200, { active, boards: listBoards() })
          if (req.method !== 'POST') return send(res, 405, { error: 'method not allowed' })
          if (!sameOrigin(req)) return send(res, 403, { error: 'forbidden origin' })
          const b = await body(req)
          const name = str(b.name, 64)
          if (!NAME.test(name) || !fs.existsSync(path.join(boardsDir, name, 'slides.md'))) return send(res, 404, { error: 'no such board' })
          const bin = process.env.AGENTCANVAS_BIN, project = process.env.AGENTCANVAS_PROJECT
          if (!bin || !project) return send(res, 501, { error: 'switching needs the agentcanvas launcher' })
          // The launcher restarts this very server on the other board, so it must outlive us.
          spawn(process.execPath, [bin, 'use', name, '--no-open', '-d', project], { detached: true, stdio: 'ignore' }).unref()
          send(res, 202, { ok: true, name })
        } catch (e: any) {
          send(res, 400, { error: String(e?.message || e) })
        }
      })

      server.middlewares.use('/__agentcanvas/templates', (req: IncomingMessage, res: ServerResponse) => {
        const bin = process.env.AGENTCANVAS_BIN, project = process.env.AGENTCANVAS_PROJECT
        if (!bin || !project) return send(res, 501, { error: 'needs the agentcanvas launcher' })
        const out = spawnSync(process.execPath, [bin, 'templates', '-d', project], { encoding: 'utf8' }).stdout || ''
        send(res, 200, { templates: out.split('\n').filter(Boolean).map((l) => l.trim().split(/\s+/)[0]) })
      })

      server.middlewares.use('/__agentcanvas/new', async (req: IncomingMessage, res: ServerResponse) => {
        try {
          if (req.method !== 'POST') return send(res, 405, { error: 'method not allowed' })
          if (!sameOrigin(req)) return send(res, 403, { error: 'forbidden origin' })
          const b = await body(req)
          const title = str(b.title, 100).replace(/[\r\n]+/g, ' ').trim()
          const template = str(b.template, 64) || 'briefing'
          const brief = str(b.brief, 4000).trim()
          if (!title || !NAME.test(template)) return send(res, 400, { error: 'title and a valid template are required' })
          const bin = process.env.AGENTCANVAS_BIN, project = process.env.AGENTCANVAS_PROJECT
          if (!bin || !project) return send(res, 501, { error: 'needs the agentcanvas launcher' })
          const base = title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'board'
          let name = base
          for (let i = 2; fs.existsSync(path.join(boardsDir, name)); i++) name = `${base}-${i}`
          const args = [bin, 'new', name, '-t', template, '--title', title, '--use', '--no-open', '-d', project]
          if (brief) args.push('--brief', brief)
          spawn(process.execPath, args, { detached: true, stdio: 'ignore' }).unref()
          send(res, 202, { ok: true, name })
        } catch (e: any) {
          send(res, 400, { error: String(e?.message || e) })
        }
      })

      server.middlewares.use('/__agentcanvas/comments', async (req: IncomingMessage, res: ServerResponse) => {
        try {
          const id = (req.url || '/').replace(/^\//, '').split('?')[0]
          if (req.method === 'GET') return send(res, 200, read())
          if (!sameOrigin(req)) return send(res, 403, { error: 'forbidden origin' })
          const b = await body(req)
          const store = read()

          if (req.method === 'POST' && !id) {
            const a = b.anchor || {}
            const c = {
              id: 'c_' + crypto.randomBytes(3).toString('hex'),
              status: 'open',
              author: 'human',
              createdAt: new Date().toISOString(),
              slide: Number(b.slide) || 1,
              slideTitle: str(b.slideTitle, 200),
              anchor: {
                kind: ['text', 'block', 'point'].includes(a.kind) ? a.kind : 'point',
                quote: str(a.quote, 400), before: str(a.before, 120), after: str(a.after, 120), tag: str(a.tag, 20),
                pos: { x: Number(a.pos?.x) || 0, y: Number(a.pos?.y) || 0 },
              },
              note: str(b.note, 4000),
              replies: [],
            }
            store.comments.push(c)
            write(store)
            return send(res, 201, c)
          }

          const c = store.comments.find((x) => x.id === id)
          if (!c) return send(res, 404, { error: 'not found' })
          if (req.method === 'PATCH') {
            if (b.status === 'open' || b.status === 'resolved') c.status = b.status
            if (typeof b.note === 'string') c.note = str(b.note, 4000)
            if (typeof b.reply === 'string' && b.reply.trim()) {
              ;(c.replies ||= []).push({ author: 'human', at: new Date().toISOString(), text: str(b.reply, 4000) })
            }
            write(store)
            return send(res, 200, c)
          }
          if (req.method === 'DELETE') {
            store.comments = store.comments.filter((x) => x.id !== id)
            write(store)
            return send(res, 200, { ok: true })
          }
          send(res, 405, { error: 'method not allowed' })
        } catch (e: any) {
          send(res, 400, { error: String(e?.message || e) })
        }
      })
    },
  }],
}
