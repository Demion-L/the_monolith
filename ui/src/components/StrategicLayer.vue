<script setup lang="ts">
import { computed } from 'vue';
import type { CurrentOutsideNode, PhaseNode, StoryNode } from '../graph/projection';
import {
  allStoriesDone, dotOffsets, glyphScale, phaseShortLabel, phaseTone, rowDirection, segmentTone, spineBetween, spineFor, storyTone,
} from '../graph/strategic';
import type { DotTone, StrategicLayout } from '../graph/strategic';

/**
 * Strategic View of the Execution Graph (semantic zoom, below ~40 %). Drawn in SCREEN pixels: only the distance between
 * phases follows the zoom, while strokes, labels and dots keep a readable size. Read-only: it selects, it never edits,
 * and it never moves a node of the Tactical View. A Phase → Phase line is the Roadmap order (document order), not a
 * dependency; statuses are as the documents state them (REPORTED).
 */
const props = defineProps<{
  phases: PhaseNode[];
  stories: StoryNode[];
  currentOutside: CurrentOutsideNode[];
  /** Roadmap sequence between consecutive phases (only where both phases are unique and the roadmap was read completely). */
  seq: { key: string; from: string; to: string }[];
  layout: StrategicLayout;
  k: number;
  /** Screen offset of the world origin for this layer. */
  tx: number;
  ty: number;
  selectedKey: string | null;
  relatedKeys: Set<string>;
  /** The strategic view is the interactive one (zoom below the threshold). */
  active: boolean;
}>();
const emit = defineEmits<{ select: [key: string] }>();

const BASE_R = 24;
const gs = computed(() => glyphScale(props.k));
const spacingPx = computed(() => 800 * props.k);
const ordered = computed(() => [...props.phases].sort((a, b) => a.index - b.index));
const slotOf = computed(() => new Map(ordered.value.map((p, i) => [p.key, i])));
const storyByKey = computed(() => new Map(props.stories.map((s) => [s.key, s])));
const radius = (p: PhaseNode): number => BASE_R * gs.value * (p.current ? 1.4 : 1);
const at = (key: string): { x: number; y: number } => {
  const w = props.layout.pos.get(key)!;
  return { x: w.x * props.k, y: w.y * props.k };
};

interface PhaseView {
  p: PhaseNode;
  x: number;
  y: number;
  r: number;
  tone: ReturnType<typeof phaseTone>;
  label: string;
  count: number;
  done: boolean;
  dots: { key: string; x: number; y: number; tone: DotTone; title: string }[];
}
const storyTitle = (s: StoryNode): string => `${s.id}${s.title === null ? '' : ` · ${s.title}`} — ${s.status.value ?? 'status not stated'} (REPORTED)`;

const views = computed<PhaseView[]>(() =>
  ordered.value.map((p) => {
    const { x, y } = at(p.key);
    const r = radius(p);
    const members = p.storyKeys.map((k) => storyByKey.value.get(k)).filter((s): s is StoryNode => s !== undefined);
    const off = dotOffsets(members.length, r + 15 * gs.value);
    return {
      p, x, y, r, tone: phaseTone(p), label: phaseShortLabel(p.id, p.index), count: members.length, done: allStoriesDone(members),
      dots: members.map((s, i) => ({ key: s.key, x: x + off[i]!.x, y: y + off[i]!.y, tone: storyTone(s), title: storyTitle(s) })),
    };
  }),
);

/** Stories without a confirmed phase stay on the map: one marker after the last phase, one dot each. */
const hubView = computed(() => {
  const hub = props.layout.hub;
  if (hub === null) return null;
  const unl = props.stories.filter((s) => s.phaseKey === null);
  const x = hub.x * props.k;
  const y = hub.y * props.k;
  const r = BASE_R * gs.value;
  const off = dotOffsets(unl.length + props.currentOutside.length, r + 15 * gs.value);
  const dots = [
    ...unl.map((s) => ({ key: s.key, tone: storyTone(s), title: storyTitle(s) })),
    ...props.currentOutside.map((c) => ({ key: c.key, tone: 'current' as DotTone, title: `${c.id} — current story, not in the story index` })),
  ].map((d, i) => ({ ...d, x: x + off[i]!.x, y: y + off[i]!.y }));
  return { x, y, r, count: dots.length, dots };
});

