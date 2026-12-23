<script setup lang="ts">
// Gantt-style roadmap. Bars are positioned by start/length in the same unit as `total` (weeks, months, ...).
// <Roadmap :total="12" unit="wk" :lanes='[{ name: "Build", start: 0, length: 4, status: "done" }]' :marks='[{ at: 8, label: "Launch" }]' />
import { computed } from 'vue'
const props = defineProps<{
  lanes: { name: string; start: number; length: number; status?: 'done' | 'now' | 'next' | 'risk'; note?: string; group?: string }[]
  total: number; unit?: string; marks?: { at: number; label: string }[]
}>()
const ticks = computed(() => Array.from({ length: props.total + 1 }, (_, i) => i).filter((i) => props.total <= 12 || i % Math.ceil(props.total / 12) === 0))
const pct = (n: number) => `${(n / props.total) * 100}%`
</script>

<template>
  <div class="rm">
    <div class="axis"><span class="lab" /><div class="track"><span v-for="t in ticks" :key="t" class="tick" :style="{ left: pct(t) }">{{ t }}</span></div></div>
    <div v-for="(l, i) in lanes" :key="i" class="lane">
      <span class="lab">{{ l.name }}<small v-if="l.group"> · {{ l.group }}</small></span>
      <div class="track">
        <span v-for="t in ticks" :key="t" class="grid" :style="{ left: pct(t) }" />
        <span class="bar" :class="l.status ?? 'next'" :style="{ left: pct(l.start), width: pct(l.length) }">{{ l.note }}</span>
        <span v-for="(m, j) in marks ?? []" :key="j" class="mark" :style="{ left: pct(m.at) }" />
      </div>
    </div>
    <div v-if="marks?.length" class="lane"><span class="lab" /><div class="track"><span v-for="(m, j) in marks" :key="j" class="mlabel" :style="{ left: pct(m.at) }">◆ {{ m.label }}</span></div></div>
    <div v-if="unit" class="unit">{{ unit }}</div>
  </div>
</template>

<style scoped>
.rm { font-size: 0.72em; position: relative; }
.lane, .axis { display: flex; align-items: center; height: 26px; }
.lab { flex: none; width: 140px; padding-right: 12px; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.lab small { font-weight: 400; color: #8a8f98; }
.track { position: relative; flex: 1; height: 100%; }
.tick { position: absolute; transform: translateX(-50%); color: #8a8f98; font-size: 0.8em; top: 5px; }
.grid { position: absolute; top: 0; bottom: 0; width: 1px; background: #ffffff12; }
.bar { position: absolute; top: 4px; height: 18px; border-radius: 6px; background: #3a3d44; color: #fff; padding: 0 8px; font-size: 0.8em; line-height: 18px; white-space: nowrap; overflow: hidden; }
.bar.done { background: #1f6f43; } .bar.now { background: #e5483b; } .bar.next { background: #3b5b8a; } .bar.risk { background: #a8741a; }
.mark { position: absolute; top: 0; bottom: 0; width: 0; border-left: 2px dashed #f2c14e; }
.mlabel { position: absolute; transform: translateX(-50%); color: #f2c14e; font-size: 0.8em; white-space: nowrap; }
.unit { position: absolute; left: 0; top: 4px; color: #8a8f98; font-size: 0.7em; }
</style>
