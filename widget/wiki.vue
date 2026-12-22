<!-- MANAGED BY AGENTCANVAS: overwritten on every `agentcanvas` start. Do not edit. -->
<!-- Wiki: the project's ./wiki folder (Markdown + YAML frontmatter + [[wikilinks]]) rendered beside the deck. Slides link in with [text](wiki:slug). -->
<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'

type Page = { slug: string; rel: string; title: string; type: string; tags: string[]; updated: string }
type Full = { slug: string; rel: string; title: string; type: string; tags: string[]; sources: string[]; related: { slug: string; ok: boolean }[]; created: string; updated: string; html: string; backlinks: { slug: string; rel: string; title: string }[] }

const props = defineProps<{ open: boolean; side: 'left' | 'right' }>()
const emit = defineEmits<{ (e: 'update:open', v: boolean): void; (e: 'layout', width: number): void; (e: 'drag', x: number | null): void; (e: 'move', side: 'left' | 'right'): void }>()

const loaded = ref(false)
const exists = ref(true)
const dir = ref('wiki')
const pages = ref<Page[]>([])
const q = ref('')
const cur = ref<Full | null>(null)
const trail = ref<string[]>([])   // pages visited, for Back
const err = ref('')
const body = ref<HTMLElement | null>(null)

async function get(path: string) {
  const r = await fetch('/__agentcanvas/wiki' + path, { cache: 'no-store' })
  const j = await r.json().catch(() => ({}))
  if (!r.ok) throw new Error(j.error || String(r.status))
  return j
}
async function loadList() {
  try {
    const j = await get('?q=' + encodeURIComponent(q.value.trim()))
    exists.value = j.exists; dir.value = j.dir; pages.value = j.pages || []; loaded.value = true
    if (!q.value.trim()) all.value = pages.value
  } catch (e: any) { err.value = String(e?.message || e) }
}
const all = ref<Page[]>([])   // unfiltered list: used to recognise wiki links on slides
let timer: ReturnType<typeof setTimeout> | null = null
watch(q, () => { if (timer) clearTimeout(timer); timer = setTimeout(loadList, 250) })

async function show(target: string, push = true) {
  err.value = ''
  try {
    const p: Full = await get('/' + encodeURIComponent(target))
    if (push && cur.value) trail.value.push(cur.value.rel.slice(0, -3))
    cur.value = p
    nextTick(() => body.value && (body.value.scrollTop = 0))
  } catch (e: any) { err.value = `No page "${target}"` }
}
function back() {
  const prev = trail.value.pop()
  if (prev) show(prev, false); else cur.value = null
}
function onBodyClick(ev: MouseEvent) {
  const a = (ev.target as HTMLElement).closest?.('a[data-wiki]') as HTMLElement | null
  if (!a) return
  ev.preventDefault()
  show(a.dataset.wiki!)
}

const groups = computed(() => {
  const m = new Map<string, Page[]>()
  for (const p of pages.value) { const k = p.type || 'pages'; (m.get(k) || m.set(k, []).get(k)!).push(p) }
  return [...m.entries()].sort((a, b) => a[0].localeCompare(b[0]))
})

// ---- links from slides: [text](wiki:slug) and `[[slug]]` ----
const known = computed(() => {
  const s = new Set<string>()
  for (const p of all.value) { s.add(p.slug.toLowerCase()); s.add(p.rel.replace(/\.md$/, '').toLowerCase()) }
  return s
})
function targetOf(el: Element) {
  if (el.tagName === 'A') return decodeURIComponent((el.getAttribute('href') || '').slice(5)).trim()
  const m = (el.textContent || '').trim().match(/^\[\[([^\]|]+)(?:\|[^\]]*)?\]\]$/)
  return m ? m[1].trim() : ''
}
function decorate() {
  const root = document.querySelector('#slide-content')
  if (!root) return
  root.querySelectorAll('a[href^="wiki:"], code').forEach((el) => {
    if (el.closest('.bdi, .bdr-root')) return
    const t = targetOf(el)
    const h = el as HTMLElement
    if (!t) { if (h.dataset.wikiLink) { delete h.dataset.wikiLink; h.classList.remove('bdr-wiki', 'bdr-wiki-missing') } return }
    h.dataset.wikiLink = t
    h.classList.add('bdr-wiki')
    h.classList.toggle('bdr-wiki-missing', loaded.value && !known.value.has(t.toLowerCase().replace(/\.md$/, '')))
    h.classList.toggle('bdr-wiki-sel', !!cur.value && props.open && (cur.value.slug.toLowerCase() === t.toLowerCase() || cur.value.rel.replace(/\.md$/, '').toLowerCase() === t.toLowerCase()))
  })
}
function onSlideClick(ev: MouseEvent) {
  const el = (ev.target as HTMLElement)?.closest?.('[data-wiki-link]') as HTMLElement | null
  if (!el || ev.shiftKey) return   // Shift-click still comments
  ev.preventDefault(); ev.stopPropagation()
  emit('update:open', true)
  trail.value = []; cur.value = null
  show(el.dataset.wikiLink!, false)
}
let deco: MutationObserver | null = null
watch([all, cur, () => props.open], () => nextTick(decorate))

