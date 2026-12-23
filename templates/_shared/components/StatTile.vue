<script setup lang="ts">
// Big number with label and optional delta/note. Put several in a grid: <div class="grid grid-cols-3 gap-4">.
// <StatTile value="42" label="Open issues" delta="-6" good note="vs last week" />
defineProps<{ value: string | number; label: string; delta?: string; good?: boolean; bad?: boolean; note?: string }>()
</script>

<template>
  <div class="tile">
    <div class="v">{{ value }}<span v-if="delta" class="d" :class="{ good, bad }">{{ delta }}</span></div>
    <div class="l">{{ label }}</div>
    <div v-if="note" class="n">{{ note }}</div>
  </div>
</template>

<style scoped>
.tile { padding: 7px 11px; border-radius: 8px; background: #1b1d22; border: 1px solid #ffffff1f; }
.v { font-size: 1.4em; font-weight: 800; line-height: 1.1; }
.d { font-size: 0.4em; margin-left: 10px; padding: 2px 8px; border-radius: 999px; background: #ffffff1f; vertical-align: middle; }
.d.good { background: #5bd48a33; color: #5bd48a; } .d.bad { background: #ff6b6b33; color: #ff6b6b; }
.l { font-weight: 600; font-size: 0.68em; } .n { color: #8a8f98; font-size: 0.6em; }
</style>
