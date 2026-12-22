<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, ref } from 'vue';
import type { AttentionCard, CardEntries } from '../handoverView';
import { motionAllowed } from '../handoverMotion';

/**
 * The detail panel a card grows into. Read-only: it lists the records of one category exactly as the report carries
 * them, and offers a link to the matching Details block. Opening and closing are a FLIP (the panel is laid out in its
 * final place and a transform maps it from/to the card's rectangle), so only transform and opacity animate. With
 * prefers-reduced-motion: reduce it opens and closes at once. Modal: focus stays inside, Esc / backdrop / × close it.
 */
const props = defineProps<{ card: AttentionCard; color: string; entries: CardEntries; cardRect: DOMRect; currentCardRect: () => DOMRect }>();
const emit = defineEmits<{ (e: 'closed', then: 'back' | 'details'): void }>();

const OPEN_MS = 460;
const CLOSE_MS = 380;
const panel = ref<HTMLElement | null>(null);
const open = ref(false);
const closing = ref(false);
const scrimOn = ref(false);
const titleId = `hv-dtitle-${props.card.id}`;

function flip(from: DOMRect, to: DOMRect): Keyframe {
  const sx = from.width / to.width;
  const sy = from.height / to.height;
  const dx = from.left + from.width / 2 - (to.left + to.width / 2);
  const dy = from.top + from.height / 2 - (to.top + to.height / 2);
  return { transform: `translate(${dx}px, ${dy}px) scale(${sx}, ${sy})` };
}

onMounted(async () => {
  await nextTick();
  const el = panel.value;
  if (el === null) return;
  scrimOn.value = true;
  if (motionAllowed() && typeof el.animate === 'function') {
    el.animate([flip(props.cardRect, el.getBoundingClientRect()), { transform: 'none' }], { duration: OPEN_MS, easing: 'cubic-bezier(.2,.8,.2,1)' });
    requestAnimationFrame(() => { open.value = true; });
  } else open.value = true;
  el.querySelector<HTMLElement>('.hv-dx')?.focus();
  window.addEventListener('keydown', onKey, true);
});
onBeforeUnmount(() => window.removeEventListener('keydown', onKey, true));

function finish(then: 'back' | 'details'): void {
  window.removeEventListener('keydown', onKey, true);
  emit('closed', then);
}
function close(then: 'back' | 'details' = 'back'): void {
  const el = panel.value;
  if (closing.value || el === null) return;
  closing.value = true;
  open.value = false;
  scrimOn.value = false;
  if (!motionAllowed() || typeof el.animate !== 'function') { finish(then); return; }
  const to = props.currentCardRect();
  const anim = el.animate([{ transform: 'none' }, flip(to, el.getBoundingClientRect())], { duration: CLOSE_MS, easing: 'cubic-bezier(.4,0,.2,1)', fill: 'forwards' });
  anim.onfinish = () => finish(then);
}

function onKey(e: KeyboardEvent): void {
  if (e.key === 'Escape') {
    e.preventDefault();
    e.stopPropagation();
    close();
    return;
  }
  if (e.key !== 'Tab' || panel.value === null) return;
  const nodes = [...panel.value.querySelectorAll<HTMLElement>('button, [href], [tabindex]:not([tabindex="-1"])')].filter((n) => !n.hasAttribute('disabled'));
  if (nodes.length === 0) return;
  const first = nodes[0];
  const last = nodes[nodes.length - 1];
  const active = document.activeElement;
  if (!panel.value.contains(active)) { e.preventDefault(); first.focus(); }
  else if (e.shiftKey && active === first) { e.preventDefault(); last.focus(); }
  else if (!e.shiftKey && active === last) { e.preventDefault(); first.focus(); }
}
</script>

<template>
  <Teleport to="body">
    <div class="hv-modal" :class="`hv-k-${color}`" data-testid="handover-detail-modal">
      <div class="hv-scrim" :class="{ 'hv-scrim-on': scrimOn }" data-testid="handover-detail-scrim" @click="close()" />
      <div ref="panel" class="hv-dpanel" :class="{ 'hv-dpanel-open': open }" role="dialog" aria-modal="true" :aria-labelledby="titleId" data-testid="handover-detail">
        <button type="button" class="hv-dx" aria-label="Close" data-testid="handover-detail-close" @click="close()"><span aria-hidden="true">×</span></button>
        <div class="hv-din">
          <h3 :id="titleId" class="hv-dtitle">{{ card.title }} <code class="hv-dcount">{{ card.count }}</code></h3>
          <p class="hv-dsub">{{ card.text }}</p>
          <ul v-if="entries.entries.length > 0" class="hv-dlist" data-testid="handover-detail-list">
            <li v-for="(e, n) in entries.entries" :key="`${e.id}-${n}`" :style="{ '--i': n }" data-testid="handover-detail-row">
              <code class="hv-did">{{ e.id }}</code><span class="hv-dtext">{{ e.text }}</span><span class="hv-dstat">{{ e.status }}</span>
            </li>
          </ul>
          <p v-if="entries.countOnly" class="hv-dnote" data-testid="handover-detail-note">The report gives only a count for this category, not the individual records. See the matching details block for what it does list.</p>
          <p v-else-if="entries.entries.length < card.count" class="hv-dnote" data-testid="handover-detail-note">Showing {{ entries.entries.length }} of {{ card.count }}: the report lists no more records for this category.</p>
          <button type="button" class="hv-dlink" data-testid="handover-detail-show" @click="close('details')">Show in details <span aria-hidden="true">↓</span></button>
        </div>
      </div>
    </div>
  </Teleport>
</template>