const spines = computed(() => {
  const byKey = new Map(views.value.map((v) => [v.p.key, v]));
  const out = [];
  for (const e of props.seq) {
    const a = byKey.get(e.from);
    const b = byKey.get(e.to);
    if (a === undefined || b === undefined) continue;
    const dir = rowDirection(slotOf.value.get(e.from) ?? 0, props.layout.cols);
    const pts = spineBetween({ x: a.x, y: a.y }, { x: b.x, y: b.y }, a.r, b.r, dir);
    out.push(spineFor(e.key, e.from, e.to, pts, segmentTone(a.tone, b.tone)));
  }
  return out;
});

const showTitle = computed(() => spacingPx.value >= 150);
const shortTitle = (t: string | null): string => (t === null ? '' : t.length > 22 ? `${t.slice(0, 21).trimEnd()}…` : t);
const dim = (key: string): boolean => props.selectedKey !== null && !props.relatedKeys.has(key);
/** Wide spacing: "5 stories"; tight spacing: just "5" (the legend and the tooltip say what it counts). */
const compact = computed(() => spacingPx.value < 104);
const countText = (v: PhaseView): string => (compact.value ? String(v.count) : `${v.count} ${v.count === 1 ? 'story' : 'stories'}`);
const countLabel = (v: PhaseView): string => `${v.count} ${v.count === 1 ? 'story' : 'stories'}`;
const worldT = computed(() => `translate(${props.tx} ${props.ty})`);
function pick(key: string): void {
  emit('select', key);
}
function onKey(e: KeyboardEvent, key: string): void {
  if (e.key === 'Enter' || e.key === ' ') {
    e.preventDefault();
    pick(key);
  }
}
const phaseName = (p: PhaseNode): string => `${p.id === null ? 'Phase (no id)' : `Phase ${p.id}`}${p.title === null ? '' : ` · ${p.title}`}`;
</script>

