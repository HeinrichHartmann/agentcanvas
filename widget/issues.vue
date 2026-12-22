<!-- MANAGED BY AGENTCANVAS: overwritten on every `agentcanvas` start. Do not edit. -->
<!-- Tasks: a read-write view of the project's Beads (`bd`) database, next to the deck. The agent is told about every change. -->
<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'

type Issue = {
  id: string; title: string; description?: string; notes?: string; design?: string; acceptance_criteria?: string
  status: string; priority: number; issue_type: string; assignee?: string; labels?: string[]; ready?: boolean
  created_at?: string; updated_at?: string; closed_at?: string; close_reason?: string
  dependency_count?: number; dependent_count?: number; comment_count?: number
  dependencies?: { id: string; title: string; status: string; dependency_type?: string }[]
  dependents?: { id: string; title: string; status: string }[]
  comments?: { id: string; author: string; text: string; created_at: string }[]
}

const props = defineProps<{ open: boolean; side: 'left' | 'right' }>()
const emit = defineEmits<{ (e: 'update:open', v: boolean): void; (e: 'count', n: number): void; (e: 'layout', width: number): void; (e: 'drag', x: number | null): void; (e: 'move', side: 'left' | 'right'): void }>()

const state = ref('loading')   // loading | ok | no-bd | no-db
const hint = ref('')
const issues = ref<Issue[]>([])
const err = ref('')
const syncErr = ref('')   // last failed refresh; shown quietly, cleared by the next success
const mode = ref<'side' | 'full'>('side')   // side: compact kanban next to the deck; full: four columns across the page
const fold = ref<Record<string, boolean>>({ closed: true })
const q = ref('')
const sel = ref<string | null>(null)
const detail = ref<Issue | null>(null)
const composing = ref(false)
const nw = ref({ title: '', description: '', priority: 2, issue_type: 'task' })
const newLabel = ref('')
const newDep = ref('')
const newComment = ref('')
const forceId = ref('')

const STATUS = ['open', 'in_progress', 'blocked', 'deferred', 'closed']
const TYPES = ['task', 'bug', 'feature', 'epic', 'chore']
const label: Record<string, string> = { open: 'Open', in_progress: 'In progress', blocked: 'Blocked', deferred: 'Deferred', closed: 'Closed' }

async function call(method: string, path: string, body?: unknown) {
  const r = await fetch('/__agentcanvas/issues' + path, {
    method, headers: body ? { 'content-type': 'application/json' } : undefined, body: body ? JSON.stringify(body) : undefined, cache: 'no-store',
  })
  const j = await r.json().catch(() => ({}))
  if (!r.ok) throw new Error(j.error || String(r.status))
  return j
}
async function load() {
  try {
    const j = await call('GET', '')
    syncErr.value = ''
    state.value = j.state; hint.value = j.hint || ''; issues.value = j.issues || []
    emit('count', issues.value.filter((i) => i.status !== 'closed').length)
    if (sel.value) await loadDetail(sel.value, true)
  } catch (e: any) {
    // A read can collide with a write; keep showing the last good data and let the next refresh retry.
    syncErr.value = String(e?.message || e)
    if (state.value === 'loading' || state.value === 'error') { state.value = 'error'; hint.value = String(e?.message || e) }
  }
}
async function loadDetail(id: string, keep = false) {
  try { const d = await call('GET', '/' + encodeURIComponent(id)); if (sel.value === id) detail.value = d } catch (e: any) { if (!keep) err.value = String(e?.message || e); else { sel.value = null; detail.value = null } }
}
async function act(op: string, body: Record<string, unknown>) {
  err.value = ''
  try { await call('POST', '/' + op, body); await load(); return true } catch (e: any) { err.value = String(e?.message || e); return false }
}

function openIssue(i: Issue) { sel.value = i.id; detail.value = i; composing.value = false; loadDetail(i.id) }
function closeDrawer() { sel.value = null; detail.value = null; forceId.value = '' }

