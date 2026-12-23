<script setup lang="ts">
// A decision with options. Mark the recommended one; pros/cons are short strings.
// <DecisionBoard question="Where do we host it?" :options='[{ name: "A", pros: ["x"], cons: ["y"], pick: true }]' />
defineProps<{ question?: string; status?: 'open' | 'decided'; options: { name: string; summary?: string; pros?: string[]; cons?: string[]; pick?: boolean }[] }>()
</script>

<template>
  <div class="db">
    <div v-if="question" class="q"><span class="st" :class="status ?? 'open'">{{ status === 'decided' ? 'decided' : 'needs a decision' }}</span>{{ question }}</div>
    <div class="cols" :style="{ gridTemplateColumns: `repeat(${options.length}, 1fr)` }">
      <div v-for="(o, i) in options" :key="i" class="opt" :class="{ pick: o.pick }">
        <div class="name">{{ o.name }}<span v-if="o.pick" class="rec">recommended</span></div>
        <div v-if="o.summary" class="sum">{{ o.summary }}</div>
        <ul v-if="o.pros?.length" class="pros"><li v-for="(p, j) in o.pros" :key="j">{{ p }}</li></ul>
        <ul v-if="o.cons?.length" class="cons"><li v-for="(c, j) in o.cons" :key="j">{{ c }}</li></ul>
      </div>
    </div>
  </div>
</template>

<style scoped>
.q { font-size: 0.95em; font-weight: 700; margin-bottom: 10px; display: flex; align-items: center; gap: 12px; }
.st { font-size: 0.55em; padding: 3px 10px; border-radius: 999px; background: #f2c14e33; color: #f2c14e; text-transform: uppercase; letter-spacing: .05em; }
.st.decided { background: #5bd48a33; color: #5bd48a; }
.cols { display: grid; gap: 12px; }
.opt { padding: 10px 12px; border-radius: 10px; background: #1b1d22; border: 1px solid #ffffff1f; font-size: 0.7em; }
.opt.pick { border-color: #e5483b; box-shadow: 0 0 0 1px #e5483b66; }
.name { font-weight: 800; font-size: 1.1em; display: flex; justify-content: space-between; align-items: center; gap: 8px; }
.rec { font-size: 0.6em; font-weight: 600; padding: 2px 8px; border-radius: 999px; background: #e5483b; color: #fff; }
.sum { color: #b5b9c0; margin: 2px 0 6px; }
ul { list-style: none; margin: 4px 0 0; padding: 0; }
li { padding-left: 1.3em; position: relative; margin: 1px 0; line-height: 1.35; }
li::before { position: absolute; left: 0; font-weight: 800; }
.pros li::before { content: "+"; color: #5bd48a; } .cons li::before { content: "−"; color: #ff6b6b; }
</style>