function applyLayout() {
  emit('layout', props.open ? 440 : 0)
  setTimeout(() => window.dispatchEvent(new Event('resize')), 60)
}
// Drag the title to the other half of the screen to move the panel there.
function startDrag(ev: PointerEvent) {
  const move = (e: PointerEvent) => emit('drag', e.clientX)
  const up = (e: PointerEvent) => {
    window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up)
    emit('drag', null)
    if (Math.abs(e.clientX - ev.clientX) > 40) emit('move', e.clientX < window.innerWidth / 2 ? 'left' : 'right')
  }
  window.addEventListener('pointermove', move); window.addEventListener('pointerup', up)
  ev.preventDefault()
}
watch(() => props.open, (o) => { applyLayout(); if (o) loadList() })
function onKey(ev: KeyboardEvent) {
  if (!props.open || ev.key !== 'Escape') return
  if (cur.value) back(); else emit('update:open', false)
}
let poll: ReturnType<typeof setInterval> | null = null
async function refresh() { await loadList(); if (cur.value) { try { cur.value = await get('/' + encodeURIComponent(cur.value.rel.slice(0, -3))) } catch { cur.value = null } } }
onMounted(() => {
  applyLayout()
  loadList()
  window.addEventListener('keydown', onKey)
  document.addEventListener('click', onSlideClick, true)
  ;(import.meta as any).hot?.on('agentcanvas:wiki', refresh)
  poll = setInterval(() => { if (props.open) refresh() }, 5000)
  const attach = () => { const r = document.querySelector('#slide-content'); if (r) { deco = new MutationObserver(() => decorate()); deco.observe(r, { childList: true, subtree: true }); decorate() } else setTimeout(attach, 300) }
  attach()
})
onBeforeUnmount(() => {
  emit('layout', 0)
  window.removeEventListener('keydown', onKey); document.removeEventListener('click', onSlideClick, true)
  deco?.disconnect(); if (poll) clearInterval(poll)
})
</script>

<template>
  <div v-show="open" class="bdi side wiki" :class="side" @keydown.stop @mouseup.stop @mousedown.stop @click.stop>
    <div class="bdi-bar">
      <button v-if="cur" class="bdr-btn" @click="back">← Back</button>
      <b class="bdi-grip" title="Drag to the other side" @pointerdown="startDrag">⠿ Wiki</b>
      <input v-if="!cur" v-model="q" class="bdi-search" placeholder="Search pages…" />
      <span class="grow" />
      <button class="bdr-btn" title="Close (Esc)" @click="emit('update:open', false)">✕</button>
    </div>
    <div v-if="err" class="bdi-err"><span>{{ err }}</span><button class="bdr-btn" @click="err = ''">dismiss</button></div>

    <div v-if="!loaded" class="bdi-empty">Loading…</div>
    <div v-else-if="!exists" class="bdi-empty"><b>No wiki folder yet.</b><br />Create <code>{{ dir }}/</code> with Markdown pages (YAML frontmatter, <code>[[links]]</code>), or point <code>AGENTCANVAS_WIKI</code> at one. <code>agentcanvas man wiki</code> explains.</div>

    <div v-else ref="body" class="bdw-body" @click="onBodyClick">
      <template v-if="cur">
        <h1 class="bdw-h">{{ cur.title }}</h1>
        <!-- the page header (frontmatter) first: what kind of page this is, where it comes from, what it relates to -->
        <div class="bdw-props">
          <template v-if="cur.type"><span class="bdw-k">Type</span><span><span class="bdi-chip">{{ cur.type }}</span></span></template>
          <template v-if="cur.tags.length"><span class="bdw-k">Tags</span><span class="bdi-chips"><span v-for="t in cur.tags" :key="t" class="bdi-chip dim">{{ t }}</span></span></template>
          <template v-if="cur.related.length"><span class="bdw-k">Related</span><span class="bdi-chips"><a v-for="r in cur.related" :key="r.slug" class="bdw-rel" :class="{ miss: !r.ok }" :data-wiki="r.ok ? r.slug : null" href="#">{{ r.slug }}</a></span></template>
          <template v-if="cur.sources.length"><span class="bdw-k">Sources</span><span><div v-for="s in cur.sources" :key="s" class="bdw-src">{{ s }}</div></span></template>
          <template v-if="cur.updated || cur.created"><span class="bdw-k">Dates</span><span class="dim">{{ cur.updated ? 'updated ' + cur.updated : '' }}{{ cur.updated && cur.created ? ' · ' : '' }}{{ cur.created ? 'created ' + cur.created : '' }}</span></template>
          <span class="bdw-k">File</span><span class="dim bdw-src">{{ cur.rel }}</span>
        </div>
        <div class="bdw-md" v-html="cur.html" />
        <template v-if="cur.backlinks.length"><div class="bdi-sec">Linked from</div>
          <div v-for="b in cur.backlinks" :key="b.rel"><a class="bdw-rel" :data-wiki="b.rel.replace(/\.md$/, '')" href="#">{{ b.title }}</a></div></template>
      </template>
      <template v-else>
        <div v-if="!pages.length" class="bdi-none">{{ q ? 'No page matches.' : 'The wiki folder has no pages yet.' }}</div>
        <div v-for="[type, ps] in groups" :key="type" class="bdw-group">
          <div class="bdi-colh">{{ type }} <i>{{ ps.length }}</i></div>
          <a v-for="p in ps" :key="p.rel" class="bdw-row" :data-wiki="p.rel.replace(/\.md$/, '')" href="#">
            <span class="bdi-t">{{ p.title }}</span><span v-if="p.updated" class="dim bdi-id">{{ p.updated }}</span>
          </a>
        </div>
      </template>
    </div>
  </div>