const blocked = (i: Issue) => i.status === 'blocked' || (i.status === 'open' && i.ready === false && (i.dependency_count || 0) > 0)
const col = (i: Issue) => (i.status === 'closed' ? 'closed' : blocked(i) ? 'blocked' : i.status === 'deferred' ? 'deferred' : i.status)
const shown = computed(() => {
  const needle = q.value.trim().toLowerCase()
  return issues.value.filter((i) => !needle || (i.id + ' ' + i.title + ' ' + (i.labels || []).join(' ') + ' ' + (i.assignee || '')).toLowerCase().includes(needle))
})
const byPrio = (a: Issue, b: Issue) => a.priority - b.priority || (b.updated_at || '').localeCompare(a.updated_at || '')
const COLS = [{ key: 'blocked', name: 'Blocked' }, { key: 'open', name: 'Ready' }, { key: 'in_progress', name: 'In progress' }, { key: 'closed', name: 'Closed' }]
const columns = computed(() => COLS.map((c) => {
  const items = shown.value.filter((i) => col(i) === c.key || (c.key === 'open' && col(i) === 'deferred'))
  return { ...c, items: c.key === 'closed' ? items.sort((a, b) => (b.closed_at || b.updated_at || '').localeCompare(a.closed_at || a.updated_at || '')).slice(0, 40) : items.sort(byPrio), total: items.length }
}))

async function create() {
  if (!nw.value.title.trim()) return
  const ok = await act('create', { ...nw.value, title: nw.value.title.trim() })
  if (ok) { composing.value = false; nw.value = { title: '', description: '', priority: 2, issue_type: 'task' } }
}
const field = (i: Issue, k: string, v: unknown) => act('update', { id: i.id, [k]: v })
async function setStatus(i: Issue, s: string) {
  if (s === 'closed') return closeIssue(i)
  if (i.status === 'closed') return act('reopen', { id: i.id }).then(() => s !== 'open' && field(i, 'status', s))
  return field(i, 'status', s)
}
async function closeIssue(i: Issue, force = false) {
  err.value = ''
  try { await call('POST', '/close', { id: i.id, force }); forceId.value = ''; await load() } catch (e: any) {
    err.value = String(e?.message || e)
    if (/blocked|open children|--force/.test(err.value)) forceId.value = i.id
  }
}
const addLabel = async (i: Issue) => { const l = newLabel.value.trim(); if (l && await act('label', { id: i.id, label: l })) newLabel.value = '' }
const addDep = async (i: Issue) => { const d = newDep.value.trim(); if (d && await act('dep', { id: i.id, on: d })) newDep.value = '' }
const posting = ref(false)
const drawerEl = ref<HTMLElement | null>(null)
const commentBox = ref<HTMLTextAreaElement | null>(null)
const jumpToComment = () => { toBottom(); nextTick(() => commentBox.value?.focus()) }
const toBottom = () => nextTick(() => { if (drawerEl.value) drawerEl.value.scrollTop = drawerEl.value.scrollHeight })
// Optimistic: the comment shows up at once (greyed, "sending…"), the button is locked while it is stored, and an error puts the text back.
async function addComment(i: Issue) {
  const text = newComment.value.trim()
  if (!text || posting.value) return
  posting.value = true
  const pending = { id: 'pending-' + Date.now(), author: 'human', text, created_at: new Date().toISOString(), pending: true }
  detail.value = { ...i, comments: [...(i.comments || []), pending] } as Issue
  newComment.value = ''
  toBottom()
  const ok = await act('comment', { id: i.id, text })
  if (!ok) { newComment.value = text; if (detail.value) detail.value = { ...detail.value, comments: (detail.value.comments || []).filter((c: any) => !c.pending) } as Issue }
  posting.value = false
  toBottom()
}

const when = (s?: string) => (s ? new Date(s).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '')
const short = (id: string) => id.split('-').slice(-1)[0]

