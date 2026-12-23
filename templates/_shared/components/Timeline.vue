<script setup lang="ts">
// Vertical or horizontal timeline. status: done | now | next (default next).
// <Timeline :items='[{ when: "Jan", title: "Kickoff", text: "...", status: "done" }]' horizontal />
defineProps<{ items: { when?: string; title: string; text?: string; status?: 'done' | 'now' | 'next' }[]; horizontal?: boolean }>()
</script>

<template>
  <ol class="tl" :class="{ h: horizontal }">
    <li v-for="(it, i) in items" :key="i" :class="it.status ?? 'next'">
      <span class="dot" />
      <div class="body">
        <div v-if="it.when" class="when">{{ it.when }}</div>
        <div class="title">{{ it.title }}</div>
        <div v-if="it.text" class="text">{{ it.text }}</div>
      </div>
    </li>
  </ol>
</template>

<style scoped>
.tl { font-size: 0.78em; list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; }
.tl li { position: relative; display: flex; gap: 12px; padding-bottom: 9px; }
.tl li:not(:last-child)::before { content: ""; position: absolute; left: 5px; top: 14px; bottom: 0; width: 2px; background: #ffffff2e; }
.dot { flex: none; width: 12px; height: 12px; margin-top: 3px; border-radius: 50%; background: #1b1d22; border: 2px solid #8a8f98; z-index: 1; }
.done .dot { background: #5bd48a; border-color: #5bd48a; }
.now .dot { background: #e5483b; border-color: #e5483b; box-shadow: 0 0 0 4px #e5483b33; }
.when { font-size: 0.75em; color: #8a8f98; text-transform: uppercase; letter-spacing: .06em; }
.title { font-weight: 700; } .now .title { color: #ff9a8a; }
.text { font-size: 0.85em; color: #b5b9c0; }
.h { flex-direction: row; }
.h li { flex: 1; flex-direction: column; gap: 6px; padding: 0 12px 0 0; }
.h li:not(:last-child)::before { left: 16px; right: 0; top: 8px; bottom: auto; width: auto; height: 2px; }
.h .dot { margin-top: 4px; }
</style>