</template>

<style>
.bdi.side.wiki { width: 440px; }
.bdw-body { flex: 1; overflow: auto; padding: 10px 16px 30px; }
.bdw-h { font-size: 22px; margin: 6px 0 10px; }
.bdw-props { display: grid; grid-template-columns: 62px 1fr; gap: 6px 10px; padding: 10px 12px; margin-bottom: 8px; background: #ffffff09; border: 1px solid #ffffff14; border-radius: 8px; font-size: 12px; align-items: baseline; }
.bdw-k { color: #888; text-transform: uppercase !important; letter-spacing: .04em !important; font-size: 10px; }
.bdw-group { margin-bottom: 14px; }
.bdw-row { display: flex; gap: 8px; align-items: baseline; padding: 5px 8px; border-radius: 6px; color: #eee; text-decoration: none; cursor: pointer; }
.bdw-row:hover { background: #ffffff10; }
.bdw-md { line-height: 1.55; margin-top: 10px; }
.bdw-md h1 { display: none; }
.bdw-md ul { list-style: disc; padding-left: 22px; margin: 6px 0; } .bdw-md ol { list-style: decimal; padding-left: 22px; margin: 6px 0; } .bdw-md p { margin: 8px 0; }
.bdw-md h2, .bdw-md h3 { margin: 18px 0 6px; }
.bdw-md a { color: #8cc4ff; } .bdw-md a.wk-missing { color: #ff9a8a; text-decoration: dashed underline; }
.bdw-md img { max-width: 100%; border-radius: 6px; }
.bdw-md pre { background: #0b0c0f; padding: 8px 10px; border-radius: 6px; overflow: auto; }
.bdw-md code { font-family: ui-monospace, monospace; font-size: 12px; background: #ffffff12; padding: 1px 4px; border-radius: 4px; }
.bdw-md pre code { background: none; padding: 0; }
.bdw-md table { border-collapse: collapse; } .bdw-md th, .bdw-md td { border: 1px solid #ffffff22; padding: 3px 8px; }
.bdw-md blockquote { margin: 8px 0; padding-left: 12px; border-left: 3px solid #ffffff33; color: #bbb; }
.bdw-rel { color: #8cc4ff; cursor: pointer; text-decoration: none; } .bdw-rel.miss { color: #888; cursor: default; }
.bdw-src { font-size: 12px; color: #999; word-break: break-all; }
a.bdr-wiki, code.bdr-wiki { cursor: pointer; border-bottom: 1px dotted #7cc4ff; }
a.bdr-wiki:hover, code.bdr-wiki:hover { background: #7cc4ff33; }
.bdr-wiki-missing { border-bottom: 1px dashed #ff7a6a !important; }
.bdr-wiki-sel { background: #7cc4ff44 !important; outline: 1px solid #7cc4ff; border-radius: 3px; }
</style>