// The deck makes room for the sidebar (global-top sets the padding); comment pins are re-placed once the layout settled.
function applyLayout() {
  emit('layout', props.open && mode.value === 'side' ? 380 + (detail.value || composing.value ? 440 : 0) : 0)
  setTimeout(() => window.dispatchEvent(new Event('resize')), 60)
}
// Drag the title to the other half of the screen to move the panel there.
function startDrag(ev: PointerEvent) {
  if (mode.value !== 'side') return
  const move = (e: PointerEvent) => emit('drag', e.clientX)
  const up = (e: PointerEvent) => {
    window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up)
    emit('drag', null)
    if (Math.abs(e.clientX - ev.clientX) > 40) emit('move', e.clientX < window.innerWidth / 2 ? 'left' : 'right')
  }
  window.addEventListener('pointermove', move); window.addEventListener('pointerup', up)
  ev.preventDefault()
}
watch([() => props.open, mode, () => !!detail.value, composing], applyLayout)
onMounted(applyLayout)

// ---- Linking: tickets named on a slide open in the sidebar. ----
// Any inline code that is exactly an issue id (full `TakeHome-88m` or just the short part `88m`) and any link
// [text](bd:88m) becomes clickable. The match is exact and short ids must be unique, so ordinary words never turn into links.
function ticketFor(token: string): Issue | null {
  const k = token.trim().toLowerCase()
  if (!k) return null
  const full = issues.value.find((i) => i.id.toLowerCase() === k)
  if (full) return full
  const hits = issues.value.filter((i) => i.id.toLowerCase().endsWith('-' + k))
  return hits.length === 1 ? hits[0] : null
}
function decorate() {
  const root = document.querySelector('#slide-content')
  if (!root) return
  root.querySelectorAll('code, a[href^="bd:"]').forEach((el) => {
    if (el.closest('.bdi, .bdr-root')) return
    const a = el as HTMLAnchorElement
    const token = a.tagName === 'A' ? (a.getAttribute('href') || '').slice(3) : a.textContent || ''
    const issue = ticketFor(token)
    if (issue) { a.dataset.bdTicket = issue.id; a.classList.add('bdr-ticket'); a.classList.toggle('bdr-ticket-sel', sel.value === issue.id); a.title = issue.title }
    else if (a.dataset.bdTicket) { delete a.dataset.bdTicket; a.classList.remove('bdr-ticket', 'bdr-ticket-sel') }
  })
}
function onTicketClick(ev: MouseEvent) {
  const el = (ev.target as HTMLElement)?.closest?.('[data-bd-ticket]') as HTMLElement | null
  if (!el || ev.shiftKey) return   // Shift-click still comments
  const issue = issues.value.find((i) => i.id === el.dataset.bdTicket)
  if (!issue) return
  ev.preventDefault(); ev.stopPropagation()
  emit('update:open', true)
  openIssue(issue)
}
let deco: MutationObserver | null = null
watch([issues, sel], () => nextTick(decorate))

function onKey(ev: KeyboardEvent) {
  if (!props.open || ev.key !== 'Escape') return
  if (composing.value) composing.value = false
  else if (sel.value) closeDrawer()
  else emit('update:open', false)
}
let poll: ReturnType<typeof setInterval> | null = null
onMounted(() => {
  load()
  window.addEventListener('keydown', onKey)
  document.addEventListener('click', onTicketClick, true)
  const attach = () => { const r = document.querySelector('#slide-content'); if (r) { deco = new MutationObserver(() => decorate()); deco.observe(r, { childList: true, subtree: true }); decorate() } else setTimeout(attach, 300) }
  attach()
  const hot = (import.meta as any).hot
  hot?.on('agentcanvas:issues', load)
  // Safety net: a push can be missed (e.g. a read colliding with a write); while the panel is open, refresh every few seconds.
  poll = setInterval(() => { if (props.open) load() }, 4000)
})
onBeforeUnmount(() => { document.removeEventListener('click', onTicketClick, true); deco?.disconnect(); emit('layout', 0); window.removeEventListener('keydown', onKey); if (poll) clearInterval(poll) })
watch(() => props.open, (o) => { if (o) load() })
</script>

