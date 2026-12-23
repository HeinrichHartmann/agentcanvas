// Server lifecycle and comment notifications, without a browser. External Herdr is replaced by a fake `herdr-core`
// on PATH, so the real `agentcanvas watch --herdr` code path runs end to end: comment in, prompt out.
import { test, expect } from '@playwright/test'
import { execFileSync, spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const BIN = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'bin', 'agentcanvas.mjs')
let project, mockDir, url
const watchers = []

const ac = (...a) => execFileSync(process.execPath, [BIN, ...a, '-d', project], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, AGENTCANVAS_NO_OPEN: '1' } })
const acFail = (...a) => { try { ac(...a); return null } catch (e) { return e } }
const info = () => JSON.parse(fs.readFileSync(path.join(project, '.agentcanvas', 'server.json'), 'utf8'))
const alive = (pid) => { try { process.kill(pid, 0); return true } catch { return false } }
const waitFor = async (fn, ms = 20000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await fn()) return; await new Promise((r) => setTimeout(r, 150)) } throw new Error('timeout waiting for: ' + fn) }
const reachable = async (u) => { try { await fetch(u, { signal: AbortSignal.timeout(1500) }); return true } catch { return false } }

// The human's side: the same HTTP API the browser uses.
const api = (p, method = 'GET', body) => fetch(`${url}/__agentcanvas/comments${p}`, { method, headers: { origin: url, 'content-type': 'application/json' }, body: body && JSON.stringify(body) }).then((r) => r.json())
const comment = (note, slide = 2) => api('', 'POST', { slide, slideTitle: 'T', anchor: { kind: 'point', pos: { x: 1, y: 1 } }, note })

// Fake Herdr: `get PANE --json` reports the pane's app, `send --json PANE PROMPT` records the prompt. Behaviour from ctl.json.
const ctl = (o) => fs.writeFileSync(path.join(mockDir, 'ctl.json'), JSON.stringify(o))
const sent = () => { try { return fs.readFileSync(path.join(mockDir, 'sent.log'), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)) } catch { return [] } }

function watch(args, env = {}) {
  const w = spawn(process.execPath, [BIN, 'watch', ...args, '-d', project], { env: { ...process.env, PATH: `${mockDir}:${process.env.PATH}`, HC_TERMINAL_ID: 'pane-1', ...env }, stdio: ['ignore', 'pipe', 'pipe'] })
  w.out = ''; w.err = ''
  w.stdout.on('data', (d) => { w.out += d }); w.stderr.on('data', (d) => { w.err += d })
  w.exited = new Promise((r) => w.on('exit', (code) => r(code)))
  watchers.push(w)
  return w
}

test.describe.configure({ mode: 'serial' })

test.beforeAll(() => {
  project = fs.mkdtempSync(path.join(os.tmpdir(), 'ac-life-'))
  mockDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ac-mock-'))
  execFileSync('git', ['init', '-q'], { cwd: project })
  const mock = path.join(mockDir, 'herdr-core')
  fs.writeFileSync(mock, `#!${process.execPath}
const fs = require('fs'), path = require('path')
const dir = ${JSON.stringify(mockDir)}
let c = {}; try { c = JSON.parse(fs.readFileSync(path.join(dir, 'ctl.json'), 'utf8')) } catch {}
const [cmd, ...rest] = process.argv.slice(2)
if (cmd === 'get') { console.log(JSON.stringify({ status: { app: c.app ?? 'copilot' } })); process.exit(0) }
if (cmd === 'send') {
  if (c.failSend) { console.error('mock: send failed'); process.exit(1) }
  const [, pane, prompt] = rest
  fs.appendFileSync(path.join(dir, 'sent.log'), JSON.stringify({ pane, prompt }) + '\\n')
  console.log(JSON.stringify({ started: true })); process.exit(0)
}
process.exit(2)
`)
  fs.chmodSync(mock, 0o755)
  ctl({})
})

test.afterAll(() => {
  for (const w of watchers) w.kill()
  try { ac('stop') } catch {}
  fs.rmSync(project, { recursive: true, force: true })
  fs.rmSync(mockDir, { recursive: true, force: true })
})

test.describe('server lifecycle', () => {
  test('start, reuse, restart when outdated, switch board, stop', async () => {
    expect(acFail('status')).toBeTruthy()   // nothing running yet
    ac('--no-open', '-p', '4500-4600')
    const first = info()
    url = first.url
    expect(alive(first.pid)).toBe(true)
    expect(await reachable(url)).toBe(true)
    expect(ac('status')).toContain(url)

    // Starting again reuses the same server.
    ac('--no-open')
    expect(info().pid).toBe(first.pid)

    // A server started with other widget files is outdated: it is replaced, and the old process must not linger.
    const j = { ...first, widgetHash: 'stale' }
    fs.writeFileSync(path.join(project, '.agentcanvas', 'server.json'), JSON.stringify(j))
    ac('--no-open')
    const second = info()
    expect(second.pid).not.toBe(first.pid)
    await waitFor(() => !alive(first.pid))
    expect(await reachable(second.url)).toBe(true)
    url = second.url

    // Switching the live board keeps one server, and the old process goes away.
    ac('new', 'other', '-t', 'blank')
    ac('use', 'other')
    const third = info()
    expect(third.board).toBe('other')
    await waitFor(() => !alive(second.pid))
    expect(await reachable(third.url)).toBe(true)
    url = third.url
    ac('use', 'main')
    await waitFor(async () => info().board === 'main' && await reachable(info().url))
    url = info().url

    // Stop: the process and the port are gone, status says so.
    const last = info()
    ac('stop')
    await waitFor(() => !alive(last.pid))
    expect(await reachable(last.url)).toBe(false)
    expect(acFail('status')).toBeTruthy()
    expect(fs.existsSync(path.join(project, '.agentcanvas', 'server.json'))).toBe(false)
  })
})

