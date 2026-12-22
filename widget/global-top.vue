<!-- MANAGED BY AGENTCANVAS: overwritten on every `agentcanvas` start. Do not edit. -->
<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useNav } from '@slidev/client'
import Issues from './issues.vue'
import Wiki from './wiki.vue'

type Reply = { author: string; at: string; text: string }
type Anchor = { kind: 'text' | 'block' | 'point'; quote: string; before: string; after: string; tag: string; pos: { x: number; y: number } }
type Comment = { id: string; status: 'open' | 'resolved'; author: string; createdAt: string; slide: number; slideTitle: string; anchor: Anchor; note: string; replies: Reply[] }
type Placed = { c: Comment; left: number; top: number; found: boolean; n: number }

const nav = useNav() as any
const active = computed(() => !nav.isPresenter?.value && !nav.isPrintMode?.value && !nav.isEmbedded?.value)

const currentSlideNo = computed(() => nav.currentSlideNo?.value ?? 1)
const total = computed(() => nav.total?.value ?? '')
const boardTitle = ref(document.title.replace(/\s*-\s*Slidev$/, ''))
watch(active, (a) => document.documentElement.classList.toggle('bdr-has-head', !!a), { immediate: true })

type Board = { name: string; title: string; active: boolean; open: number }
const boards = ref<Board[]>([])
const menu = ref(false)
const switching = ref('')
async function loadBoards() {
  try { boards.value = (await (await fetch('/__agentcanvas/boards')).json()).boards || [] } catch {}
}
async function switchTo(b: Board) {
  menu.value = false
  if (b.active || switching.value) return
  switching.value = b.title
  try {
    const r = await fetch('/__agentcanvas/boards', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name: b.name }) })
    if (!r.ok) throw new Error(String(r.status))
  } catch { switching.value = ''; return }
  // The server restarts on the other board (same port). Wait until it answers as that board, then reload.
  for (let i = 0; i < 90; i++) {
    await new Promise((res) => setTimeout(res, 700))
    try {
      const j = await (await fetch('/__agentcanvas/boards', { cache: 'no-store' })).json()
      if (j.active === b.name) return location.reload()
    } catch {}
  }
  switching.value = ''
}

const creating = ref(false)
const templates = ref<string[]>([])
const nb = ref({ title: '', template: 'briefing', brief: '' })
async function openNew() {
  menu.value = false; creating.value = true
  nb.value = { title: '', template: 'briefing', brief: '' }
  try { templates.value = (await (await fetch('/__agentcanvas/templates')).json()).templates || [] } catch {}
}
async function createBoard() {
  const title = nb.value.title.trim()
  if (!title || switching.value) return
  let name = ''
  try {
    const r = await fetch('/__agentcanvas/new', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(nb.value) })
    if (!r.ok) throw new Error(String(r.status))
    name = (await r.json()).name
  } catch { return }
  creating.value = false
  switching.value = title
  for (let i = 0; i < 90; i++) {
    await new Promise((res) => setTimeout(res, 700))
    try {
      const j = await (await fetch('/__agentcanvas/boards', { cache: 'no-store' })).json()
      if (j.active === name) return location.reload()
    } catch {}
  }
  switching.value = ''
}

const tasksOpen = ref(false)
const wikiOpen = ref(false)
// Side panels coexist: Tasks on the left, Wiki on the right by default. Drag a panel's title to the other half to move it;
// two panels never share a side (the other one swaps over). The choice is remembered.
type Side = 'left' | 'right'
const sides = ref<{ tasks: Side; wiki: Side }>({ tasks: 'left', wiki: 'right' })
try { const s = JSON.parse(localStorage.getItem('agentcanvas.sides') || ''); if (s?.tasks && s?.wiki && s.tasks !== s.wiki) sides.value = s } catch {}
const other = (s: Side): Side => (s === 'left' ? 'right' : 'left')
function movePanel(which: 'tasks' | 'wiki', to: Side) {
  const o = which === 'tasks' ? 'wiki' : 'tasks'
  sides.value = { ...sides.value, [which]: to, [o]: other(to) } as any
  try { localStorage.setItem('agentcanvas.sides', JSON.stringify(sides.value)) } catch {}
}
const widths = ref({ tasks: 0, wiki: 0 })
const drag = ref<number | null>(null)
const halfW = () => window.innerWidth / 2   // window globals are not available in templates
watch([widths, sides], () => {
  const w = widths.value, s = sides.value
  const pad = (side: Side) => (s.tasks === side ? w.tasks : 0) + (s.wiki === side ? w.wiki : 0)
  document.documentElement.style.setProperty('--bdr-pl', pad('left') + 'px')
  document.documentElement.style.setProperty('--bdr-pr', pad('right') + 'px')
}, { deep: true, immediate: true })
const taskCount = ref(0)