<template>
  <div v-show="open" class="bdi" :class="[mode, side]" @keydown.stop @mouseup.stop @mousedown.stop @click.stop>
    <div class="bdi-bar">
      <b class="bdi-grip" title="Drag to the other side" @pointerdown="startDrag">⠿ Tasks</b>
      <input v-model="q" class="bdi-search" placeholder="Search…" />
      <span class="grow" />
      <button class="bdr-btn primary" :disabled="state !== 'ok'" @click="composing = true; sel = null; detail = null">＋ New</button>
      <button class="bdr-btn" :title="mode === 'side' ? 'Expand to a full-page board' : 'Back to the sidebar'" @click="mode = mode === 'side' ? 'full' : 'side'">{{ mode === 'side' ? '⤢' : '⤡' }}</button>
      <button class="bdr-btn" title="Close (Esc)" @click="emit('update:open', false)">✕</button>
    </div>
    <div v-if="err" class="bdi-err"><span>{{ err }}</span>
      <button v-if="forceId" class="bdr-btn" @click="closeIssue(issues.find((x) => x.id === forceId)!, true)">Close anyway</button>
      <button class="bdr-btn" @click="err = ''; forceId = ''">dismiss</button>
    </div>

    <div v-if="syncErr" class="bdi-sync">Could not refresh: {{ syncErr }}</div>
    <div v-if="state === 'loading'" class="bdi-empty">Loading…</div>
    <div v-else-if="state === 'no-bd'" class="bdi-empty"><b>Beads (bd) is not installed.</b><br />{{ hint }}</div>
    <div v-else-if="state === 'no-db'" class="bdi-empty"><b>No Beads database for this project yet.</b><br />Run <code>bd init</code> in the project directory, then reopen this panel.</div>
    <div v-else-if="state === 'error'" class="bdi-empty">Could not reach Beads: {{ hint }}</div>

    <div v-else class="bdi-main">
      <!-- kanban: stacked sections in the sidebar, columns when expanded -->
      <div class="bdi-board">
        <div v-for="c in columns" :key="c.key" class="bdi-col" :class="{ folded: mode === 'side' && fold[c.key] }">
          <div class="bdi-colh" @click="mode === 'side' && (fold[c.key] = !fold[c.key])">
            <span v-if="mode === 'side'" class="dim">{{ fold[c.key] ? '▸' : '▾' }}</span> {{ c.name }} <i>{{ c.total }}</i>
          </div>
          <template v-if="!(mode === 'side' && fold[c.key])">
            <div v-if="!c.items.length" class="bdi-none">—</div>
            <button v-for="i in c.items" :key="i.id" class="bdi-card" :class="{ sel: sel === i.id, done: i.status === 'closed' }" @click="openIssue(i)">
              <div class="bdi-t">{{ i.title }}</div>
              <div class="bdi-meta"><span class="bdi-p" :class="'p' + i.priority">P{{ i.priority }}</span><span class="bdi-chip dim">{{ i.issue_type }}</span><span v-for="l in i.labels || []" :key="l" class="bdi-chip">{{ l }}</span><span v-if="i.comment_count" class="dim">💬 {{ i.comment_count }}</span><span class="grow" /><span class="dim bdi-id">{{ short(i.id) }}</span></div>
            </button>
          </template>
        </div>
      </div>

      <!-- drawer: new issue -->
      <aside v-if="composing" class="bdi-drawer">
        <div class="bdi-dh"><b>New issue</b><span class="grow" /><button class="bdr-btn" title="Close" @click="composing = false">✕</button></div>
        <label>Title<input v-model="nw.title" placeholder="What needs doing?" @keydown.enter.prevent="create" /></label>
        <label>Description<textarea v-model="nw.description" rows="6" placeholder="Context, what done looks like…" /></label>
        <div class="bdi-two">
          <label>Type<select v-model="nw.issue_type"><option v-for="t in TYPES" :key="t">{{ t }}</option></select></label>
          <label>Priority<select v-model.number="nw.priority"><option v-for="p in [0, 1, 2, 3, 4]" :key="p" :value="p">P{{ p }}</option></select></label>
        </div>
        <button class="bdr-btn primary" :disabled="!nw.title.trim()" @click="create">Create</button>
      </aside>

      <!-- drawer: issue -->
      <aside v-else-if="detail" ref="drawerEl" class="bdi-drawer">
        <div class="bdi-dh"><span class="dim">{{ detail.id }}</span><span class="grow" />
          <button class="bdr-btn" title="Jump to the comment box" @click="jumpToComment">💬 Comment</button>
          <button v-if="detail.status !== 'closed'" class="bdr-btn" @click="closeIssue(detail)">Close issue</button>
          <button v-else class="bdr-btn" @click="act('reopen', { id: detail.id })">Reopen</button>
          <button class="bdr-btn" title="Close (Esc)" @click="closeDrawer">✕</button></div>
        <input class="bdi-title" :value="detail.title" @change="field(detail, 'title', ($event.target as HTMLInputElement).value)" />
        <label>Description<textarea :value="detail.description" rows="5" placeholder="Add a description…" @change="field(detail, 'description', ($event.target as HTMLTextAreaElement).value)" /></label>
        <label>Notes<textarea :value="detail.notes" rows="3" placeholder="Working notes" @change="field(detail, 'notes', ($event.target as HTMLTextAreaElement).value)" /></label>
        <label>Acceptance criteria<textarea :value="detail.acceptance_criteria" rows="3" placeholder="How we know it is done" @change="field(detail, 'acceptance', ($event.target as HTMLTextAreaElement).value)" /></label>

        <div class="bdi-props">
          <label>Status<select :value="detail.status" @change="setStatus(detail, ($event.target as HTMLSelectElement).value)"><option v-for="s in STATUS" :key="s" :value="s">{{ label[s] }}</option></select></label>
          <label>Priority<select :value="detail.priority" @change="field(detail, 'priority', Number(($event.target as HTMLSelectElement).value))"><option v-for="p in [0, 1, 2, 3, 4]" :key="p" :value="p">P{{ p }}</option></select></label>
          <label>Type<select :value="detail.issue_type" @change="field(detail, 'issue_type', ($event.target as HTMLSelectElement).value)"><option v-for="t in TYPES" :key="t">{{ t }}</option></select></label>
          <label>Assignee<input :value="detail.assignee" placeholder="unassigned" @change="field(detail, 'assignee', ($event.target as HTMLInputElement).value)" /></label>
        </div>
        <div class="dim bdi-dates">Created {{ when(detail.created_at) }} · Updated {{ when(detail.updated_at) }}<template v-if="detail.closed_at"> · Closed {{ when(detail.closed_at) }}</template></div>

        <div class="bdi-sec">Labels</div>
        <div class="bdi-chips">
          <span v-for="l in detail.labels || []" :key="l" class="bdi-chip">{{ l }} <a @click="act('label', { id: detail.id, label: l, remove: true })">×</a></span>
          <input v-model="newLabel" class="bdi-inline" placeholder="add label" @keydown.enter.prevent="addLabel(detail)" />
        </div>

        <div class="bdi-sec">Depends on</div>
        <div v-for="d in detail.dependencies || []" :key="d.id" class="bdi-dep">
          <a @click="openIssue(d as any)">{{ d.title }}</a><span class="dim"> {{ d.id }} · {{ d.status }}</span><a class="x" @click="act('dep', { id: detail.id, on: d.id, remove: true })">×</a>
        </div>
        <div v-for="d in detail.dependents || []" :key="'r' + d.id" class="bdi-dep"><span class="dim">blocks</span> <a @click="openIssue(d as any)">{{ d.title }}</a><span class="dim"> {{ d.id }}</span></div>
        <input v-model="newDep" class="bdi-inline wide" placeholder="issue id this depends on" @keydown.enter.prevent="addDep(detail)" />

        <div class="bdi-sec">Comments <i>{{ detail.comments?.length || 0 }}</i></div>
        <div v-for="c in detail.comments || []" :key="c.id" class="bdr-msg" :class="{ agent: c.author !== 'human', pending: (c as any).pending }"><b>{{ c.author === 'human' ? 'You' : c.author }}</b> <span class="dim">{{ (c as any).pending ? 'sending…' : when(c.created_at) }}</span><div class="bdi-pre">{{ c.text }}</div></div>
        <textarea ref="commentBox" v-model="newComment" rows="2" placeholder="Comment — the agent sees it  (⌘/Ctrl+Enter)" @keydown.meta.enter.prevent="addComment(detail)" @keydown.ctrl.enter.prevent="addComment(detail)" />
        <button class="bdr-btn primary" :disabled="!newComment.trim() || posting" @click="addComment(detail)">{{ posting ? 'Posting…' : 'Comment' }}</button>
      </aside>
    </div>
  </div>
