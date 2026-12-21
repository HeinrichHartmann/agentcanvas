<script setup lang="ts">
// Complexity (x) versus value (y) chart. items: [{ n, label, c, v, f }]; c, v, f in 1..5. f = fit: low fit is drawn red.
import { computed } from 'vue'
const props = defineProps<{ items: { n: number | string; label: string; c: number; v: number; f?: number }[] }>()
const W = 520, H = 340, L = 50, B = 40, T = 14, R = 14
const x = (c: number) => L + ((c - 0.5) / 5) * (W - L - R)
const y = (v: number) => H - B - ((v - 0.5) / 5) * (H - B - T)
const dots = computed(() => {
  const seen: Record<string, number> = {}
  return props.items.map((it) => {
    const key = `${it.c},${it.v}`, k = (seen[key] = (seen[key] ?? -1) + 1)
    return { ...it, cx: x(it.c) + k * 26 - 0, cy: y(it.v) }
  })
})
</script>

<template>
  <div class="scatter">
    <svg :viewBox="`0 0 ${W} ${H}`">
      <rect :x="x(2.5)" :y="T" :width="W - R - x(2.5)" :height="y(3.5) - T" fill="none" />
      <line :x1="x(3)" :y1="T" :x2="x(3)" :y2="H - B" stroke="#ffffff30" stroke-dasharray="4" />
      <line :x1="L" :y1="y(3.5)" :x2="W - R" :y2="y(3.5)" stroke="#ffffff30" stroke-dasharray="4" />
      <line :x1="L" :y1="H - B" :x2="W - R" :y2="H - B" stroke="#ffffff60" />
      <line :x1="L" :y1="T" :x2="L" :y2="H - B" stroke="#ffffff60" />
      <text :x="(L + W - R) / 2" :y="H - 8" text-anchor="middle" class="ax">complexity →</text>
      <text :x="14" :y="(T + H - B) / 2" text-anchor="middle" class="ax" :transform="`rotate(-90 14 ${(T + H - B) / 2})`">value →</text>
      <text :x="x(1.5)" :y="T + 14" class="q">quick wins</text>
      <text :x="x(4)" :y="T + 14" class="q">big bets</text>
      <text :x="x(1.5)" :y="H - B - 6" class="q">fill-ins</text>
      <text :x="x(4)" :y="H - B - 6" class="q">avoid</text>
      <g v-for="d in dots" :key="d.n">
        <circle :cx="d.cx" :cy="d.cy" r="12" :fill="(d.f ?? 5) <= 2 ? 'none' : '#ffd84d'" :stroke="(d.f ?? 5) <= 2 ? '#ff7a6a' : '#ffd84d'" stroke-width="2" />
        <text :x="d.cx" :y="d.cy + 4" text-anchor="middle" class="n" :fill="(d.f ?? 5) <= 2 ? '#ff7a6a' : '#222'">{{ d.n }}</text>
      </g>
    </svg>
    <ol class="legend">
      <li v-for="d in items" :key="d.n"><b>{{ d.n }}</b> {{ d.label }}<span v-if="(d.f ?? 5) <= 2" class="out"> (out of scope)</span></li>
    </ol>
  </div>
</template>

<style scoped>
.scatter { display: flex; gap: 24px; align-items: center; }
svg { width: 56%; flex: none; }
.ax { fill: #aaa; font-size: 12px; } .q { fill: #ffffff55; font-size: 11px; } .n { font-size: 12px; font-weight: 700; }
.legend { list-style: none; margin: 0; padding: 0; font-size: 15px; line-height: 1.5; }
.legend b { display: inline-block; width: 1.4em; color: #ffd84d; } .out { color: #ff7a6a; font-size: 13px; }
</style>