const comments = ref<Comment[]>([])
const mode = ref(false)   // plain clicks never comment; Shift-click does. The toolbar toggle makes every click comment.
const showResolved = ref(false)
const placed = ref<Placed[]>([])
const draft = ref<null | { anchor: Anchor; left: number; top: number; note: string }>(null)
const openId = ref<string | null>(null)
const reply = ref('')
const draftBox = ref<HTMLTextAreaElement | null>(null)

// Slidev keeps every slide in #slide-content (inactive ones are display:none): scope to the active page.
const root = () =>
  (document.querySelector('#slide-content .slidev-page-active') || document.querySelector('#slide-content')) as HTMLElement | null
const norm = (s: string) => s.replace(/\s+/g, ' ').trim()

// ---- text index: raw text of the slide with node offsets (used to mint and to find) ----
function textIndex(r: HTMLElement) {
  const nodes: { node: Text; start: number }[] = []
  let text = ''
  const w = document.createTreeWalker(r, NodeFilter.SHOW_TEXT)
  for (let n = w.nextNode(); n; n = w.nextNode()) {
    const t = n as Text
    if (t.parentElement?.closest('.bdr-root')) continue
    nodes.push({ node: t, start: text.length })
    text += t.data
  }
  return { nodes, text }
}
function offsetOf(idx: ReturnType<typeof textIndex>, node: Node, off: number) {
  const hit = idx.nodes.find((n) => n.node === node)
  return hit ? hit.start + off : -1
}
function rangeAt(idx: ReturnType<typeof textIndex>, start: number, end: number) {
  // A start belongs to the node that begins at or before it; an END on a node boundary belongs to the
  // node that ends there (not the next one), or the range grows a stray zero-width rect in the neighbour.
  const at = (o: number, isEnd: boolean) => {
    for (const n of idx.nodes) {
      const len = n.node.data.length
      if (isEnd ? o > n.start && o <= n.start + len : o >= n.start && o < n.start + len) return { node: n.node, off: o - n.start }
    }
    return null
  }
  const a = at(start, false), b = at(end, true)
  if (!a || !b) return null
  const r = document.createRange()
  try { r.setStart(a.node, Math.min(a.off, a.node.length)); r.setEnd(b.node, Math.min(b.off, b.node.length)) } catch { return null }
  return r
}

const slideTitle = () => {
  const r = root()
  const h = r?.querySelector('h1, h2, h3')
  return norm(h?.textContent || '')
}
const currentNo = () => nav.currentSlideNo?.value ?? 1

const matchesSlide = (c: Comment, title: string) => (c.slideTitle ? c.slideTitle === title : c.slide === currentNo())

// ---- find an anchor again. Never guess: a missing anchor stays a visible miss. ----
function resolve(c: Comment, r: HTMLElement): { rect: DOMRect | null; range: Range | null } {
  const a = c.anchor
  if (a.kind === 'text') {
    const idx = textIndex(r)
    let best = -1, bestScore = -1, from = 0
    for (;;) {
      const i = idx.text.indexOf(a.quote, from)
      if (i < 0) break
      let score = 0
      const b = idx.text.slice(Math.max(0, i - a.before.length), i)
      for (let k = 1; k <= Math.min(b.length, a.before.length); k++) if (b.slice(-k) === a.before.slice(-k)) score = Math.max(score, k)
      const f = idx.text.slice(i + a.quote.length, i + a.quote.length + a.after.length)
      for (let k = 1; k <= Math.min(f.length, a.after.length); k++) if (f.slice(0, k) === a.after.slice(0, k)) score += k
      if (score > bestScore) { bestScore = score; best = i }
      from = i + 1
    }
    if (best < 0) return { rect: null, range: null }
    const range = rangeAt(idx, best, best + a.quote.length)
    if (!range) return { rect: null, range: null }
    const rects = range.getClientRects()
    return { rect: rects.length ? rects[rects.length - 1] : range.getBoundingClientRect(), range }
  }
  if (a.kind === 'block') {
    const els = Array.from(r.querySelectorAll(a.tag || '*')).filter((e) => !e.closest('.bdr-root'))
    const el = els.find((e) => norm(e.textContent || '').startsWith(a.quote)) as HTMLElement | undefined
    return el ? { rect: el.getBoundingClientRect(), range: null } : { rect: null, range: null }
  }
  const rr = r.getBoundingClientRect()
  return { rect: new DOMRect(rr.left + a.pos.x * rr.width, rr.top + a.pos.y * rr.height, 0, 0), range: null }
}