</template>

<style>
.bdi { position: fixed; top: 36px; right: 0; bottom: 0; left: 0; display: flex; flex-direction: column; background: #101216; color: #eee; pointer-events: auto; font-size: 13px; line-height: 1.4; }
.bdi, .bdi * { box-sizing: border-box; font-family: ui-sans-serif, system-ui, -apple-system, sans-serif; letter-spacing: normal; text-transform: none; }
.bdi.side { width: 380px; z-index: 3; }
.bdi.side.left { left: 0; right: auto; border-right: 1px solid #ffffff1f; }
.bdi.side.right { left: auto; right: 0; border-left: 1px solid #ffffff1f; }
.bdi-bar b, .bdi-bar .bdr-btn { white-space: nowrap; }
.bdi.side .bdi-bar { gap: 8px; padding: 8px 10px; }
.bdi-grip { cursor: grab; user-select: none; touch-action: none; }
.bdi i { font-style: normal; color: #888; margin-left: 4px; }
.bdi-bar { display: flex; align-items: center; gap: 12px; padding: 8px 14px; border-bottom: 1px solid #ffffff1a; background: #14161a; }
.bdi-seg { display: inline-flex; border: 1px solid #ffffff2a; border-radius: 7px; overflow: hidden; }
.bdi-seg button { padding: 4px 10px; border: 0; background: none; color: #bbb; cursor: pointer; font-size: 12px; }
.bdi-seg button.on { background: #ffffff1c; color: #fff; }
.bdi-search, .bdi input, .bdi select, .bdi textarea { padding: 5px 8px; border-radius: 6px; border: 1px solid #ffffff2a; background: #0b0c0f; color: #eee; font-size: 13px; }
.bdi-search { width: 130px; flex: 1; max-width: 220px; }
.bdi.side .bdi-main { flex-direction: column; }
.bdi.side .bdi-board { display: flex; flex-direction: column; grid-template-columns: none; overflow: auto; padding: 8px; gap: 8px; flex: 1; }
.bdi.side .bdi-drawer { position: absolute; top: 0; bottom: 0; width: 440px; background: #14161a; box-shadow: 0 0 24px #0008; }   /* cascades out from the board towards the deck */
.bdi.side.left .bdi-drawer { left: 100%; border-left: 1px solid #ffffff1f; border-right: 1px solid #ffffff1f; }
.bdi.side.right .bdi-drawer { right: 100%; border-right: 1px solid #ffffff1f; border-left: 1px solid #ffffff1f; }
.bdi.side .bdi-col { flex: none; overflow: visible; }
.bdi.side .bdi-colh { cursor: pointer; }
.bdi-col.folded { padding-bottom: 2px; }
code.bdr-ticket, a.bdr-ticket { cursor: pointer; border-bottom: 1px dotted #ff7a6a; }
code.bdr-ticket:hover, a.bdr-ticket:hover { background: #ff7a6a33; }
.bdr-ticket-sel { background: #ff7a6a55 !important; outline: 1px solid #ff7a6a; border-radius: 3px; }
.bdi-sync { padding: 3px 14px; font-size: 11px; color: #ffb4a8; background: #2a1613; }
.bdi-none { color: #666; padding: 0 6px 4px; }
.bdi-card.done .bdi-t { color: #888; }
.bdi-err { padding: 6px 14px; background: #4a1d19; color: #ffb4a8; display: flex; gap: 10px; align-items: center; }
.bdi-empty { padding: 40px; color: #999; text-align: center; } .bdi-empty code { background: #ffffff14; padding: 1px 6px; border-radius: 4px; }
.bdi-main { flex: 1; min-height: 0; display: flex; }
.bdi-list { flex: 1; overflow: auto; padding: 8px 14px; }
.bdi-row { display: flex; align-items: center; gap: 8px; width: 100%; padding: 7px 8px; border: 0; border-bottom: 1px solid #ffffff10; background: none; color: #eee; text-align: left; cursor: pointer; border-radius: 6px; }
.bdi-row:hover, .bdi-row.sel { background: #ffffff10; } .bdi-row.closed .bdi-t { color: #888; text-decoration: line-through; }
.bdi-t { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; }
.bdi-id { font-family: ui-monospace, monospace !important; font-size: 11px; }
.bdi-p { font-size: 11px; font-weight: 700; padding: 1px 5px; border-radius: 4px; background: #ffffff1a; color: #ccc; }
.bdi-p.p0 { background: #e5483b; color: #fff; } .bdi-p.p1 { background: #f08a3c; color: #222; } .bdi-p.p2 { background: #ffd84d; color: #222; }
.bdi-chip { font-size: 11px; padding: 1px 7px; border-radius: 9px; background: #2a2d34; color: #cfd3da; white-space: nowrap; }
.bdi-chip a, .bdi-dep a.x { cursor: pointer; margin-left: 4px; color: #999; } .bdi-chip a:hover, .bdi-dep a.x:hover { color: #ff7a6a; }
.bdi-chip.s-in_progress { background: #1f3a5c; color: #8cc4ff; } .bdi-chip.s-blocked { background: #4a1d19; color: #ffb4a8; } .bdi-chip.s-closed { background: #1c3a2a; color: #7fdca4; }
.bdi-board { flex: 1; display: grid; grid-template-columns: repeat(4, minmax(220px, 1fr)); gap: 12px; padding: 12px 14px; overflow: auto; }
.bdi-col { background: #14161a; border-radius: 10px; padding: 8px; display: flex; flex-direction: column; gap: 8px; min-height: 0; overflow: auto; }
.bdi-colh { font-weight: 700; color: #cfd3da; padding: 2px 4px; }
.bdi-card { padding: 8px 10px; border-radius: 8px; border: 1px solid #ffffff1a; background: #1d1f24; color: #eee; text-align: left; cursor: pointer; display: flex; flex-direction: column; gap: 6px; }
.bdi-card:hover, .bdi-card.sel { border-color: #e5483b; }
.bdi-meta { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
.bdi-drawer { width: 460px; flex: none; overflow: auto; padding: 12px 14px 24px; border-left: 1px solid #ffffff1a; background: #14161a; display: flex; flex-direction: column; gap: 10px; }
.bdi-drawer label { display: flex; flex-direction: column; gap: 3px; font-size: 11px; color: #999; }
.bdi-drawer textarea { width: 100%; resize: vertical; }
.bdi-dh .bdr-btn { white-space: nowrap; padding: 3px 7px; }
.bdi-dh { position: sticky; top: -12px; z-index: 2; background: #14161a; padding: 10px 0 6px; margin-top: -12px; display: flex; align-items: center; gap: 8px; }
.bdi-title { font-size: 17px !important; font-weight: 700; background: none !important; border-color: transparent !important; padding: 4px 0 !important; }
.bdi-title:hover, .bdi-title:focus { border-color: #ffffff2a !important; padding: 4px 8px !important; }
.bdi-props, .bdi-two { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
.bdi-sec { margin-top: 6px; font-weight: 700; color: #cfd3da; border-top: 1px solid #ffffff14; padding-top: 10px; }
.bdi-chips { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
.bdi-inline { width: 110px; } .bdi-inline.wide { width: 100%; }
.bdi-dep { display: flex; gap: 6px; align-items: baseline; } .bdi-dep > a:first-child { color: #8cc4ff; cursor: pointer; }
.bdi-dep .x { margin-left: auto; }
.bdr-msg.pending { opacity: .55; }
.bdi-pre { white-space: pre-wrap; }
.bdi-dates { font-size: 11px; }
</style>
