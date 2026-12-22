<script setup lang="ts">
import { computed } from 'vue';
import { barText, barTotal } from '../handoverView';
import type { Segment } from '../handoverView';

/**
 * Project state chart: a ring of segments by share (zero segments are not drawn), with the same ticks and dashed inner
 * ring as the verdict ring, and a legend of name, share bar and count. Zero rows stay in the legend, dimmed. The ring
 * has a text alternative listing every segment, so colour is never the only carrier of meaning.
 */
const props = defineProps<{ title: string; segments: Segment[]; size?: 'lg' | 'sm'; centerMain: string; centerSub: string }>();
const drawn = computed(() => props.segments.filter((s) => s.count > 0));
const total = computed(() => barTotal(props.segments));
const label = computed(() => barText(props.title, props.segments));
const arcs = computed(() => {
  const gap = drawn.value.length > 1 ? 1.6 : 0;
  let at = 0;
  return drawn.value.map((s) => {
    const pct = (s.count / total.value) * 100;
    const arc = { s, dash: Math.max(pct - gap, 0.6), offset: -at };
    at += pct;
    return arc;
  });
});
const share = (n: number): string => `${total.value === 0 ? 0 : (n / total.value) * 100}%`;
</script>

<template>
  <div class="hv-rb" :class="`hv-rb-${size ?? 'lg'}`" data-testid="handover-bar">
    <div class="hv-rbring" role="img" :aria-label="label">
      <svg viewBox="0 0 60 60" aria-hidden="true" focusable="false">
        <circle class="hv-ring-ticks" cx="30" cy="30" r="29" fill="none" pathLength="100" />
        <circle class="hv-ring-dash" cx="30" cy="30" r="19" fill="none" />
        <circle class="hv-ring-track" cx="30" cy="30" r="24" fill="none" />
        <circle v-for="a in arcs" :key="a.s.key" class="hv-ring-seg hv-seg hv-rb-arc" :class="`hv-tn-${a.s.tone}`" cx="30" cy="30" r="24" fill="none" pathLength="100"
          :stroke-dasharray="`${a.dash} ${100 - a.dash}`" :stroke-dashoffset="a.offset" transform="rotate(-90 30 30)"><title>{{ a.s.label }} {{ a.s.count }}</title></circle>
      </svg>
      <span class="hv-rb-n">{{ centerMain }}</span>
      <span class="hv-rb-k">{{ centerSub }}</span>
    </div>
    <ul class="hv-rleg">
      <li v-for="s in segments" :key="s.key" :class="[`hv-tn-${s.tone}`, { 'hv-zero': s.count === 0 }]" :data-testid="`legend-${s.key}`">
        <span class="hv-rleg-name">{{ s.label }}</span>
        <span class="hv-rleg-bar" aria-hidden="true"><span class="hv-rleg-fill" :style="{ width: share(s.count) }" /></span>
        <code class="hv-n">{{ s.count }}</code>
      </li>
    </ul>
  </div>
</template>
