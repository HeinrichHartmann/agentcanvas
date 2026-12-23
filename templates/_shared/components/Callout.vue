<script setup lang="ts">
// A highlighted aside. type: info | tip | warn | bad. <Callout type="warn" title="Heads up">text</Callout>
withDefaults(defineProps<{ type?: 'info' | 'tip' | 'warn' | 'bad'; title?: string }>(), { type: 'info' })
const mark = { info: 'i', tip: '✓', warn: '!', bad: '✕' }
</script>

<template>
  <aside class="co" :class="type">
    <span class="m">{{ mark[type] }}</span>
    <div><div v-if="title" class="t">{{ title }}</div><slot /></div>
  </aside>
</template>

<style scoped>
.co { --c: #7cc4ff; display: flex; gap: 9px; padding: 5px 10px; border-radius: 6px; background: #1b1d22; border: 1px solid #ffffff1f; border-left: 4px solid var(--c); font-size: 0.62em; }
.tip { --c: #5bd48a; } .warn { --c: #f2c14e; } .bad { --c: #ff6b6b; }
.m { flex: none; width: 18px; height: 18px; border-radius: 50%; background: var(--c); color: #111; font-weight: 800; display: flex; align-items: center; justify-content: center; font-size: 0.85em; }
.t { font-weight: 700; color: var(--c); }
</style>
