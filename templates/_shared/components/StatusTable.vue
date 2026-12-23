<script setup lang="ts">
// Table with typed cells. Columns: { key, label, kind?: 'text' | 'status' | 'bar' | 'num' }.
// status cells: "good"/"warn"/"bad" with an optional label as "warn: slipping"; bar cells: 0..100.
// <StatusTable :columns='[{key:"n",label:"Item"},{key:"s",label:"State",kind:"status"}]' :rows='[{n:"A",s:"good: done"}]' />
defineProps<{ columns: { key: string; label: string; kind?: 'text' | 'status' | 'bar' | 'num' }[]; rows: Record<string, any>[] }>()
const parse = (v: string) => { const m = String(v).match(/^(good|warn|bad|info):\s*(.*)$/); return m ? { k: m[1], t: m[2] } : { k: 'info', t: String(v) } }
</script>

<template>
  <table class="st">
    <thead><tr><th v-for="c in columns" :key="c.key" :class="`k-${c.kind}`">{{ c.label }}</th></tr></thead>
    <tbody>
      <tr v-for="(r, i) in rows" :key="i">
        <td v-for="c in columns" :key="c.key" :class="`k-${c.kind}`">
          <span v-if="c.kind === 'status'" class="pill" :class="parse(r[c.key]).k">{{ parse(r[c.key]).t }}</span>
          <span v-else-if="c.kind === 'bar'" class="bar"><i :style="{ width: Math.min(100, Math.max(0, r[c.key])) + '%' }" /><b>{{ r[c.key] }}%</b></span>
          <template v-else>{{ r[c.key] }}</template>
        </td>
      </tr>
    </tbody>
  </table>
</template>

<style scoped>
.st { width: 100%; border-collapse: collapse; font-size: 0.72em; }
th { text-align: left; color: #8a8f98; font-weight: 600; font-size: 0.8em; text-transform: uppercase; letter-spacing: .05em; padding: 4px 10px; border-bottom: 1px solid #ffffff2e; }
td { padding: 5px 10px; vertical-align: middle; border-bottom: 1px solid #ffffff14; }
.k-num { text-align: right; font-variant-numeric: tabular-nums; }
.pill { display: inline-block; padding: 1px 10px; border-radius: 999px; font-size: 0.85em; font-weight: 600; background: #ffffff1f; }
.pill.good { background: #5bd48a33; color: #5bd48a; } .pill.warn { background: #f2c14e33; color: #f2c14e; } .pill.bad { background: #ff6b6b33; color: #ff6b6b; }
.bar { position: relative; display: flex; align-items: center; min-width: 110px; height: 16px; border-radius: 4px; background: #ffffff14; overflow: hidden; }
.bar i { position: absolute; inset: 0 auto 0 0; background: #3b5b8a; }
.bar b { position: relative; font-size: 0.8em; padding-left: 8px; line-height: 1; }
</style>
