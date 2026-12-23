<script setup lang="ts">
// A numbered grid of short ideas (used for "the ten ideas" overview).
defineProps<{ items: string[] }>()
</script>

<template>
  <div class="grid">
    <div v-for="(t, i) in items" :key="i" class="tile">
      <span class="n">{{ i + 1 }}</span>
      <span class="t">{{ t }}</span>
    </div>
  </div>
</template>

<style scoped>
.grid { display: grid; grid-template-columns: repeat(2, 1fr); gap: 12px 24px; margin-top: 12px; }
.tile { display: flex; align-items: center; gap: 14px; padding: 12px 16px; border-radius: 10px; background: #1b1d22; border: 1px solid #ffffff1f; }
.n { flex: none; width: 32px; height: 32px; border-radius: 6px 16px 16px 16px; background: #ffd84d; color: #222; font-weight: 800; display: flex; align-items: center; justify-content: center; transform: rotate(-4deg); }
.t { font-size: 17px; }
</style>