let raf = 0
function layout() {
  cancelAnimationFrame(raf)
  raf = requestAnimationFrame(() => {
    const r = root()
    const ranges: Range[] = []
    const out: Placed[] = []
    if (r && active.value) {
      const title = slideTitle()
      let n = 0
      for (const c of comments.value) {
        if (!matchesSlide(c, title)) continue
        if (c.status === 'resolved' && !showResolved.value) continue
        n++
        const { rect, range } = resolve(c, r)
        if (rect) {
          if (range && c.status === 'open') ranges.push(range)
          const left = c.anchor.kind === 'text' ? rect.right + 6 : c.anchor.kind === 'block' ? rect.right - 12 : rect.left - 12
          const top = c.anchor.kind === 'point' ? rect.top - 12 : rect.top - 14
          out.push({ c, left: Math.min(Math.max(left, 6), innerWidth - 30), top: Math.min(Math.max(top, 6), innerHeight - 30), found: true, n })
        } else {
          const rr = r.getBoundingClientRect()
          out.push({ c, left: rr.right - 30, top: rr.top + 10 + (n - 1) * 30, found: false, n })
        }
      }
    }
    placed.value = out
    const css = (CSS as any).highlights
    if (css && (window as any).Highlight) {
      if (ranges.length) css.set('bdr', new (window as any).Highlight(...ranges)); else css.delete('bdr')
    }
  })
}

