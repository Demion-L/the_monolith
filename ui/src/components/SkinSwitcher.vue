<script setup lang="ts">
import { ref } from 'vue';
import { currentSkin, isSkinId, setSkin, SKINS } from '../skin';
import type { SkinId } from '../skin';

const labels: Record<SkinId, string> = {
  classic: 'Elegant Glass',
  'cosmic-glass': 'Cosmic Glass',
  'boring-corporate': 'Boring Corporate',
};

const selected = ref<SkinId>(currentSkin());

function onChange(event: Event): void {
  const value = (event.target as HTMLSelectElement).value;
  if (!isSkinId(value)) return;
  selected.value = value;
  setSkin(value);
}
</script>

<template>
  <label class="skin-switcher">
    Appearance
    <select :value="selected" data-testid="skin-select" aria-label="Appearance" @change="onChange">
      <option v-for="id in SKINS" :key="id" :value="id">{{ labels[id] }}</option>
    </select>
  </label>
</template>

<style scoped>
.skin-switcher { color: var(--muted); font-size: var(--fs-secondary); display: flex; flex-direction: column; gap: 4px; }
.skin-switcher select {
  background: var(--surface-2); color: var(--text);
  border: 1px solid var(--control-border); border-radius: 4px; padding: 4px 6px; font: inherit;
}
</style>
