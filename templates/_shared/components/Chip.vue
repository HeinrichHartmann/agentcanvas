<script setup lang="ts">
defineProps<{ kind?: 'good' | 'warn' | 'bad' }>()
</script>

<template>
  <span class="chip" :class="kind"><slot /></span>
</template>

<style scoped>
.chip {
  display: inline-block;
  padding: 0.05em 0.7em;
  border-radius: 999px;
  font-size: 0.65em;
  font-weight: 600;
  background: #ffffff1f;
  vertical-align: middle;
}
.good { background: #5bd48a33; color: #5bd48a; }
.warn { background: #f2c14e33; color: #f2c14e; }
.bad  { background: #ff6b6b33; color: #ff6b6b; }
</style>