async function api(method: string, path: string, body?: unknown) {
  const res = await fetch('/__agentcanvas/comments' + path, {
    method,
    headers: body ? { 'content-type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  })
  if (!res.ok) throw new Error(await res.text())
  return res.json()
}
async function load() {
  try { comments.value = (await api('GET', '')).comments || [] } catch { /* server not ready */ }
  layout()
}

// ---- creating comments ----
function mintFromSelection(r: HTMLElement): { anchor: Anchor; left: number; top: number } | null {
  const sel = window.getSelection()
  if (!sel || sel.isCollapsed || !sel.rangeCount) return null
  const range = sel.getRangeAt(0)
  if (!r.contains(range.commonAncestorContainer)) return null
  const idx = textIndex(r)
  const s = offsetOf(idx, range.startContainer, range.startOffset)
  const e = offsetOf(idx, range.endContainer, range.endOffset)
  if (s < 0 || e <= s) return null
  const quote = idx.text.slice(s, e)
  if (!quote.trim()) return null
  const rects = range.getClientRects()
  const last = rects.length ? rects[rects.length - 1] : range.getBoundingClientRect()
  const q = quote.slice(0, 400)
  return {
    anchor: { kind: 'text', quote: q, before: idx.text.slice(Math.max(0, s - 60), s), after: idx.text.slice(e, e + 60), tag: '', pos: { x: 0, y: 0 } },
    left: last.right + 8, top: last.top,
  }
}

function mintFromClick(r: HTMLElement, ev: MouseEvent) {
  const rr = r.getBoundingClientRect()
  const pos = { x: (ev.clientX - rr.left) / rr.width, y: (ev.clientY - rr.top) / rr.height }
  let el = ev.target as HTMLElement | null
  while (el && el !== r && !norm(el.textContent || '') && el.tagName !== 'IMG' && el.tagName !== 'SVG') el = el.parentElement
  const bigText = el ? norm(el.textContent || '').length > 120 && el.children.length > 1 : false
  const wrapper = !el || el === r || el.classList?.contains('slidev-page') || el.classList?.contains('slidev-layout') || bigText
  if (wrapper) return { anchor: { kind: 'point', quote: '', before: '', after: '', tag: '', pos } as Anchor, left: ev.clientX + 8, top: ev.clientY }
  const quote = norm(el!.textContent || '').slice(0, 80)
  const b = el!.getBoundingClientRect()
  return { anchor: { kind: 'block', quote, before: '', after: '', tag: el!.tagName.toLowerCase(), pos } as Anchor, left: b.right + 8, top: b.top }
}

function onMouseUp(ev: MouseEvent) {
  if (!active.value) return
  const t = ev.target as HTMLElement
  if (t.closest('.bdr-root')) return
  const r = root()
  if (!r || !r.contains(t)) return
  const onControl = !!t.closest(INTERACTIVE)   // links and buttons in a slide keep working; selecting their text still comments
  // Comments are explicit: Shift-click (or the toolbar toggle). A plain click or a plain text selection does nothing.
  const wantsComment = ev.shiftKey || mode.value
  const m = wantsComment ? (mintFromSelection(r) || (ev.shiftKey || !onControl ? mintFromClick(r, ev) : null)) : null
  if (!m) return
  draft.value = { ...m, note: '', left: Math.min(m.left, innerWidth - 320), top: Math.min(Math.max(m.top, 8), innerHeight - 200) }
  openId.value = null
  nextTick(() => draftBox.value?.focus())
}
const INTERACTIVE = 'a, button, input, select, textarea, summary, label, [role=button], [contenteditable=true]'
function swallow(ev: Event) {
  const shift = (ev as MouseEvent).shiftKey
  if (!active.value || !(mode.value || shift)) return
  const t = ev.target as HTMLElement
  if (t.closest('.bdr-root') || (!shift && t.closest(INTERACTIVE))) return
  if (root()?.contains(t)) { ev.preventDefault(); ev.stopPropagation() }
}
function onKey(ev: KeyboardEvent) {
  if (ev.altKey && ev.code === 'KeyC') { mode.value = !mode.value; ev.preventDefault(); return }
}

async function saveDraft() {
  const d = draft.value
  if (!d || !d.note.trim()) return
  const c = await api('POST', '', { slide: currentNo(), slideTitle: slideTitle(), anchor: d.anchor, note: d.note.trim() })
  draft.value = null
  openId.value = c.id
  await load()
}
async function sendReply(c: Comment) {
  if (!reply.value.trim()) return
  await api('PATCH', '/' + c.id, { reply: reply.value.trim() })
  reply.value = ''
  await load()
}
async function setStatus(c: Comment, status: 'open' | 'resolved') { await api('PATCH', '/' + c.id, { status }); await load() }
async function remove(c: Comment) { await api('DELETE', '/' + c.id); openId.value = null; await load() }

const opened = computed(() => comments.value.find((c) => c.id === openId.value) || null)
const openedPlaced = computed(() => placed.value.find((p) => p.c.id === openId.value) || null)
// Window globals are not available in Vue templates, so the clamping lives here.
const threadStyle = computed(() => {
  const p = openedPlaced.value
  if (!p) return {}
  return { left: Math.max(8, Math.min(p.left + 18, innerWidth - 340)) + 'px', top: Math.max(8, Math.min(p.top, innerHeight - 280)) + 'px' }
})
const openCount = computed(() => placed.value.filter((p) => p.c.status === 'open').length)
const when = (s: string) => new Date(s).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })

let mo: MutationObserver | null = null
onMounted(() => {
  loadBoards()
  load()
  document.addEventListener('mouseup', onMouseUp, true)
  document.addEventListener('click', swallow, true)
  document.addEventListener('mousedown', swallow, true)
  window.addEventListener('keydown', onKey, true)
  window.addEventListener('resize', layout)
  const hot = (import.meta as any).hot
  hot?.on('agentcanvas:comments', load)
  mo = new MutationObserver(layout)
  const attach = () => { const r = root(); if (r) mo!.observe(r, { childList: true, subtree: true, characterData: true }); else setTimeout(attach, 300) }
  attach()
})
onBeforeUnmount(() => {
  document.removeEventListener('mouseup', onMouseUp, true)
  document.removeEventListener('click', swallow, true)
  document.removeEventListener('mousedown', swallow, true)
  window.removeEventListener('keydown', onKey, true)
  window.removeEventListener('resize', layout)
  mo?.disconnect()
})
watch(() => nav.currentSlideNo?.value, () => { openId.value = null; draft.value = null; setTimeout(layout, 50); setTimeout(layout, 450) })
watch([showResolved, comments], layout)
</script>

<template>
  <!-- Teleport out of the scaled slide container: position:fixed is relative to a transformed ancestor otherwise. -->
  <Teleport to="body">
  <div v-if="active" class="bdr-root" :class="{ 'bdr-on': mode }">
    <!-- pins -->
    <button
      v-for="p in placed" :key="p.c.id" class="bdr-pin"
      :class="{ resolved: p.c.status === 'resolved', lost: !p.found, sel: p.c.id === openId }"
      :style="{ left: p.left + 'px', top: p.top + 'px' }"
      :title="p.found ? '' : 'Outdated: the text this comment was on has changed'"
      @click.stop="openId = p.c.id; draft = null"
    >{{ p.c.status === 'resolved' ? '✓' : p.n }}</button>

    <!-- composer -->
    <div v-if="draft" class="bdr-card" :style="{ left: draft.left + 'px', top: draft.top + 'px' }" @keydown.stop @mouseup.stop>
      <div v-if="draft.anchor.quote" class="bdr-quote">{{ draft.anchor.quote }}</div>
      <div v-else class="bdr-quote dim">Note on this position</div>
      <textarea ref="draftBox" v-model="draft.note" rows="3" placeholder="Comment…  (⌘/Ctrl+Enter to save)"
        @keydown.meta.enter.prevent="saveDraft" @keydown.ctrl.enter.prevent="saveDraft" />
      <div class="bdr-row"><button class="bdr-btn" @click="draft = null">Cancel</button><button class="bdr-btn primary" :disabled="!draft.note.trim()" @click="saveDraft">Comment</button></div>
    </div>

    <!-- thread -->
    <div v-if="opened && openedPlaced" class="bdr-card thread" :style="threadStyle" @keydown.stop @mouseup.stop>
      <div v-if="opened.anchor.quote" class="bdr-quote">{{ opened.anchor.quote }}</div>
      <div v-if="!openedPlaced.found" class="bdr-warn">Outdated: the text this comment was on has changed.</div>
      <div class="bdr-msg"><b>You</b> <span class="dim">{{ when(opened.createdAt) }}</span><div>{{ opened.note }}</div></div>
      <div v-for="(r, i) in opened.replies" :key="i" class="bdr-msg" :class="{ agent: r.author !== 'human' }"><b>{{ r.author === 'human' ? 'You' : r.author }}</b> <span class="dim">{{ when(r.at) }}</span><div>{{ r.text }}</div></div>
      <textarea v-model="reply" rows="2" placeholder="Reply…" @keydown.meta.enter.prevent="sendReply(opened)" @keydown.ctrl.enter.prevent="sendReply(opened)" />
      <div class="bdr-row">
        <button class="bdr-btn" @click="remove(opened)">Delete</button>
        <span class="grow" />
        <button class="bdr-btn" @click="openId = null">Close</button>
        <button v-if="reply.trim()" class="bdr-btn primary" @click="sendReply(opened)">Reply</button>
        <button v-if="opened.status === 'open'" class="bdr-btn" @click="setStatus(opened, 'resolved')">Resolve</button>
        <button v-else class="bdr-btn" @click="setStatus(opened, 'open')">Reopen</button>
      </div>
    </div>

    <!-- header: agentcanvas branding; room for the board browser later -->
    <header v-if="active" class="bdr-head">
      <span class="bdr-brand">Agent Canvas</span>
      <span class="bdr-menu">
        <button class="bdr-title" @click="menu = !menu; loadBoards()">Boards <span class="dim">▾</span></button>
        <div v-if="menu" class="bdr-drop">
          <div class="dim bdr-drop-h">Boards (the live one is marked)</div>
          <button v-for="b in boards" :key="b.name" class="bdr-item" :class="{ cur: b.active }" @click="switchTo(b)">
            <span>{{ b.active ? '●' : '○' }} {{ b.title }}</span>
            <span class="dim">{{ b.name }}<template v-if="b.open"> · {{ b.open }} open</template></span>
          </button>
        </div>
      </span>
      <button class="bdr-btn bdr-tasks" :class="{ primary: tasksOpen }" title="Tasks (Beads): read and edit the project's issues; the agent is told about every change" @click="tasksOpen = !tasksOpen; draft = null; openId = null">☑ Tasks<span v-if="taskCount" class="bdr-count">{{ taskCount }}</span></button>
      <button class="bdr-btn bdr-tasks" :class="{ primary: wikiOpen }" title="Wiki: the project's ./wiki pages. Slides link to them with [text](wiki:page)." @click="wikiOpen = !wikiOpen; draft = null; openId = null">📖 Wiki</button>
      <span class="bdr-cur">{{ boardTitle }}</span>
      <button class="bdr-btn" @click="openNew">＋ New board</button>
      <span class="grow" />
      <span class="dim">{{ currentSlideNo }} / {{ total }}</span>
    </header>

    <Issues v-model:open="tasksOpen" :side="sides.tasks" @count="taskCount = $event" @layout="widths.tasks = $event" @drag="drag = $event" @move="movePanel('tasks', $event)" />
    <Wiki v-model:open="wikiOpen" :side="sides.wiki" @layout="widths.wiki = $event" @drag="drag = $event" @move="movePanel('wiki', $event)" />
    <div v-if="drag !== null" class="bdr-drop-zones"><div :class="{ on: drag < halfW() }">left</div><div :class="{ on: drag >= halfW() }">right</div></div>

    <div v-if="creating" class="bdr-modal" @keydown.stop @mouseup.stop>
      <div class="bdr-card bdr-new">
        <b>New board</b>
        <label>Title<input v-model="nb.title" placeholder="e.g. Checkout redesign review" @keydown.enter.prevent="createBoard" /></label>
        <label>Kind
          <select v-model="nb.template"><option v-for="t in templates" :key="t" :value="t">{{ t }}</option></select>
        </label>
        <label>What should it cover? (the agent gets this as a request)
          <textarea v-model="nb.brief" rows="4" placeholder="Goal, what to look at, what you want to decide…" />
        </label>
        <div class="bdr-row"><span class="grow" /><button class="bdr-btn" @click="creating = false">Cancel</button><button class="bdr-btn primary" :disabled="!nb.title.trim()" @click="createBoard">Create and open</button></div>
      </div>
    </div>
    <div v-if="switching" class="bdr-switching">Switching to “{{ switching }}”…</div>

    <!-- toolbar -->
    <div class="bdr-bar" :style="{ right: (sides.tasks === 'right' && tasksOpen ? 392 : sides.wiki === 'right' && wikiOpen ? 452 : 12) + 'px' }">
      <button class="bdr-btn" :class="{ primary: mode }" title="Shift-click anywhere on a slide to comment (select text first to quote it). This button, or Alt+C, makes every click comment instead." @click="mode = !mode; draft = null">
        💬 {{ mode ? 'Every click comments' : 'Shift-click to comment' }}<span v-if="openCount" class="bdr-count">{{ openCount }}</span>
      </button>
      <label class="bdr-chk"><input v-model="showResolved" type="checkbox"> resolved</label>
    </div>
  </div>
  </Teleport>
</template>

<style>
/* make room: the slide area is laid out below the header */
html.bdr-has-head #app { padding-top: 36px; padding-left: var(--bdr-pl, 0px); padding-right: var(--bdr-pr, 0px); box-sizing: border-box; height: 100vh; }
.bdr-drop-zones { position: fixed; inset: 36px 0 0 0; display: flex; z-index: 10; pointer-events: none; }
.bdr-drop-zones > div { flex: 1; display: flex; align-items: center; justify-content: center; color: #fff9; font-size: 22px; border: 3px dashed transparent; }
.bdr-drop-zones > div.on { background: #e5483b22; border-color: #e5483b99; }
.bdr-head { position: fixed; top: 0; left: 0; right: 0; height: 36px; display: flex; align-items: center; gap: 14px; padding: 0 14px; background: #14161a; border-bottom: 1px solid #ffffff1f; pointer-events: auto; }
.bdr-brand { font-weight: 800; font-size: 15px; letter-spacing: .02em; color: #ff7a6a; }
.bdr-brand::before { content: '▤'; margin-right: 6px; opacity: .9; }
.bdr-title { color: #cfd3da; font-size: 13px; background: none; border: 0; cursor: pointer; padding: 4px 6px; border-radius: 6px; font-family: inherit; }
.bdr-title:hover { background: #ffffff14; }
.bdr-menu { position: relative; }
.bdr-cur { color: #cfd3da; font-size: 13px; }
.bdr-modal { position: fixed; inset: 0; display: flex; align-items: center; justify-content: center; background: #000000a0; pointer-events: auto; z-index: 2; }
.bdr-new { position: static; width: 460px; display: flex; flex-direction: column; gap: 10px; }
.bdr-new label { display: flex; flex-direction: column; gap: 4px; font-size: 12px; color: #aaa; }
.bdr-new input, .bdr-new select { padding: 6px 8px; border-radius: 6px; border: 1px solid #ffffff2a; background: #111; color: #eee; font-size: 13px; }
.bdr-drop { position: absolute; top: 32px; left: 0; min-width: 280px; padding: 6px; border-radius: 10px; background: #1d1f24; border: 1px solid #ffffff2a; box-shadow: 0 10px 30px rgba(0,0,0,.6); }
.bdr-drop-h { padding: 4px 8px; font-size: 11px; }
.bdr-item { display: flex; flex-direction: column; align-items: flex-start; width: 100%; padding: 6px 8px; border: 0; border-radius: 6px; background: none; color: #eee; font-size: 13px; cursor: pointer; text-align: left; }
.bdr-item:hover { background: #ffffff14; } .bdr-item.cur { color: #ffd84d; }
.bdr-switching { position: fixed; inset: 36px 0 0 0; display: flex; align-items: center; justify-content: center; background: #000000b0; color: #fff; font-size: 18px; pointer-events: auto; }
::highlight(bdr) { background: rgba(255, 216, 77, 0.35); }
.bdr-root, .bdr-root * { box-sizing: border-box; font-family: ui-sans-serif, system-ui, -apple-system, sans-serif; letter-spacing: normal; text-transform: none; }
.bdr-root { position: fixed; inset: 0; z-index: 2000; pointer-events: none; font-size: 13px; line-height: 1.4; color: #eee; }
.bdr-on { cursor: crosshair; }
.bdr-pin { position: fixed; width: 24px; height: 24px; padding: 0; border: 0; border-radius: 4px 12px 12px 12px; background: #ffd84d; color: #222; font-weight: 700; font-size: 12px; cursor: pointer; pointer-events: auto; box-shadow: 0 2px 6px rgba(0,0,0,.5); transform: rotate(-4deg); }
.bdr-pin.sel { outline: 2px solid #fff; }
.bdr-pin.resolved { background: #5bd48a; opacity: .75; }
.bdr-pin.lost { background: #ff9a8a; border: 2px dashed #7a2a20; }
.bdr-card { position: fixed; width: 320px; padding: 10px; border-radius: 10px; background: #1d1f24; border: 1px solid #ffffff2a; box-shadow: 0 10px 30px rgba(0,0,0,.6); pointer-events: auto; }
.bdr-card textarea { width: 100%; margin: 8px 0; padding: 6px 8px; resize: vertical; border-radius: 6px; border: 1px solid #ffffff2a; background: #111; color: #eee; font-size: 13px; }
.bdr-quote { padding: 4px 8px; border-left: 3px solid #ffd84d; color: #bbb; font-style: italic; max-height: 60px; overflow: hidden; margin-bottom: 6px; }
.bdr-quote.dim, .dim { color: #888; font-style: normal; }
.bdr-warn { color: #ff9a8a; margin-bottom: 6px; }
.bdr-msg { margin: 6px 0; } .bdr-msg.agent { padding-left: 8px; border-left: 3px solid #7cc4ff; }
.bdr-row { display: flex; gap: 6px; align-items: center; } .grow { flex: 1; }
.bdr-btn { padding: 4px 10px; border-radius: 6px; border: 1px solid #ffffff2a; background: #2a2d34; color: #eee; font-size: 12px; cursor: pointer; pointer-events: auto; }
.bdr-btn.primary { background: #e5483b; color: #fff; border-color: #e5483b; font-weight: 600; } .bdr-btn:disabled { opacity: .4; }
.bdr-bar { position: fixed; right: 12px; bottom: 12px; display: flex; gap: 10px; align-items: center; pointer-events: auto; opacity: .55; transition: opacity .15s; }
.bdr-bar:hover, .bdr-on .bdr-bar { opacity: 1; }
.bdr-count { margin-left: 6px; padding: 0 6px; border-radius: 8px; background: #fff; color: #e5483b; }
.bdr-chk { color: #aaa; font-size: 12px; cursor: pointer; }
</style>
