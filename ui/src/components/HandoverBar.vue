<script setup lang="ts">
import { computed } from 'vue';
import { barText, barTotal } from '../handoverView';
import type { Segment } from '../handoverView';

/**
 * A segmented bar with a legend. A segment of zero is not drawn but stays in the legend, and the whole bar has a
 * text alternative that lists every segment: colour is never the only carrier of meaning.
 */
const props = defineProps<{ title: string; segments: Segment[]; compact?: boolean }>();
const drawn = computed(() => props.segments.filter((s) => s.count > 0));
const total = computed(() => barTotal(props.segments));
const label = computed(() => barText(props.title, props.segments));
</script>

<template>
  <div class="hv-bar" :class="{ 'hv-bar-compact': compact }" data-testid="handover-bar">
    <div class="hv-track" role="img" :aria-label="label">
      <span v-for="s in drawn" :key="s.key" class="hv-seg" :class="`hv-s-${s.tone}`" :style="{ flexGrow: s.count }" :title="`${s.label} ${s.count}`" />
      <span v-if="total === 0" class="hv-seg hv-s-empty" style="flex-grow: 1" title="none" />
    </div>
    <ul v-if="!compact" class="hv-legend">
      <li v-for="s in segments" :key="s.key" :data-testid="`legend-${s.key}`">
        <span class="hv-dot" :class="`hv-s-${s.tone}`" aria-hidden="true" />
        <span>{{ s.label }}</span>
        <code class="hv-n">{{ s.count }}</code>
      </li>
    </ul>
  </div>
</template>
