<script setup lang="ts">
// Scorecard slide for one candidate: title, a verdict badge, bullets (slot) and score pips.
// c = complexity (1 easy .. 5 hard), v = value, f = fit with the vision (all 1..5).
import { computed } from 'vue'
const props = defineProps<{ n: number | string; title: string; c: number; v: number; f: number }>()
const verdict = computed(() =>
  props.f <= 2 ? 'out of scope' : props.v >= 4 && props.c <= 2 ? 'quick win' : props.v >= 4 ? 'big bet' : props.c <= 2 ? 'fill-in' : 'avoid')
const rows = computed(() => [
  { label: 'Complexity', val: props.c, kind: 'cost', note: 'higher is harder' },
  { label: 'Value', val: props.v, kind: 'good', note: 'to the user' },
  { label: 'Vision fit', val: props.f, kind: props.f <= 2 ? 'bad' : 'good', note: props.f <= 2 ? 'out of scope' : 'on mission' },
])
</script>

<template>
  <div class="fc">
    <div class="head">
      <span class="num">{{ n }}</span>
      <h1>{{ title }}</h1>
      <span class="badge" :class="verdict.replace(/ /g, '-')">{{ verdict }}</span>
    </div>
    <div class="body">
      <div class="text"><slot /></div>
      <div class="score">
        <div v-for="r in rows" :key="r.label" class="row">
          <div class="lbl">{{ r.label }} <span class="note">{{ r.note }}</span></div>
          <div class="pips"><i v-for="i in 5" :key="i" :class="[r.kind, { on: i <= r.val }]" /></div>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.fc { display: flex; flex-direction: column; gap: 22px; }
.head { display: flex; align-items: center; gap: 16px; }
.num { flex: none; width: 52px; height: 52px; border-radius: 12px 26px 26px 26px; background: #e5483b; color: #fff; font-size: 28px; font-weight: 800; display: flex; align-items: center; justify-content: center; transform: rotate(-4deg); }
h1 { margin: 0; flex: 1; }
.badge { padding: 4px 12px; border-radius: 999px; font-size: 14px; border: 1px solid #ffffff40; color: #ccc; white-space: nowrap; }
.badge.quick-win { background: #1f6f43; border-color: #1f6f43; color: #fff; }
.badge.big-bet { background: #6a2a22; border-color: #e5483b; color: #ff9a8a; }
.badge.out-of-scope { background: none; border-color: #ff7a6a; color: #ff7a6a; }
.body { display: flex; gap: 40px; align-items: flex-start; }
.text { flex: 1; font-size: 0.95em; }
.score { flex: none; width: 250px; padding: 16px 18px; border-radius: 12px; background: #1b1d22; border: 1px solid #ffffff1f; display: flex; flex-direction: column; gap: 16px; }
.lbl { font-size: 14px; color: #ddd; } .note { color: #888; font-size: 12px; margin-left: 6px; }
.pips { display: flex; gap: 6px; margin-top: 6px; }
.pips i { width: 34px; height: 12px; border-radius: 3px; background: #ffffff1a; }
.pips i.on.good { background: #ffd84d; } .pips i.on.cost { background: #7cc4ff; } .pips i.on.bad { background: #ff7a6a; }
</style>
