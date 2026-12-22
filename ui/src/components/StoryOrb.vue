<script setup lang="ts">
import { computed } from 'vue';
import { BRACKETS, ORB_R, TICKS, idFontPx } from '../graph/orb';

/**
 * The look of a story node: a glass disc with a status ring, the "little sister" of the phase sphere.
 * Presentation only; everything it shows is passed in. Two states share one DOM: CSS swaps them on hover / focus.
 */
const props = defineProps<{
  id: string;
  title: string | null;
  statusText: string;
  /** Class of the existing status word (`xg-st-*`, `status-unrecognized`). */
  statusClass?: (string | Record<string, boolean>)[];
  dot: string;
  current: boolean;
  phase: string;
  finalized?: boolean;
  diags?: number;
}>();

const R = ORB_R;
const BOX = R + 16; // half of the 156 px node: the outer ring (R + 13) and its stroke fit inside
const viewBox = `${-BOX} ${-BOX} ${2 * BOX} ${2 * BOX}`;
/** The highlight on the disc: from 200° to 290° (top left). */
const glint = (() => {
  const at = (deg: number): string => `${((R - 3) * Math.cos((deg * Math.PI) / 180)).toFixed(2)} ${((R - 3) * Math.sin((deg * Math.PI) / 180)).toFixed(2)}`;
  return `M ${at(200)} A ${R - 3} ${R - 3} 0 0 1 ${at(290)}`;
})();
const idStyle = computed(() => ({ '--id-size': `${idFontPx(props.id.length)}px` }));
</script>

<template>
  <span class="xg-bar" aria-hidden="true"></span>
  <span class="xg-orb" aria-hidden="true">
    <span class="xg-orb-glow"></span>
    <span class="xg-orb-disc"></span>
    <!-- The turning ring is its own layer, so rotation is composited and the rest is not repainted. -->
    <span class="xg-orb-ring">
      <svg class="xg-orb-spin" :viewBox="viewBox">
        <circle class="xg-arc xg-arc-main" :r="R + 13" pathLength="360" />
        <circle class="xg-arc xg-arc-tail1" :r="R + 13" pathLength="360" />
        <circle class="xg-arc xg-arc-tail2" :r="R + 13" pathLength="360" />
      </svg>
    </span>
    <svg class="xg-orb-static" :viewBox="viewBox">
      <circle class="xg-orb-dots" :r="R + 7" />
      <path class="xg-orb-glint" :d="glint" />
      <path class="xg-orb-ticks xg-orb-ticks-long" :d="TICKS.long" />
      <path class="xg-orb-ticks xg-orb-ticks-short" :d="TICKS.short" />
      <path class="xg-orb-brackets" :d="BRACKETS" />
    </svg>
  </span>

  <span class="xg-orb-text">
    <span class="xg-kind">STORY<span v-if="current" class="tag" data-testid="graph-current-story">CURRENT</span><span class="xg-pill" aria-hidden="true">{{ statusText }}</span></span>
    <span class="xg-title"><span class="xg-id" :style="idStyle">{{ id }}</span><template v-if="title !== null"><span class="xg-sep"> · </span><span class="xg-name">{{ title }}</span></template></span>
    <span class="xg-meta">
      <span class="xg-status" :class="statusClass" data-testid="graph-status"><i class="xg-dot" :class="dot" aria-hidden="true"></i>{{ statusText }}</span>
      <span v-if="finalized" class="xg-final" data-testid="graph-finalized">FINALIZED</span>
      <span v-if="diags !== undefined && diags > 0" class="diag-badge" data-testid="graph-diag-badge">▲ {{ diags }} {{ diags === 1 ? 'DIAG' : 'DIAGS' }}</span>
    </span>
    <span class="xg-more">
      <span class="xg-more-phase">{{ phase }}</span>
      <span class="xg-more-rule" aria-hidden="true"></span>
      <span class="xg-more-hint">CLICK FOR DETAILS</span>
    </span>
  </span>
</template>