test.describe('comment notifications', () => {
  test.beforeAll(async () => {
    ac('--no-open', '-p', '4500-4600')
    url = info().url
    await waitFor(() => reachable(url))
  })

  test('watch prints each new human comment and reply, once', async () => {
    const w = watch(['--follow'])
    await waitFor(() => /watching for comments/.test(w.err))   // baseline taken: existing comments count as seen
    const c = await comment('Please tighten this slide.')
    await waitFor(() => /NEW COMMENT/.test(w.out))
    expect(w.out).toContain('tighten this slide')
    ac('reply', c.id, 'Tightened.')   // the agent's own reply is not news
    await api('/' + c.id, 'PATCH', { reply: 'Still too long.' })
    await waitFor(() => /NEW REPLY/.test(w.out))
    expect(w.out).toContain('Still too long.')
    expect(w.out.match(/NEW COMMENT/g)).toHaveLength(1)
    expect(w.out.match(/NEW REPLY/g)).toHaveLength(1)
    w.kill()
    await api('/' + c.id, 'DELETE')
  })

  test('watch without --follow exits on the first event', async () => {
    const w = watch([])
    await waitFor(() => /watching for comments/.test(w.err))
    await comment('One shot.')
    expect(await w.exited).toBe(0)
    expect(w.out).toContain('NEW COMMENT')
  })

  test('--herdr refuses a pane that is not running Copilot, and needs a pane id', async () => {
    ctl({ app: 'zsh' })
    const w = watch(['--herdr'])
    expect(await w.exited).toBe(2)
    expect(w.err).toContain('not running Copilot')
    ctl({})
    const noPane = watch(['--herdr'], { HC_TERMINAL_ID: '' })
    expect(await noPane.exited).toBe(2)
    expect(noPane.err).toContain('HC_TERMINAL_ID')
  })

  test('--herdr forwards comments and human replies as prompts to the pane', async () => {
    const w = watch(['--herdr'])
    await waitFor(() => /watching for human comments/.test(w.err))
    const before = sent().length
    const c = await comment('Use <b>bold</b> & more on this slide', 3)
    await waitFor(() => sent().length === before + 1)
    let p = sent().at(-1)
    expect(p.pane).toBe('pane-1')
    expect(p.prompt).toMatch(new RegExp(`^<agentcanvas-event type="comment" board="main" comment-id="${c.id}" slide="3">New comment: `))
    expect(p.prompt).toContain('&lt;b&gt;bold&lt;/b&gt; &amp; more')   // previews cannot break out of the tag
    expect(p.prompt).toMatch(/<\/agentcanvas-event>$/)

    // The agent's reply does not notify; the human's follow-up does.
    ac('reply', c.id, 'Done.')
    await api('/' + c.id, 'PATCH', { reply: 'Not quite, try again.' })
    await waitFor(() => sent().length >= before + 2)
    expect(sent().length).toBe(before + 2)   // the agent's own reply produced no prompt in between
    p = sent().at(-1)
    expect(p.prompt).toContain(`type="reply"`)
    expect(p.prompt).toContain('New reply: Not quite, try again.')

    // Resolving, or the agent resolving with a reply, is not news.
    ac('reply', c.id, 'Fixed.', '--resolve')

    // Long notes are shortened in the preview. This is also the barrier showing the resolve above sent nothing.
    await comment('x'.repeat(600))
    await waitFor(() => sent().length >= before + 3)
    expect(sent().length).toBe(before + 3)
    expect(sent().at(-1).prompt.length).toBeLessThan(500)
    expect(sent().at(-1).prompt).toContain('…')
    w.kill()
  })

  test('--herdr follows the live board when it is switched', async () => {
    const w = watch(['--herdr'])
    await waitFor(() => /watching for human comments/.test(w.err))
    const before = sent().length
    ac('use', 'other')
    await waitFor(async () => info().board === 'other' && await reachable(info().url))
    url = info().url
    await comment('Comment on the other board.')
    await waitFor(() => sent().length === before + 1)
    expect(sent().at(-1).prompt).toContain('board="other"')
    ac('use', 'main')
    await waitFor(async () => info().board === 'main' && await reachable(info().url))
    url = info().url
    w.kill()
  })

  test('--herdr survives a failing delivery and reports it', async () => {
    const w = watch(['--herdr'])
    await waitFor(() => /watching for human comments/.test(w.err))
    const before = sent().length
    ctl({ failSend: true })
    await comment('Delivery will fail.')
    await waitFor(() => /delivery to pane-1 failed/.test(w.err))
    expect(sent().length).toBe(before)
    ctl({})
    await comment('Delivery works again.')   // the watcher is still alive and delivers
    await waitFor(() => sent().length === before + 1)
    expect(sent().at(-1).prompt).toContain('works again')
    w.kill()
  })
})
