<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import type { AttentionCard } from '../handoverView';
import { DECODE_START_MS, DECODE_STEP_MS, decodeFrame, isHoverPointer, isKeyboardFocus, motionAllowed, runDecode } from '../handoverMotion';

/**
 * One "Needs your attention" card. Effects (all decoration, all off under prefers-reduced-motion): target lock brackets
 * and LOCKED, a scan sweep with a faint grid, a decoding number, a heartbeat line on blocking categories, and a redraw
 * of the per-day chart. Hovering or focusing the card also tells the page which reason codes are its own (`hot`), so the
 * ring can light them. Clicking opens the detail panel (`open`); the card itself changes nothing in the report.
 */
const props = defineProps<{
  card: AttentionCard; index: number; color: string; icon: string; main: boolean;
  /** A ring segment of this card is hovered: show the brackets without the LOCKED tag. */
  linked: boolean;
  chart: { bars: { date: string; count: number }[]; max: number; caption: string; label: string } | null;
}>();
const emit = defineEmits<{ (e: 'open', el: HTMLElement): void; (e: 'hot', on: boolean): void }>();

const root = ref<HTMLButtonElement | null>(null);
const finalText = computed(() => String(props.card.count));
// Settled value by default; at mount time, with motion allowed, the number starts scrambled and decodes in turn.
const shown = ref(motionAllowed() ? decodeFrame(finalText.value, 0) : finalText.value);
// The real number is always in the DOM as text (screen readers read it at once); while decoding, CSS paints `data-shown` over it.
const decoding = ref(motionAllowed());
const redraw = ref(false);
let cancel: (() => void) | null = null;

function decode(delay: number): void {
  if (!motionAllowed()) return;
  cancel?.();
  decoding.value = true;
  const stop = runDecode(finalText.value, (t) => { shown.value = t; }, delay, () => { decoding.value = false; cancel = null; });
  cancel = () => { stop(); decoding.value = false; cancel = null; };
}
onMounted(() => {
  if (motionAllowed()) decode(DECODE_START_MS + props.index * DECODE_STEP_MS);
  else shown.value = finalText.value;
});
onBeforeUnmount(() => cancel?.());

function redrawChart(): void {
  if (props.chart === null || !motionAllowed()) return;
  redraw.value = true;
  void root.value?.offsetWidth; // flush: the bars drop to their start, then grow again in turn
  redraw.value = false;
}
function enter(): void {
  emit('hot', true);
  decode(0);
  redrawChart();
}
const onPointerEnter = (e: PointerEvent): void => { if (isHoverPointer(e)) enter(); };
const onPointerLeave = (e: PointerEvent): void => { if (isHoverPointer(e)) emit('hot', false); };
const onFocus = (e: FocusEvent): void => { if (isKeyboardFocus(e.currentTarget as Element)) enter(); };
const onBlur = (): void => emit('hot', false);

// The heartbeat belongs to the blocking level only, and a card exists only while its count is above zero.
const pulse = computed(() => props.card.tone === 'err' && props.card.count > 0);
</script>

<template>
  <button
    ref="root" type="button" class="hv-acard"
    :class="[`hv-t-${card.tone}`, `hv-k-${color}`, { 'hv-acard-main': main, 'hv-linked': linked, 'hv-redraw': redraw, 'hv-decoding': decoding }]"
    aria-haspopup="dialog" data-testid="handover-attention"
    @click="emit('open', $event.currentTarget as HTMLElement)" @pointerenter="onPointerEnter" @pointerleave="onPointerLeave" @focus="onFocus" @blur="onBlur"
  >
    <span class="hv-fx hv-fxgrid" aria-hidden="true" />
    <span class="hv-fx hv-fxscan" aria-hidden="true" />
    <svg v-if="pulse" class="hv-fx hv-ecg" viewBox="0 0 600 40" preserveAspectRatio="none" aria-hidden="true" focusable="false" data-testid="handover-pulse"><path d="M0,20 H230 L245,20 L252,6 L262,36 L272,2 L282,26 L290,20 H600" /></svg>
    <span class="hv-fx hv-br hv-br-tl" aria-hidden="true" /><span class="hv-fx hv-br hv-br-tr" aria-hidden="true" />
    <span class="hv-fx hv-br hv-br-bl" aria-hidden="true" /><span class="hv-fx hv-br hv-br-brr" aria-hidden="true" />
    <span class="hv-fx hv-lk" aria-hidden="true">LOCKED</span>
    <span class="hv-ahead">
      <span class="hv-aicon" aria-hidden="true">{{ icon }}</span>
      <span class="hv-num" :data-shown="shown">{{ finalText }}</span>
      <span v-if="main" class="hv-amain"><span class="hv-atitle">{{ card.title }}</span><span class="hv-atext">{{ card.text }}</span></span>
    </span>
    <template v-if="!main"><span class="hv-atitle">{{ card.title }}</span><span class="hv-atext">{{ card.text }}</span></template>
    <span v-if="main && chart !== null" class="hv-chart" data-testid="handover-chart" role="img" :aria-label="chart.label">
      <span class="hv-cols">
        <span v-for="(b, n) in chart.bars" :key="b.date" class="hv-col" :title="`${b.date}: ${b.count}`" data-testid="handover-chart-col">
          <span class="hv-colbar" :class="{ 'hv-colbar-0': b.count === 0 }" :style="{ height: b.count === 0 ? '' : `${Math.max(12, (b.count / chart.max) * 100)}%`, '--i': n }" />
        </span>
      </span>
      <span class="hv-chart-cap" data-testid="handover-chart-caption">{{ chart.caption }}</span>
    </span>
    <span v-if="card.ids.length > 0" class="hv-ids"><code v-for="id in card.ids" :key="id">{{ id }}</code><code v-if="card.more > 0">+{{ card.more }}</code></span>
    <span v-if="card.id === 'decisions'" class="hv-alink">Review decisions <span aria-hidden="true">→</span></span>
  </button>
</template>
