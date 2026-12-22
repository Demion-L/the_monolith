<script setup lang="ts">
import { computed } from 'vue';
import { barText, barTotal } from '../handoverView';
import type { Segment } from '../handoverView';

/**
 * A donut chart with a legend (compact: a thin segmented bar for table rows). A segment of zero is not drawn but stays in the legend, and the whole bar has a
 * text alternative that lists every segment: colour is never the only carrier of meaning.
 */
const props = defineProps<{ title: string; segments: Segment[]; compact?: boolean }>();
const drawn = computed(() => props.segments.filter((s) => s.count > 0));
const total = computed(() => barTotal(props.segments));
const label = computed(() => barText(props.title, props.segments));

// Donut geometry: r = 100 / 2π makes the circumference exactly 100, so a segment's length is its percentage.
const R = 15.9155;
const GAP = 0.8;
const arcs = computed(() => {
  const gap = drawn.value.length > 1 ? GAP : 0;
  let at = 0;
  return drawn.value.map((s) => {
    const pct = (s.count / total.value) * 100;
    const arc = { s, dash: Math.max(pct - gap, 0.5), offset: -at };
    at += pct;
    return arc;
  });
});
</script>

<template>
  <div v-if="!compact" class="hv-donutbar" data-testid="handover-bar">
    <div class="hv-donut" role="img" :aria-label="label">
      <svg viewBox="0 0 42 42" aria-hidden="true" focusable="false">
        <circle class="hv-donut-bg" cx="21" cy="21" :r="R" fill="none" />
        <circle v-for="a in arcs" :key="a.s.key" class="hv-seg hv-arc" :class="`hv-arc-${a.s.tone}`" cx="21" cy="21" :r="R" fill="none"
          :stroke-dasharray="`${a.dash} ${100 - a.dash}`" :stroke-dashoffset="a.offset" transform="rotate(-90 21 21)"><title>{{ a.s.label }} {{ a.s.count }}</title></circle>
      </svg>
      <span class="hv-donut-n">{{ total }}</span>
    </div>
    <ul class="hv-legend">
      <li v-for="s in segments" :key="s.key" :data-testid="`legend-${s.key}`">
        <span class="hv-dot" :class="`hv-s-${s.tone}`" aria-hidden="true" />
        <span>{{ s.label }}</span>
        <code class="hv-n">{{ s.count }}</code>
      </li>
    </ul>
  </div>
  <div v-else class="hv-bar hv-bar-compact" data-testid="handover-bar">
    <div class="hv-track" role="img" :aria-label="label">
      <span v-for="s in drawn" :key="s.key" class="hv-seg" :class="`hv-s-${s.tone}`" :style="{ flexGrow: s.count }" :title="`${s.label} ${s.count}`" />
      <span v-if="total === 0" class="hv-seg hv-s-empty" style="flex-grow: 1" title="none" />
    </div>
  </div>
</template>
