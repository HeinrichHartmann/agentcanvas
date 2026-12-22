<!-- MANAGED BY AGENTCANVAS: overwritten on every `agentcanvas` start. Do not edit. -->
<!-- Tasks: a read-write view of the project's Beads (`bd`) database, next to the deck. The agent is told about every change. -->
<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'

type Issue = {
  id: string; title: string; description?: string; notes?: string; design?: string; acceptance_criteria?: string
  status: string; priority: number; issue_type: string; assignee?: string; labels?: string[]; ready?: boolean
  created_at?: string; updated_at?: string; closed_at?: string; close_reason?: string
  dependency_count?: number; dependent_count?: number; comment_count?: number
  dependencies?: { id: string; title: string; status: string; dependency_type?: string }[]
  dependents?: { id: string; title: string; status: string }[]
  comments?: { id: string; author: string; text: string; created_at: string }[]
}

const props = defineProps<{ open: boolean }>()
const emit = defineEmits<{ (e: 'update:open', v: boolean): void; (e: 'count', n: number): void }>()

const state = ref('loading')   // loading | ok | no-bd | no-db
const hint = ref('')
const issues = ref<Issue[]>([])
const err = ref('')
const view = ref<'list' | 'board'>('list')
const filter = ref<'active' | 'ready' | 'closed' | 'all'>('active')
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
    state.value = j.state; hint.value = j.hint || ''; issues.value = j.issues || []
    emit('count', issues.value.filter((i) => i.status !== 'closed').length)
    if (sel.value) await loadDetail(sel.value, true)
  } catch (e: any) { state.value = 'error'; hint.value = String(e?.message || e) }
}
async function loadDetail(id: string, keep = false) {
  try { detail.value = await call('GET', '/' + encodeURIComponent(id)) } catch (e: any) { if (!keep) err.value = String(e?.message || e); else { sel.value = null; detail.value = null } }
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
  return issues.value.filter((i) => {
    if (filter.value === 'active' && i.status === 'closed') return false
    if (filter.value === 'closed' && i.status !== 'closed') return false
    if (filter.value === 'ready' && !(i.ready && i.status !== 'closed')) return false
    return !needle || (i.id + ' ' + i.title + ' ' + (i.labels || []).join(' ') + ' ' + (i.assignee || '')).toLowerCase().includes(needle)
  }).sort((a, b) => a.priority - b.priority || (b.updated_at || '').localeCompare(a.updated_at || ''))
})
const columns = computed(() => ['open', 'in_progress', 'blocked', 'closed'].map((c) => ({ key: c, name: label[c], items: shown.value.filter((i) => col(i) === c || (c === 'open' && col(i) === 'deferred')) })))
const counts = computed(() => ({
  active: issues.value.filter((i) => i.status !== 'closed').length,
  ready: issues.value.filter((i) => i.ready && i.status !== 'closed').length,
  closed: issues.value.filter((i) => i.status === 'closed').length,
  all: issues.value.length,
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
const addComment = async (i: Issue) => { const t = newComment.value.trim(); if (t && await act('comment', { id: i.id, text: t })) newComment.value = '' }

const when = (s?: string) => (s ? new Date(s).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '')
const short = (id: string) => id.split('-').slice(-1)[0]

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
  const hot = (import.meta as any).hot
  hot?.on('agentcanvas:issues', load)
  // Safety net: a push can be missed (e.g. a read colliding with a write); while the panel is open, refresh every few seconds.
  poll = setInterval(() => { if (props.open) load() }, 4000)
})
onBeforeUnmount(() => { window.removeEventListener('keydown', onKey); if (poll) clearInterval(poll) })
watch(() => props.open, (o) => { if (o) load() })
</script>

<template>
  <div v-show="open" class="bdi" @keydown.stop @mouseup.stop @mousedown.stop @click.stop>
    <div class="bdi-bar">
      <b>Tasks</b>
      <span class="bdi-seg">
        <button :class="{ on: view === 'list' }" @click="view = 'list'">List</button>
        <button :class="{ on: view === 'board' }" @click="view = 'board'">Board</button>
      </span>
      <span class="bdi-seg">
        <button v-for="f in (['active', 'ready', 'closed', 'all'] as const)" :key="f" :class="{ on: filter === f }" @click="filter = f">{{ f === 'active' ? 'Open' : f[0].toUpperCase() + f.slice(1) }} <i>{{ counts[f] }}</i></button>
      </span>
      <input v-model="q" class="bdi-search" placeholder="Search id, title, label…" />
      <span class="grow" />
      <button class="bdr-btn primary" :disabled="state !== 'ok'" @click="composing = true; closeDrawer()">＋ New issue</button>
      <button class="bdr-btn" title="Close (Esc)" @click="emit('update:open', false)">✕</button>
    </div>
    <div v-if="err" class="bdi-err">{{ err }}
      <button v-if="forceId" class="bdr-btn" @click="closeIssue(issues.find((x) => x.id === forceId)!, true)">Close anyway</button>
      <button class="bdr-btn" @click="err = ''; forceId = ''">dismiss</button>
    </div>

    <div v-if="state === 'loading'" class="bdi-empty">Loading…</div>
    <div v-else-if="state === 'no-bd'" class="bdi-empty"><b>Beads (bd) is not installed.</b><br />{{ hint }}</div>
    <div v-else-if="state === 'no-db'" class="bdi-empty"><b>No Beads database for this project yet.</b><br />Run <code>bd init</code> in the project directory, then reopen this panel.</div>
    <div v-else-if="state === 'error'" class="bdi-empty">Could not reach Beads: {{ hint }}</div>

    <div v-else class="bdi-main">
      <!-- list -->
      <div v-if="view === 'list'" class="bdi-list">
        <div v-if="!shown.length" class="bdi-empty">Nothing here. {{ filter !== 'all' ? 'Try another filter, or ' : '' }}create an issue.</div>
        <button v-for="i in shown" :key="i.id" class="bdi-row" :class="{ sel: sel === i.id, closed: i.status === 'closed' }" @click="openIssue(i)">
          <span class="bdi-p" :class="'p' + i.priority">P{{ i.priority }}</span>
          <span class="bdi-t">{{ i.title }}</span>
          <span v-for="l in i.labels || []" :key="l" class="bdi-chip">{{ l }}</span>
          <span class="bdi-chip" :class="'s-' + col(i)">{{ label[col(i)] || i.status }}</span>
          <span class="bdi-chip dim">{{ i.issue_type }}</span>
          <span v-if="i.comment_count" class="dim">💬 {{ i.comment_count }}</span>
          <span class="dim bdi-id">{{ i.id }}</span>
        </button>
      </div>
      <!-- board -->
      <div v-else class="bdi-board">
        <div v-for="c in columns" :key="c.key" class="bdi-col">
          <div class="bdi-colh">{{ c.name }} <i>{{ c.items.length }}</i></div>
          <button v-for="i in c.items" :key="i.id" class="bdi-card" :class="{ sel: sel === i.id }" @click="openIssue(i)">
            <div class="bdi-t">{{ i.title }}</div>
            <div class="bdi-meta"><span class="bdi-p" :class="'p' + i.priority">P{{ i.priority }}</span><span class="bdi-chip dim">{{ i.issue_type }}</span><span v-for="l in i.labels || []" :key="l" class="bdi-chip">{{ l }}</span><span class="grow" /><span class="dim bdi-id">{{ i.id }}</span></div>
          </button>
        </div>
      </div>

      <!-- drawer: new issue -->
      <aside v-if="composing" class="bdi-drawer">
        <div class="bdi-dh"><b>New issue</b><span class="grow" /><button class="bdr-btn" @click="composing = false">Cancel</button></div>
        <label>Title<input v-model="nw.title" placeholder="What needs doing?" @keydown.enter.prevent="create" /></label>
        <label>Description<textarea v-model="nw.description" rows="6" placeholder="Context, what done looks like…" /></label>
        <div class="bdi-two">
          <label>Type<select v-model="nw.issue_type"><option v-for="t in TYPES" :key="t">{{ t }}</option></select></label>
          <label>Priority<select v-model.number="nw.priority"><option v-for="p in [0, 1, 2, 3, 4]" :key="p" :value="p">P{{ p }}</option></select></label>
        </div>
        <button class="bdr-btn primary" :disabled="!nw.title.trim()" @click="create">Create</button>
      </aside>

      <!-- drawer: issue -->
      <aside v-else-if="detail" class="bdi-drawer">
        <div class="bdi-dh"><span class="dim">{{ detail.id }}</span><span class="grow" />
          <button v-if="detail.status !== 'closed'" class="bdr-btn" @click="closeIssue(detail)">Close issue</button>
          <button v-else class="bdr-btn" @click="act('reopen', { id: detail.id })">Reopen</button>
          <button class="bdr-btn" @click="closeDrawer">✕</button></div>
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
        <div v-for="c in detail.comments || []" :key="c.id" class="bdr-msg" :class="{ agent: c.author !== 'human' }"><b>{{ c.author === 'human' ? 'You' : c.author }}</b> <span class="dim">{{ when(c.created_at) }}</span><div class="bdi-pre">{{ c.text }}</div></div>
        <textarea v-model="newComment" rows="2" placeholder="Comment — the agent sees it  (⌘/Ctrl+Enter)" @keydown.meta.enter.prevent="addComment(detail)" @keydown.ctrl.enter.prevent="addComment(detail)" />
        <button class="bdr-btn primary" :disabled="!newComment.trim()" @click="addComment(detail)">Comment</button>
      </aside>
    </div>
  </div>
</template>

<style>
.bdi { position: fixed; inset: 36px 0 0 0; display: flex; flex-direction: column; background: #101216; color: #eee; pointer-events: auto; font-size: 13px; line-height: 1.4; }
.bdi, .bdi * { box-sizing: border-box; font-family: ui-sans-serif, system-ui, -apple-system, sans-serif; letter-spacing: normal; text-transform: none; }
.bdi i { font-style: normal; color: #888; margin-left: 4px; }
.bdi-bar { display: flex; align-items: center; gap: 12px; padding: 8px 14px; border-bottom: 1px solid #ffffff1a; background: #14161a; }
.bdi-seg { display: inline-flex; border: 1px solid #ffffff2a; border-radius: 7px; overflow: hidden; }
.bdi-seg button { padding: 4px 10px; border: 0; background: none; color: #bbb; cursor: pointer; font-size: 12px; }
.bdi-seg button.on { background: #ffffff1c; color: #fff; }
.bdi-search, .bdi input, .bdi select, .bdi textarea { padding: 5px 8px; border-radius: 6px; border: 1px solid #ffffff2a; background: #0b0c0f; color: #eee; font-size: 13px; }
.bdi-search { width: 220px; }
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
.bdi-dh { display: flex; align-items: center; gap: 8px; }
.bdi-title { font-size: 17px !important; font-weight: 700; background: none !important; border-color: transparent !important; padding: 4px 0 !important; }
.bdi-title:hover, .bdi-title:focus { border-color: #ffffff2a !important; padding: 4px 8px !important; }
.bdi-props, .bdi-two { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
.bdi-sec { margin-top: 6px; font-weight: 700; color: #cfd3da; border-top: 1px solid #ffffff14; padding-top: 10px; }
.bdi-chips { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
.bdi-inline { width: 110px; } .bdi-inline.wide { width: 100%; }
.bdi-dep { display: flex; gap: 6px; align-items: baseline; } .bdi-dep > a:first-child { color: #8cc4ff; cursor: pointer; }
.bdi-dep .x { margin-left: auto; }
.bdi-pre { white-space: pre-wrap; }
.bdi-dates { font-size: 11px; }
</style>
