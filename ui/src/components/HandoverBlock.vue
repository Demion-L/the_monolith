<script setup lang="ts">
/**
 * One collapsible block of the Handover dashboard. The toggle is a real <button aria-expanded>; the profile-section
 * link is a second, separate button (never nested). The body is rendered only while open, so a long list costs
 * nothing until it is looked at. `color` and `icon` only dress the row (category colour, glyph in a square).
 */
defineProps<{ id: string; title: string; summary?: string; open: boolean; navLabel?: string; color?: string; icon?: string }>();
const emit = defineEmits<{ (e: 'toggle'): void; (e: 'nav'): void }>();
</script>

<template>
  <div :id="`hv-${id}`" class="hv-block" :class="[{ 'hv-open': open }, color ? `hv-k-${color}` : '']" :data-testid="`handover-block-${id}`">
    <div class="hv-block-head">
      <button type="button" class="hv-toggle" :aria-expanded="open" :aria-controls="`hv-${id}-body`" :data-testid="`handover-toggle-${id}`" @click="emit('toggle')">
        <span class="hv-caret" aria-hidden="true">▸</span>
        <span v-if="icon" class="hv-bicon" aria-hidden="true">{{ icon }}</span>
        <span class="hv-block-title">{{ title }}</span>
        <span v-if="summary" class="hv-block-sum">{{ summary }}</span>
      </button>
      <span class="hv-badges"><slot name="badges" /></span>
      <button v-if="navLabel" type="button" class="hv-nav" @click="emit('nav')">{{ navLabel }} <span aria-hidden="true">→</span></button>
    </div>
    <div v-if="open" :id="`hv-${id}-body`" class="hv-block-body" role="region" :aria-label="title">
      <slot />
    </div>
  </div>
</template>
