// MANAGED BY AGENTCANVAS: overwritten on every `agentcanvas` start. Do not edit.
// The project wiki: a folder (default ./wiki, or $AGENTCANVAS_WIKI) of Markdown pages with YAML frontmatter and
// [[wikilinks]] (the "LLM wiki" layout). Files are the database: this module only reads and renders them.
import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'

// This file is copied into each board, away from node_modules: load the two parsers from the agentcanvas package itself.
const req = createRequire(process.env.AGENTCANVAS_BIN || import.meta.url)
const MarkdownIt = req('markdown-it')
const matter = req('gray-matter')

export function wikiDir(project) {
  return process.env.AGENTCANVAS_WIKI ? path.resolve(process.env.AGENTCANVAS_WIKI) : path.join(project, 'wiki')
}

function walk(dir, rel = '', out = []) {
  let es = []
  try { es = fs.readdirSync(dir, { withFileTypes: true }) } catch { return out }
  for (const e of es) {
    if (e.name.startsWith('.') || e.name === 'node_modules') continue
    if (e.isDirectory()) walk(path.join(dir, e.name), path.posix.join(rel, e.name), out)
    else if (e.name.endsWith('.md')) out.push(path.posix.join(rel, e.name))
  }
  return out
}

const slugOf = (rel) => path.posix.basename(rel, '.md')

// slug (file name without .md) -> rel path. A duplicate file name is addressed by its path without .md.
function index(dir) {
  const files = walk(dir).sort()
  const by = new Map()
  for (const rel of files) {
    const s = slugOf(rel).toLowerCase()
    by.set(by.has(s) ? rel.slice(0, -3).toLowerCase() : s, rel)
    by.set(rel.slice(0, -3).toLowerCase(), rel)
  }
  return { files, by }
}
const resolveSlug = (idx, target) => idx.by.get(String(target).trim().replace(/\.md$/, '').toLowerCase()) || null

function parse(dir, rel) {
  const raw = fs.readFileSync(path.join(dir, rel), 'utf8')
  const { data, content } = matter(raw)
  const h1 = content.match(/^#\s+(.+)$/m)
  return { fm: data || {}, body: content, title: String(data?.title || h1?.[1] || slugOf(rel)) }
}

const day = (v) => (v instanceof Date ? v.toISOString().slice(0, 10) : v ? String(v).slice(0, 10) : '')
const WIKILINK = /\[\[([^\]|#]+)(?:#[^\]|]*)?(?:\|([^\]]+))?\]\]/g

export function list(dir, q = '') {
  const idx = index(dir)
  const needle = q.trim().toLowerCase()
  const pages = []
  for (const rel of idx.files) {
    let p
    try { p = parse(dir, rel) } catch { continue }
    if (needle && !(p.title + ' ' + (p.fm.tags || []).join(' ') + ' ' + p.body + ' ' + rel).toLowerCase().includes(needle)) continue
    pages.push({ slug: slugOf(rel), rel, title: p.title, type: String(p.fm.type || ''), tags: Array.isArray(p.fm.tags) ? p.fm.tags.map(String) : [], updated: day(p.fm.updated) })
  }
  return pages
}

function backlinksTo(dir, idx, rel) {
  const out = []
  for (const other of idx.files) {
    if (other === rel) continue
    let p; try { p = parse(dir, other) } catch { continue }
    const hit = [...p.body.matchAll(WIKILINK)].some((m) => resolveSlug(idx, m[1]) === rel) ||
      [...p.body.matchAll(/\]\(wiki:([^)\s]+)\)/g)].some((m) => resolveSlug(idx, decodeURIComponent(m[1])) === rel)
    if (hit) out.push({ slug: slugOf(other), rel: other, title: p.title })
  }
  return out
}

export function page(dir, target) {
  const idx = index(dir)
  const rel = resolveSlug(idx, target)
  if (!rel) throw new Error('no such page')
  const p = parse(dir, rel)
  // [[a]] and [[a|label]] become wiki: links (unknown targets stay visibly broken); relative images are served from the wiki folder.
  const body = p.body.replace(WIKILINK, (_, t, label) => {
    const hit = resolveSlug(idx, t)
    const text = (label || t).trim()
    return hit ? `[${text}](wiki:${encodeURIComponent(hit.slice(0, -3))})` : `[${text}](wiki-missing:x)`
  })
  const md = new MarkdownIt({ html: false, linkify: true })   // raw HTML in pages is escaped
  const base = path.posix.dirname(rel)
  md.renderer.rules.link_open = (tokens, i, o, env, self) => {
    const t = tokens[i], href = t.attrGet('href') || ''
    if (href.startsWith('wiki:')) { t.attrSet('href', '#'); t.attrSet('data-wiki', decodeURIComponent(href.slice(5))) }
    else if (href.startsWith('wiki-missing:')) { t.attrSet('href', '#'); t.attrSet('class', 'wk-missing'); t.attrSet('title', 'No such page') }
    else if (/^https?:/.test(href)) { t.attrSet('target', '_blank'); t.attrSet('rel', 'noopener noreferrer') }
    return self.renderToken(tokens, i, o)
  }
  md.renderer.rules.image = (tokens, i, o, env, self) => {
    const t = tokens[i], src = t.attrGet('src') || ''
    if (!/^[a-z][a-z0-9+.-]*:/i.test(src)) t.attrSet('src', '/__agentcanvas/wiki-file?p=' + encodeURIComponent(path.posix.normalize(path.posix.join(base, src))))
    return self.renderToken(tokens, i, o)
  }
  const fm = (k) => (Array.isArray(p.fm[k]) ? p.fm[k].map(String) : p.fm[k] ? [String(p.fm[k])] : [])
  return {
    slug: slugOf(rel), rel, title: p.title, type: String(p.fm.type || ''), tags: fm('tags'), sources: fm('sources'),
    related: fm('related').map((r) => { const hit = resolveSlug(idx, r); return { slug: hit ? slugOf(hit) : r, ok: !!hit } }),
    created: day(p.fm.created), updated: day(p.fm.updated),
    html: md.render(body), backlinks: backlinksTo(dir, idx, rel),
  }
}

// Serve an image from inside the wiki folder only.
export function file(dir, rel) {
  const abs = path.resolve(dir, rel)
  const root = fs.realpathSync(dir)
  const real = fs.realpathSync(abs)
  if (!real.startsWith(root + path.sep) || !/\.(png|jpe?g|gif|svg|webp)$/i.test(real)) throw new Error('forbidden')
  return { abs: real, type: { svg: 'image/svg+xml', png: 'image/png', gif: 'image/gif', webp: 'image/webp' }[real.split('.').pop().toLowerCase()] || 'image/jpeg' }
}

// Change detection: newest mtime and count. The agent's watcher also takes a per-page snapshot to name what changed.
export function signature(dir) {
  let newest = 0, n = 0
  for (const rel of walk(dir)) { try { newest = Math.max(newest, fs.statSync(path.join(dir, rel)).mtimeMs); n++ } catch {} }
  return `${newest}:${n}`
}
export function snapshot(dir) {
  const m = new Map()
  for (const rel of walk(dir)) { try { m.set(rel, fs.statSync(path.join(dir, rel)).mtimeMs) } catch {} }
  return m
}
export const titleOf = (dir, rel) => { try { return parse(dir, rel).title } catch { return slugOf(rel) } }