<template>
  <svg class="sg" :class="{ 'sg-active': active }" data-testid="strategic-layer" :aria-hidden="active ? undefined : 'true'" role="group" aria-label="Strategic roadmap map">
    <defs>
      <filter id="sg-glow" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="4" /></filter>
      <filter id="sg-glow-big" x="-60%" y="-60%" width="220%" height="220%"><feGaussianBlur stdDeviation="9" /></filter>
    </defs>
    <g :transform="worldT">
      <!-- Roadmap line: the main visual element. Width does not depend on the zoom. -->
      <g data-testid="strategic-spine">
        <template v-for="s in spines" :key="s.key">
          <path v-if="s.tone === 'done'" :d="s.d" class="sg-line-glow" filter="url(#sg-glow)" />
          <path :d="s.d" class="sg-line" :class="`sg-line-${s.tone}`" :data-from="s.from" :data-to="s.to" :data-tone="s.tone" data-testid="strategic-segment" />
          <path d="M -5.5 -5 L 5.5 0 L -5.5 5 Z" class="sg-arrow" :class="`sg-arrow-${s.tone}`" :transform="`translate(${s.arrow.x} ${s.arrow.y}) rotate(${s.arrow.angle})`" />
        </template>
      </g>

      <g v-for="v in views" :key="v.p.key" class="sg-phase" :class="[`sg-${v.tone}`, { 'sg-selected': selectedKey === v.p.key, 'sg-dim': dim(v.p.key) }]" :data-key="v.p.key" :data-tone="v.tone" data-testid="strategic-phase">
        <!-- Beacon of the CURRENT phase: glow, concentric rings, soft pulse. -->
        <template v-if="v.tone === 'current'">
          <circle :cx="v.x" :cy="v.y" :r="v.r + 12" class="sg-beacon-glow" filter="url(#sg-glow-big)" />
          <circle :cx="v.x" :cy="v.y" :r="v.r + 21" class="sg-ring sg-ring-3" />
          <circle :cx="v.x" :cy="v.y" :r="v.r + 13" class="sg-ring sg-ring-2" />
          <circle :cx="v.x" :cy="v.y" :r="v.r + 6" class="sg-ring sg-ring-1" />
        </template>
        <circle v-else-if="v.tone === 'done'" :cx="v.x" :cy="v.y" :r="v.r + 2" class="sg-halo" filter="url(#sg-glow)" />
        <circle :cx="v.x" :cy="v.y" :r="v.r" class="sg-disc" />
        <text :x="v.x" :y="v.y" class="sg-id" :style="{ fontSize: `${Math.round(13 * gs * (v.p.current ? 1.2 : 1))}px` }" text-anchor="middle" dominant-baseline="central">{{ v.label }}</text>
        <text :x="v.x" :y="v.y + v.r + (v.tone === 'current' ? 30 : 16)" class="sg-count" :class="{ 'sg-count-done': v.done }" text-anchor="middle" data-testid="strategic-count" :data-count="v.count">{{ countText(v) }}<tspan v-if="v.done" class="sg-tick" data-testid="strategic-done"> ✓</tspan></text>
        <text v-if="v.tone === 'current'" :x="v.x" :y="v.y + v.r + 47" class="sg-current-label" text-anchor="middle" data-testid="strategic-current">CURRENT</text>
        <text v-if="showTitle && v.p.title !== null" :x="v.x" :y="v.y + v.r + (v.tone === 'current' ? 63 : 31)" class="sg-title" text-anchor="middle">{{ shortTitle(v.p.title) }}</text>
        <!-- Hit area: the disc and its labels; pointer events only while the Strategic View is the active one. -->
        <circle :cx="v.x" :cy="v.y" :r="v.r + 6" class="sg-hit" :tabindex="active ? 0 : -1" role="button" :aria-pressed="selectedKey === v.p.key" :aria-label="`${phaseName(v.p)}, ${countLabel(v)}`" @click="pick(v.p.key)" @keydown="onKey($event, v.p.key)"><title>{{ phaseName(v.p) }} — {{ v.p.status.value ?? 'status not stated' }} (REPORTED)</title></circle>
        <g v-for="d in v.dots" :key="d.key" class="sg-dotg" :class="{ 'sg-dim': dim(d.key), 'sg-selected': selectedKey === d.key }">
          <circle :cx="d.x" :cy="d.y" r="6" class="sg-dot-glow" :class="`sg-t-${d.tone}`" />
          <circle :cx="d.x" :cy="d.y" r="3.6" class="sg-dot" :class="`sg-t-${d.tone}`" :data-key="d.key" :data-tone="d.tone" data-testid="strategic-dot" />
          <circle :cx="d.x" :cy="d.y" r="6" class="sg-hit" :tabindex="active ? 0 : -1" role="button" :aria-pressed="selectedKey === d.key" :aria-label="d.title" @click.stop="pick(d.key)" @keydown="onKey($event, d.key)"><title>{{ d.title }}</title></circle>
        </g>
      </g>

      <g v-if="hubView !== null" class="sg-phase sg-hub" data-testid="strategic-hub">
        <circle :cx="hubView.x" :cy="hubView.y" :r="hubView.r" class="sg-disc sg-disc-hub" />
        <text :x="hubView.x" :y="hubView.y" class="sg-id sg-id-hub" text-anchor="middle" dominant-baseline="central">?</text>
        <text :x="hubView.x" :y="hubView.y + hubView.r + 16" class="sg-count" text-anchor="middle" data-testid="strategic-hub-count">{{ hubView.count }} not linked</text>
        <g v-for="d in hubView.dots" :key="d.key" class="sg-dotg" :class="{ 'sg-dim': dim(d.key), 'sg-selected': selectedKey === d.key }">
          <circle :cx="d.x" :cy="d.y" r="6" class="sg-dot-glow" :class="`sg-t-${d.tone}`" />
          <circle :cx="d.x" :cy="d.y" r="3.6" class="sg-dot" :class="`sg-t-${d.tone}`" :data-key="d.key" :data-tone="d.tone" data-testid="strategic-dot" />
          <circle :cx="d.x" :cy="d.y" r="6" class="sg-hit" :tabindex="active ? 0 : -1" role="button" :aria-pressed="selectedKey === d.key" :aria-label="d.title" @click.stop="pick(d.key)" @keydown="onKey($event, d.key)"><title>{{ d.title }}</title></circle>
        </g>
      </g>
    </g>
  </svg>
</template>
