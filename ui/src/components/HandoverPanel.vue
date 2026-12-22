<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import type { HandoverReport } from '../../../src/handover/types';
import { fetchHandover } from '../live/handover';
import type { HandoverLoadState } from '../live/handover';
import {
  adrSegments, attentionCards, cardEntries, cardReasonCodes, classifyReason, CHART_DAYS, evidenceAccent, evidenceDayChart, evidenceInsight, evidenceSegments, executionPillLabel, missionAccent, missionInsight, evidenceStoryIds, evidenceTotal, groupEvidence, groupIssues, idRange, missionSegments,
  storyHasNoWork, storySegments, LEVEL_LABEL, LEVEL_ORDER, reasonItems,
} from '../handoverView';
import type { AttentionCard, AttentionTarget, DetailId, EvidenceFilter, IssueFilter, ReasonItem } from '../handoverView';
import { readViewState, viewStateToParams } from '../handoverUrl';
import { motionAllowed } from '../handoverMotion';
import HandoverBar from './HandoverBar.vue';
import HandoverBlock from './HandoverBlock.vue';
import HandoverCard from './HandoverCard.vue';
import HandoverDetailPanel from './HandoverDetailPanel.vue';
import HandoverRing from './HandoverRing.vue';
import StatusPill from './StatusPill.vue';
import type { Tone } from './StatusPill.vue';

/**
 * Handover (ACCOUNTABILITY-001). Presentation of Core's `HandoverReport` exactly as served by `GET /api/handover`.
 * Only grouping, counting and colouring happen here (see handoverView.ts); no status is derived. Evidence levels stay
 * visually apart: only VERIFIED is green, REPORTED is a statement (blue), STALE and UNKNOWN are cautions, FAILED and
 * conflicts are red. The overall status is a reviewability status and is never green.
 * Everything the earlier flat page showed is still here, inside collapsible blocks. Read-only: expanding and
 * filtering are the only interactions. Fetched when the section opens or on Refresh — never on dashboard refresh.
 */
const props = defineProps<{ demoReport?: HandoverReport | null }>();
const emit = defineEmits<{ (e: 'navigate', id: 'history' | 'roadmap' | 'decisions' | 'diagnostics'): void }>();

const state = ref<HandoverLoadState>(props.demoReport ? { status: 'ready', data: props.demoReport } : { status: 'idle' });
const isDemo = props.demoReport !== undefined;
let request = 0;
async function load(): Promise<void> {
  if (isDemo) return;
  const mine = ++request;
  state.value = { status: 'loading' };
  try {
    const data = await fetchHandover();
    if (mine === request) state.value = { status: 'ready', data };
  } catch (e) {
    if (mine === request) state.value = { status: 'error', message: e instanceof Error ? e.message : 'The handover report could not be loaded.' };
  }
}
onMounted(() => void load());

const r = computed(() => (state.value.status === 'ready' ? state.value.data : null));

const STATUS_TONE: Record<HandoverReport['status'], Tone> = { READY_FOR_REVIEW: 'info', REVIEW_WITH_ISSUES: 'warn', INCOMPLETE: 'warn', UNKNOWN: 'neutral' };
const STATUS_LABEL: Record<HandoverReport['status'], string> = { READY_FOR_REVIEW: 'READY FOR REVIEW', REVIEW_WITH_ISSUES: 'REVIEW WITH ISSUES', INCOMPLETE: 'INCOMPLETE', UNKNOWN: 'UNKNOWN' };
const LEVEL_TONE: Record<string, Tone> = { VERIFIED: 'ok', REPORTED: 'info', STALE: 'stale', UNKNOWN: 'neutral', FAILED: 'err' };
const ISSUE_TONE: Record<string, Tone> = { conflict: 'err', unverified: 'warn', attention: 'neutral' };
const SQ_TONE: Record<string, string> = { VERIFIED: 'ok', REPORTED: 'info', STALE: 'stale', UNKNOWN: 'neutral', FAILED: 'err' };

function storyLabel(s: HandoverReport['progress']['stories'][number]): string {
  if (s.finalization === 'FINALIZED') return 'FINALIZED';
  if (s.active === 'ACTIVE') return 'ACTIVE';
  if (s.finalization === 'LISTED_NOT_FINAL') return `LISTED · ${s.indexStatus ?? 'status unknown'}`;
  if (s.planned === 'PLANNED') return 'PLANNED';
  return 'NOT CLASSIFIED';
}

// ---- Expansion and filters (view state only) ----
const initial = readViewState(window.location.search);
const open = ref(new Set<DetailId>(initial.open));
const evidenceFilter = ref<EvidenceFilter>(initial.evidence);
const evidenceStory = ref<string | null>(initial.story);
const issueFilter = ref<IssueFilter>(initial.issues);

// The view state lives in the query string (`hv`, `ef`, `es`, `if`), so a link opens the same blocks and filters.
// replaceState only: it adds no history entries and leaves the hash (the section) and unrelated parameters alone.
const URL_KEYS = ['hv', 'ef', 'es', 'if'];
function writeUrl(): void {
  const params = new URLSearchParams(window.location.search);
  for (const k of URL_KEYS) params.delete(k);
  for (const [k, v] of Object.entries(viewStateToParams({ open: [...open.value], evidence: evidenceFilter.value, story: evidenceStory.value, issues: issueFilter.value }))) params.set(k, v);
  const q = params.toString();
  const next = `${window.location.pathname}${q === '' ? '' : `?${q}`}${window.location.hash}`;
  if (next !== `${window.location.pathname}${window.location.search}${window.location.hash}`) window.history.replaceState(window.history.state, '', next);
}
watch([open, evidenceFilter, evidenceStory, issueFilter], writeUrl);
onBeforeUnmount(() => {
  const params = new URLSearchParams(window.location.search);
  for (const k of URL_KEYS) params.delete(k);
  const q = params.toString();
  window.history.replaceState(window.history.state, '', `${window.location.pathname}${q === '' ? '' : `?${q}`}${window.location.hash}`);
});
const openGroups = ref(new Set<string>());
const showEmptyStories = ref(false);

function toggle(id: DetailId): void {
  const next = new Set(open.value);
  if (next.has(id)) next.delete(id);
  else next.add(id);
  open.value = next;
}
function toggleGroup(command: string): void {
  const next = new Set(openGroups.value);
  if (next.has(command)) next.delete(command);
  else next.add(command);
  openGroups.value = next;
}
async function reveal(t: AttentionTarget): Promise<void> {
  if (t.evidence !== undefined) {
    evidenceFilter.value = t.evidence;
    evidenceStory.value = null;
  }
  if (t.block === 'issues') issueFilter.value = t.issues ?? null;
  open.value = new Set(open.value).add(t.block);
  await nextTick();
  document.getElementById(`hv-${t.block}`)?.scrollIntoView?.({ block: 'start' });
}

const cards = computed(() => (r.value === null ? [] : attentionCards(r.value)));
const reasonItemsList = computed<ReasonItem[]>(() => (r.value === null ? [] : reasonItems(r.value.statusReasons, r.value.outstanding.issues)));
const reasonGroups = computed(() => LEVEL_ORDER.map((level) => ({ level, items: reasonItemsList.value.filter((i) => i.level === level) })).filter((g) => g.items.length > 0));
// One equal segment per reason code (already ordered by level), with a small gap between segments.
const ringArcs = computed(() => {
  const n = reasonItemsList.value.length;
  const seg = 100 / Math.max(n, 1);
  const gap = n > 1 ? Math.min(2.2, seg * 0.3) : 0;
  return reasonItemsList.value.map((c, i) => ({ code: c.code, level: c.level, dash: seg - gap, at: i * seg }));
});
const ringLabel = computed(() => {
  const n = reasonItemsList.value.length;
  if (n === 0) return 'No status reasons.';
  return `${n} status reasons: ${reasonGroups.value.map((g) => `${g.items.length} ${LEVEL_LABEL[g.level].toLowerCase()}`).join(', ')}.`;
});
const CARD_COLOR: Record<string, string> = {
  'failed-evidence': 'coral', conflicts: 'coral', 'failed-missions': 'coral', unverified: 'pink', untracked: 'pink', decisions: 'violet',
  'stale-evidence': 'sky', governance: 'indigo', 'no-story': 'mint', 'no-checkpoint': 'cyan',
};
const CARD_ICON: Record<string, string> = {
  'failed-evidence': '✕', conflicts: '≠', 'failed-missions': '✕', unverified: '?', untracked: '!', decisions: '⚑',
  'stale-evidence': '◷', governance: '§', 'no-story': '⌁', 'no-checkpoint': '▶',
};
// The per-day chart exists only for the first card, only for evidence categories, and only when the dates support it.
const mainChart = computed(() => {
  const c = cards.value[0];
  if (r.value === null || c === undefined || c.levels === undefined) return null;
  return evidenceDayChart(r.value.verification.items, c.levels);
});
const mainChartMax = computed(() => Math.max(1, ...(mainChart.value?.bars.map((b) => b.count) ?? [1])));
const mainChartCaption = computed(() => {
  const c = cards.value[0];
  const ch = mainChart.value;
  if (c === undefined || ch === null) return '';
  const what = c.id === 'failed-evidence' ? 'failed checks' : 'stale or unknown checks';
  const part = ch.counted < c.count ? ` · ${ch.counted} of ${c.count} (newest ${r.value?.verification.items.length ?? 0} records)` : '';
  return `${what} by day · ${CHART_DAYS} days to ${ch.to}${part}`;
});
const mainChartLabel = computed(() => `${mainChartCaption.value}. ${mainChart.value?.bars.filter((b) => b.count > 0).map((b) => `${b.date}: ${b.count}`).join('; ') ?? ''}`);
const chartForCard = computed(() => (mainChart.value === null ? null : { bars: mainChart.value.bars, max: mainChartMax.value, caption: mainChartCaption.value, label: mainChartLabel.value }));

// ---- Card <-> ring link (presentation only) ----
// Hovering or focusing a card lights its reason codes in the ring; hovering a ring segment lights the cards that own it.
const cardCodes = computed(() => new Map(cards.value.map((c) => [c.id, r.value === null ? [] : cardReasonCodes(c.id, r.value)])));
const hotCodes = ref<string[] | null>(null);
const hotSeg = ref<string | null>(null);
function setHot(card: AttentionCard, on: boolean): void {
  const codes = cardCodes.value.get(card.id) ?? [];
  hotCodes.value = on && codes.length > 0 ? codes : null;
}
const isHotSeg = (code: string): boolean => hotCodes.value?.includes(code) === true;
const isLinked = (card: AttentionCard): boolean => hotSeg.value !== null && (cardCodes.value.get(card.id) ?? []).includes(hotSeg.value);

// ---- Card -> detail panel (FLIP) ----
interface OpenPanel { card: AttentionCard; el: HTMLElement; rect: DOMRect; color: string }
const panelOpen = ref<OpenPanel | null>(null);
function openPanel(card: AttentionCard, el: HTMLElement): void {
  hotCodes.value = null;
  panelOpen.value = { card, el, rect: el.getBoundingClientRect(), color: CARD_COLOR[card.id] ?? 'indigo' };
  // The card stays hidden for as long as the panel is its stand-in (the panel grows out of its rectangle).
  if (motionAllowed()) el.style.visibility = 'hidden';
}
const panelEntries = computed(() => (panelOpen.value === null || r.value === null ? { entries: [], countOnly: true } : cardEntries(panelOpen.value.card.id, r.value)));
async function panelClosed(then: 'back' | 'details'): Promise<void> {
  const p = panelOpen.value;
  panelOpen.value = null;
  if (p === null) return;
  p.el.style.visibility = '';
  await nextTick();
  p.el.focus({ preventScroll: true });
  if (then === 'details') await reveal(p.card.target);
}

// Looping decoration (the heartbeat) pauses while the tab is hidden.
const tabHidden = ref(typeof document !== 'undefined' && document.hidden);
const onVisibility = (): void => { tabHidden.value = document.hidden; };
onMounted(() => document.addEventListener('visibilitychange', onVisibility));
onBeforeUnmount(() => document.removeEventListener('visibilitychange', onVisibility));

function goReason(code: string): void {
  const meta = classifyReason(code, r.value?.outstanding.issues ?? []);
  void reveal({
    block: meta.target,
    evidence: meta.evidenceFilter,
    issues: meta.target === 'issues' && (r.value?.outstanding.issues ?? []).some((i) => i.code === code) ? { type: 'code', value: code } : null,
  });
}

const evidenceSegs = computed(() => (r.value === null ? [] : evidenceSegments(r.value.verification.counts)));
const missionSegs = computed(() => (r.value === null ? [] : missionSegments(r.value.missions)));
const storySegs = computed(() => (r.value === null ? [] : storySegments(r.value.progress)));
const adrSegs = computed(() => (r.value === null ? [] : adrSegments(r.value.architecture)));
const storyOptions = computed(() => (r.value === null ? [] : evidenceStoryIds(r.value.verification)));
const evInsight = computed(() => (r.value === null ? null : evidenceInsight(r.value.verification.counts)));
const msInsight = computed(() => (r.value === null ? null : missionInsight(r.value.missions)));
const evAccent = computed(() => (r.value === null ? 'pink' : evidenceAccent(r.value.verification.counts)));
const msAccent = computed(() => (r.value === null ? 'cyan' : missionAccent(r.value.missions)));
const evTotal = computed(() => (r.value === null ? 0 : evidenceTotal(r.value.verification.counts)));
const evGroups = computed(() => (r.value === null ? [] : groupEvidence(r.value.verification, evidenceFilter.value, evidenceStory.value)));
const issueGroups = computed(() => (r.value === null ? [] : groupIssues(r.value.outstanding.issues, issueFilter.value)));
const allIssueGroups = computed(() => (r.value === null ? [] : groupIssues(r.value.outstanding.issues)));
const busyStories = computed(() => (r.value === null ? [] : r.value.progress.stories.filter((s) => !storyHasNoWork(s))));
const quietStories = computed(() => (r.value === null ? [] : r.value.progress.stories.filter(storyHasNoWork)));
const shownStories = computed(() => (showEmptyStories.value ? r.value?.progress.stories ?? [] : busyStories.value));

const FILTERS: { id: EvidenceFilter; label: string }[] = [
  { id: 'all', label: 'All' }, { id: 'failed', label: 'Failed' }, { id: 'stale', label: 'Stale' }, { id: 'verified', label: 'Verified' },
  { id: 'reported', label: 'Reported' }, { id: 'unknown', label: 'Unknown' }, { id: 'observed', label: 'Observed only' },
];
const filterLabel = computed(() => {
  const f = issueFilter.value;
  return f === null ? '' : f.type === 'governance' ? 'governance findings' : f.type === 'kind' ? `${f.value} issues` : f.value;
});
const SQ_MAX = 30;
const gitText = computed(() => {
  const g = r.value?.verification.git;
  if (g === undefined || !g.available) return 'unavailable';
  return `${g.head?.slice(0, 12) ?? '(none)'} · ${g.dirty === null ? 'tree UNKNOWN' : g.dirty ? 'tree DIRTY' : 'tree clean'}`;
});
const phaseText = computed(() => {
  const a = r.value?.project.activePhase;
  return a === undefined ? '' : a.kind === 'phase' ? (a.id ?? '') : a.kind === 'none' ? 'none declared' : a.kind;
});
const storyText = computed(() => {
  const c = r.value?.project.currentStory;
  return c === undefined ? '' : c.kind === 'ids' ? c.ids.join(', ') : c.kind === 'none' ? 'none recorded' : 'UNKNOWN';
});
const ids = (xs: { id: string }[], n = 3): string => xs.slice(0, n).map((x) => x.id).join(', ') + (xs.length > n ? ' …' : '');
</script>

<template>
  <section id="handover" class="panel hv" :class="{ 'hv-paused': tabHidden }" aria-labelledby="handover-h">
    <div class="hv-head">
      <div>
        <h2 id="handover-h">Handover</h2>
        <p class="muted">
          What autonomous work left behind, restated from project documents, mission history and recorded evidence — with provenance. This view runs no tests.
        </p>
      </div>
      <button v-if="!isDemo" type="button" class="hv-refresh" data-testid="handover-refresh" :disabled="state.status === 'loading'" @click="load"><span aria-hidden="true">↻ </span>Refresh handover</button>
    </div>
    <p v-if="demoReport === null" class="muted" data-testid="handover-demo-none">This demo scenario has no handover report.</p>

    <p v-else-if="state.status === 'loading' || state.status === 'idle'" class="muted" role="status" data-testid="handover-loading">Loading handover…</p>
    <p v-else-if="state.status === 'error'" class="empty" role="alert" data-testid="handover-error">
      <span class="unknown">NOT AVAILABLE</span> {{ state.message }}
    </p>

    <template v-else-if="r !== null">
      <!-- 2. Verdict -->
      <div class="hv-verdict hv-v2" :class="`hv-t-${STATUS_TONE[r.status]} hv-st-${r.status}`" data-testid="handover-status">
        <div class="hv-ringcol">
          <div class="hv-ring" :class="{ 'hv-ring-dim': hotCodes !== null }" role="img" :aria-label="ringLabel" data-testid="handover-ring">
            <svg viewBox="0 0 60 60" aria-hidden="true" focusable="false">
              <circle class="hv-ring-ticks" cx="30" cy="30" r="29" fill="none" pathLength="100" />
              <circle class="hv-ring-dash" cx="30" cy="30" r="26.5" fill="none" />
              <circle class="hv-ring-track" cx="30" cy="30" r="22" fill="none" />
              <circle v-if="reasonItemsList.length === 0" class="hv-ring-seg hv-lv-ok" cx="30" cy="30" r="22" fill="none" pathLength="100" stroke-dasharray="100 0" transform="rotate(-90 30 30)" data-testid="handover-ring-seg" />
              <circle v-for="(a, i) in ringArcs" :key="a.code" class="hv-ring-seg" :class="[`hv-lv-${a.level}`, { 'hv-hot': isHotSeg(a.code) }]" cx="30" cy="30" r="22" fill="none" pathLength="100"
                :stroke-dasharray="`${a.dash} ${100 - a.dash}`" :stroke-dashoffset="-a.at" transform="rotate(-90 30 30)" data-testid="handover-ring-seg" @click="goReason(a.code)" @pointerenter="hotSeg = a.code" @pointerleave="hotSeg = null"><title>{{ a.code }} · {{ LEVEL_LABEL[a.level] }}</title></circle>
            </svg>
            <span class="hv-ring-n" data-testid="handover-ring-count">{{ reasonItemsList.length }}</span>
            <span class="hv-ring-k">REASONS</span>
          </div>
        </div>
        <div class="hv-verdict-main">
          <p class="hv-kicker">REVIEWABILITY STATUS</p>
          <p class="hv-verdict-title" data-testid="handover-verdict">{{ STATUS_LABEL[r.status] }}</p>
          <p class="hv-vnote">A reviewability status. It does not say the project is correct or production-ready.</p>
          <div v-if="reasonItemsList.length > 0" class="hv-levels" data-testid="handover-reasons" aria-label="Status reasons by severity; select one to open its details">
            <div v-for="g in reasonGroups" :key="g.level" class="hv-level" :class="`hv-lv-${g.level}`" role="group" :aria-label="LEVEL_LABEL[g.level]" :data-testid="`handover-level-${g.level}`">
              <h4 class="hv-level-k"><span class="hv-level-dot" aria-hidden="true" />{{ LEVEL_LABEL[g.level] }}</h4>
              <ul class="hv-chips">
                <li v-for="c in g.items" :key="c.code">
                  <button type="button" class="hv-chip" :class="`hv-c-${c.meta.tone}`" data-testid="handover-reason" @click="goReason(c.code)">
                    <code>{{ c.code }}</code><span class="sr-only"> — {{ LEVEL_LABEL[c.level] }}{{ c.unclassified ? ', severity not defined' : '' }}</span>
                  </button>
                </li>
              </ul>
            </div>
          </div>
          <div class="hv-actions">
            <button v-if="cards.length > 0" type="button" class="hv-act hv-act-main" data-testid="handover-start" @click="reveal(cards[0].target)">Start with {{ cards[0].title.toLowerCase() }} <span aria-hidden="true">→</span></button>
            <button type="button" class="hv-act" data-testid="handover-diagnostics" @click="emit('navigate', 'diagnostics')">Diagnostics</button>
          </div>
        </div>
        <aside class="hv-passport" data-testid="handover-passport" aria-label="Project passport">
          <p class="hv-pname">{{ r.project.name ?? 'UNKNOWN' }}</p>
          <p class="hv-pkicker">Project passport</p>
          <div class="hv-tiles">
            <div class="hv-tile"><span class="hv-tk">Phase</span><code class="hv-tv">{{ phaseText }}</code></div>
            <div class="hv-tile"><span class="hv-tk">Story</span><code class="hv-tv">{{ storyText }}</code></div>
            <div class="hv-tile hv-tile-wide" data-testid="handover-governance">
              <span class="hv-tk">Governance</span>
              <span class="hv-tv hv-tv-row">
                <template v-if="r.project.governance.result === 'NOT_CHECKED'"><StatusPill tone="neutral" label="NOT CHECKED" /></template>
                <template v-else-if="r.project.governance.result === 'NO_ISSUES'"><span>no findings (not a proof of correctness)</span></template>
                <template v-else>
                  <StatusPill :tone="r.project.governance.errors > 0 ? 'err' : 'ok'" :label="`${r.project.governance.errors} errors`" />
                  <StatusPill :tone="r.project.governance.warnings > 0 ? 'meta' : 'neutral'" :label="`${r.project.governance.warnings} warnings`" />
                </template>
                <button type="button" class="hv-plink" @click="emit('navigate', 'diagnostics')">Diagnostics →</button>
              </span>
            </div>
            <div class="hv-tile hv-tile-wide" data-testid="handover-passport-git">
              <span class="hv-tk">Git</span>
              <span class="hv-tv hv-tv-row">
                <template v-if="!r.verification.git.available"><StatusPill tone="neutral" label="UNAVAILABLE" /></template>
                <template v-else>
                  <code>{{ r.verification.git.head?.slice(0, 12) ?? '(none)' }}</code>
                  <StatusPill :tone="r.verification.git.dirty === null ? 'neutral' : r.verification.git.dirty ? 'check' : 'ok'" :label="r.verification.git.dirty === null ? 'TREE UNKNOWN' : r.verification.git.dirty ? 'TREE DIRTY' : 'TREE CLEAN'" />
                </template>
              </span>
            </div>
          </div>
        </aside>
      </div>

      <!-- 3. Needs your attention -->
      <h3 class="hv-h">Needs your attention <span class="hv-hint">most important first · select to expand</span></h3>
      <ul v-if="cards.length > 0" class="hv-attn" data-testid="handover-attention-list">
        <li v-for="(c, i) in cards" :key="c.id" :class="{ 'hv-attn-main': i === 0 }">
          <HandoverCard :card="c" :index="i" :color="CARD_COLOR[c.id] ?? 'indigo'" :icon="CARD_ICON[c.id] ?? '•'" :main="i === 0" :linked="isLinked(c)" :chart="i === 0 ? chartForCard : null"
            @hot="setHot(c, $event)" @open="openPanel(c, $event)" />
        </li>
      </ul>
      <p v-else-if="r.status === 'READY_FOR_REVIEW'" class="hv-calm" data-testid="handover-nothing">Nothing needs your attention. This does not mean the project is correct.</p>
      <p v-else class="hv-calm" data-testid="handover-nothing">No itemised attention category has a non-zero count; the status above still applies.</p>

      <!-- 4. Project state -->
      <h3 class="hv-h">Project state <span class="hv-hint">as reported by documents and records</span></h3>
      <div class="hv-state">
        <article class="hv-glass hv-sc" :class="`hv-k-${evAccent}`" data-testid="handover-state-evidence">
          <header><h4>Verification evidence</h4></header>
          <p v-if="evInsight" class="hv-insight" data-testid="handover-insight-evidence"><strong v-if="evInsight.hl !== null" :class="`hv-hl hv-hl-${evInsight.tone}`">{{ evInsight.hl }}</strong>{{ evInsight.text }}</p>
          <HandoverRing title="Verification evidence" :segments="evidenceSegs" center-sub="RECORDS" :center-main="String(evTotal)" />
          <p class="hv-note hv-notei"><span aria-hidden="true">ⓘ </span>VERIFIED: MONOLITH ran it, it passed, and HEAD is unchanged on a clean tree. REPORTED is a statement, not verification.</p>
        </article>
        <article class="hv-glass hv-sc" :class="`hv-k-${msAccent}`" data-testid="handover-state-missions">
          <header><h4>Missions</h4></header>
          <p v-if="msInsight" class="hv-insight" data-testid="handover-insight-missions"><strong v-if="msInsight.hl !== null" :class="`hv-hl hv-hl-${msInsight.tone}`">{{ msInsight.hl }}</strong>{{ msInsight.text }}</p>
          <HandoverRing title="Missions" :segments="missionSegs" center-sub="MISSIONS" :center-main="String(r.missions.total)" />
          <p class="hv-note hv-notei hv-foot"><code>{{ r.missions.checkpoints }}</code> checkpoints
            <span v-if="r.execution" class="hv-xpill" :class="r.execution.enforcement === 'configured-hook-found' ? 'hv-xp-ok' : r.execution.enforcement === 'inactive-off' ? 'hv-xp-grey' : 'hv-xp-attn'" data-testid="handover-state-execution"><span class="sr-only">Managed Execution </span>{{ executionPillLabel(r.execution) }}</span>
            <span v-else class="hv-xpill hv-xp-grey">Managed Execution not reported</span>
          </p>
        </article>
        <article class="hv-glass hv-sc hv-k-violet" data-testid="handover-state-stories">
          <header><h4>Stories &amp; decisions</h4><span class="hv-tag">reported</span></header>
          <p class="hv-sub hv-seclabel">Stories · <code>{{ r.progress.stories.length }}</code></p>
          <HandoverRing size="sm" title="Stories" :segments="storySegs" center-sub="FINALIZED" :center-main="`${r.progress.finalized}/${r.progress.stories.length}`" />
          <p class="hv-sub hv-seclabel">Architecture decisions · <code>{{ r.architecture.total }}</code><template v-if="!r.architecture.available"> (docs/adr not available)</template></p>
          <HandoverRing size="sm" title="Architecture decisions" :segments="adrSegs" center-sub="ACCEPTED" :center-main="`${r.architecture.accepted}/${r.architecture.total}`" />
          <p v-if="r.architecture.unrecognized + r.architecture.missingMetadata > 0" class="hv-note hv-notei"><span aria-hidden="true">ⓘ </span>Not in the ring: <code>{{ r.architecture.unrecognized }}</code> unrecognised, <code>{{ r.architecture.missingMetadata }}</code> with missing metadata.</p>
        </article>
      </div>

      <!-- 5. Details -->
      <h3 class="hv-h">Details <span class="hv-hint">everything stays available — collapsed by default</span></h3>

      <HandoverBlock id="issues" color="pink" icon="!" title="Outstanding issues" :summary="allIssueGroups.slice(0, 3).map((g) => g.code + (g.items.length > 1 ? ` ×${g.items.length}` : '')).join(' · ') + (allIssueGroups.length > 3 ? ' · …' : '')" :open="open.has('issues')" nav-label="Diagnostics" @toggle="toggle('issues')" @nav="emit('navigate', 'diagnostics')">
        <template #badges><span class="hv-badge" :class="r.outstanding.issues.length > 0 ? 'hv-b-attn' : ''">{{ r.outstanding.issues.length > 0 ? 'attention' : 'none listed' }}</span></template>
        <p v-if="issueFilter !== null" class="hv-filterbar">Showing {{ filterLabel }} <button type="button" class="link" data-testid="handover-clear-issues" @click="issueFilter = null">Show all issues</button></p>
        <p v-if="r.outstanding.issues.length === 0" class="empty" data-testid="handover-no-issues">None listed. This does not mean the project is correct.</p>
        <p v-else-if="issueGroups.length === 0" class="empty">No issue matches this filter.</p>
        <section v-for="g in issueGroups" :key="g.code" class="hv-igroup" data-testid="handover-issue-group">
          <h4><code>{{ g.code }}</code> <StatusPill :tone="ISSUE_TONE[g.kind] ?? 'neutral'" :label="g.kind.toUpperCase()" /> <span class="hv-count">×{{ g.items.length }}</span></h4>
          <ul class="cards">
            <li v-for="(i, n) in g.items" :key="n" class="card" data-testid="handover-issue">
              <div class="card-head">
                <code>{{ i.code }}</code>
                <StatusPill :tone="ISSUE_TONE[i.kind] ?? 'neutral'" :label="i.kind.toUpperCase()" />
              </div>
              <p>{{ i.message }}</p>
              <p v-if="i.basis" class="muted">Basis: <code>{{ i.basis }}</code></p>
            </li>
          </ul>
        </section>
        <h4 class="hv-sec">Owner decisions required</h4>
        <p v-if="r.outstanding.ownerDecisions.length === 0" class="empty" data-testid="handover-no-decisions">None established from the sources.</p>
        <ul v-else>
          <li v-for="(d, n) in r.outstanding.ownerDecisions" :key="n" data-testid="handover-decision"><strong>{{ d.code }}</strong> <code>{{ d.subject }}</code> — {{ d.message }} <span class="muted">(basis: {{ d.basis }})</span></li>
        </ul>
      </HandoverBlock>

      <HandoverBlock id="evidence" color="coral" icon="✓" title="Verification evidence" :summary="`${evTotal} records, grouped by command`" :open="open.has('evidence')" @toggle="toggle('evidence')">
        <template #badges>
          <span v-if="r.verification.counts.failed > 0" class="hv-badge hv-b-err">{{ r.verification.counts.failed }} failed</span>
          <span v-if="r.verification.counts.stale > 0" class="hv-badge hv-b-stale">{{ r.verification.counts.stale }} stale</span>
        </template>
        <p v-if="r.verification.storiesWithoutVerifiedEvidence.length > 0" data-testid="handover-unverified">
          <span class="unknown">UNVERIFIED</span> Completed missions without VERIFIED evidence: {{ r.verification.storiesWithoutVerifiedEvidence.join(', ') }}
        </p>
        <p class="muted" data-testid="handover-git">
          Git:
          <template v-if="!r.verification.git.available">unavailable — freshness is UNKNOWN</template>
          <template v-else>HEAD <code>{{ r.verification.git.head?.slice(0, 12) ?? '(none)' }}</code>, working tree {{ r.verification.git.dirty === null ? 'UNKNOWN' : r.verification.git.dirty ? 'DIRTY' : 'clean' }}</template>
        </p>
        <p data-testid="handover-evidence-counts">
          <StatusPill tone="ok" :label="`VERIFIED ${r.verification.counts.verified}`" />
          <StatusPill tone="info" :label="`REPORTED ${r.verification.counts.reported}`" />
          <StatusPill tone="stale" :label="`STALE ${r.verification.counts.stale}`" />
          <StatusPill tone="neutral" :label="`UNKNOWN ${r.verification.counts.unknown}`" />
          <StatusPill tone="err" :label="`FAILED ${r.verification.counts.failed}`" />
        </p>
        <p class="muted">VERIFIED: MONOLITH ran the command, it passed, and the revision still equals HEAD on a clean tree. REPORTED is somebody's statement, not verification.</p>
        <p v-if="r.verification.items.length < evTotal" class="muted" role="status" data-testid="handover-evidence-cut">Showing the newest {{ r.verification.items.length }} of {{ evTotal }} records; the counts above cover all of them.</p>
        <p v-if="r.verification.unreadableRecords > 0" class="muted"><span class="unknown">{{ r.verification.unreadableRecords }}</span> evidence file(s) could not be read.</p>
        <p v-if="r.verification.items.length === 0" class="empty" data-testid="handover-no-evidence"><span class="unknown">NONE</span> No verification evidence is recorded.</p>
        <template v-else>
          <div class="hv-filters" role="group" aria-label="Filter evidence">
            <button v-for="f in FILTERS" :key="f.id" type="button" class="hv-fbtn" :aria-pressed="evidenceFilter === f.id" :data-testid="`handover-filter-${f.id}`" @click="evidenceFilter = f.id">{{ f.label }}</button>
          </div>
          <label v-if="storyOptions.length > 0" class="hv-storysel">Story
            <select v-model="evidenceStory" data-testid="handover-filter-story">
              <option :value="null">All stories</option>
              <option v-for="id in storyOptions" :key="id" :value="id">{{ id }}</option>
            </select>
          </label>
          <p v-if="evGroups.length === 0" class="empty" data-testid="handover-filter-empty">No recorded command matches this filter.</p>
          <ul class="hv-groups">
            <li v-for="g in evGroups" :key="g.command" data-testid="handover-evidence-group">
              <button type="button" class="hv-grow" :aria-expanded="openGroups.has(g.command)" :aria-label="`${g.command}: ${g.runs} run(s), last ${g.lastLevel}`" @click="toggleGroup(g.command)">
                <code class="hv-cmd">{{ g.command }}</code>
                <span class="hv-squares" aria-hidden="true"><span v-if="g.runs > Math.min(g.sequence.length, SQ_MAX)" class="hv-sqmore">+{{ g.runs - Math.min(g.sequence.length, SQ_MAX) }}</span><span v-for="(lv, n) in g.sequence.slice(-SQ_MAX)" :key="n" class="hv-sq" :class="`hv-sq-${SQ_TONE[lv]}`" :title="lv" /></span>
                <code class="hv-range">{{ idRange(g) }}</code>
                <span class="hv-last"><StatusPill :tone="LEVEL_TONE[g.lastLevel] ?? 'neutral'" :label="g.lastLevel" /> <span class="muted">{{ g.runs }} run(s)<template v-if="g.failedRuns > 0 && g.lastLevel !== 'FAILED'"> · {{ g.failedRuns }} failed earlier</template> · {{ g.lastFreshness }}</span></span>
              </button>
              <p v-if="openGroups.has(g.command) && g.items.length < g.runs" class="muted hv-cutnote">Showing the newest {{ g.items.length }} of {{ g.runs }} records of this command; the report lists no more.</p>
              <ul v-if="openGroups.has(g.command)" class="cards hv-items">
                <li v-for="e in g.items" :key="e.id" class="card" data-testid="handover-evidence">
                  <div class="card-head">
                    <code>{{ e.id }}</code>
                    <StatusPill :tone="LEVEL_TONE[e.level] ?? 'neutral'" :label="e.level" />
                  </div>
                  <p><code>{{ e.command }}</code></p>
                  <p class="muted">{{ e.provenance }} · {{ e.result }} · {{ e.freshness }} ({{ e.freshnessReason }}) · story {{ e.storyId ?? 'none' }} · {{ e.recordedAt }}</p>
                </li>
              </ul>
            </li>
          </ul>
        </template>
      </HandoverBlock>

      <HandoverBlock id="stories" color="violet" icon="◇" title="Stories" :summary="`${r.progress.stories.length} · ${quietStories.length} with no missions or evidence`" :open="open.has('stories')" nav-label="Roadmap" @toggle="toggle('stories')" @nav="emit('navigate', 'roadmap')">
        <template #badges><span v-if="r.progress.awaitingReview.length > 0" class="hv-badge hv-b-info">{{ r.progress.awaitingReview.length }} awaiting review</span></template>
        <p class="hv-sub"><span class="hv-tag">REPORTED by the project documents</span></p>
        <p data-testid="handover-progress">
          Planned {{ r.progress.planned }} · Active {{ r.progress.active }} · Finalized {{ r.progress.finalized }} · Listed, not final {{ r.progress.listedNotFinal }} · Unclassified {{ r.progress.unknown }}
        </p>
        <p v-if="r.progress.awaitingReview.length > 0" data-testid="handover-awaiting">Awaiting review (story-index says so): {{ r.progress.awaitingReview.join(', ') }}</p>
        <p v-if="r.progress.stories.length === 0" class="empty" data-testid="handover-no-stories">No story is known from the documents or missions.</p>
        <template v-else>
          <div class="hv-tablewrap">
            <table class="hv-table">
              <caption class="sr-only">Stories with their missions and evidence</caption>
              <thead><tr><th scope="col">Story</th><th scope="col">State</th><th scope="col">Missions</th><th scope="col">Evidence</th></tr></thead>
              <tbody>
                <tr v-for="s in shownStories" :key="s.id" data-testid="handover-story">
                  <th scope="row"><code>{{ s.id }}</code></th>
                  <td><StatusPill :tone="s.consistency === 'CONFLICT' ? 'err' : 'neutral'" :label="storyLabel(s)" /><template v-if="s.consistency !== 'CONSISTENT'"> <span class="muted">documents {{ s.consistency }}</span></template></td>
                  <td>{{ s.missions.completed }} completed · {{ s.missions.inProgress }} open · {{ s.missions.failed }} failed</td>
                  <td>
                    <HandoverBar compact :title="`Evidence of ${s.id}`" :segments="evidenceSegments(s.evidence)" />
                    <span class="muted">{{ s.evidence.verified }} verified · {{ s.evidence.reported }} reported · {{ s.evidence.stale }} stale · {{ s.evidence.unknown }} unknown · {{ s.evidence.failed }} failed</span>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
          <p v-if="quietStories.length > 0" class="hv-quiet">
            <button type="button" class="link" :aria-expanded="showEmptyStories" data-testid="handover-quiet-toggle" @click="showEmptyStories = !showEmptyStories">
              {{ showEmptyStories ? 'Hide' : 'Show' }} {{ quietStories.length }} stories with no missions or evidence
            </button>
          </p>
        </template>
        <p v-if="r.progress.storiesTruncated" class="empty" role="status"><span class="unknown">INCOMPLETE</span> The story list was cut.</p>
      </HandoverBlock>

      <HandoverBlock id="missions" color="cyan" icon="▶" title="Mission history" :summary="`${r.missions.total} missions · ${ids(r.missions.active) || 'none active'}`" :open="open.has('missions')" nav-label="Development History" @toggle="toggle('missions')" @nav="emit('navigate', 'history')">
        <template #badges><span v-if="r.missions.inProgress > 0" class="hv-badge hv-b-info">{{ r.missions.inProgress }} active</span><span v-if="r.missions.failed > 0" class="hv-badge hv-b-err">{{ r.missions.failed }} failed</span></template>
        <p data-testid="handover-missions">
          {{ r.missions.total }} total: {{ r.missions.completed }} completed · {{ r.missions.failed }} failed · {{ r.missions.cancelled }} cancelled · {{ r.missions.inProgress }} active ·
          {{ r.missions.checkpoints }} checkpoint(s) · {{ r.missions.withoutStoryLink }} without a story link
        </p>
        <p v-if="r.missions.truncated" class="empty" role="status"><span class="unknown">INCOMPLETE</span> The mission list was cut; counts cover every mission, details only the newest.</p>
        <ul v-if="r.missions.active.length > 0">
          <li v-for="m in r.missions.active" :key="m.id" data-testid="handover-active-mission"><code>{{ m.id }}</code> {{ m.title }} — {{ m.checkpointCount }} checkpoint(s)</li>
        </ul>
        <template v-if="r.missions.failedMissions.length > 0">
          <h4 class="hv-sec">Failed missions</h4>
          <ul><li v-for="m in r.missions.failedMissions" :key="m.id" data-testid="handover-failed-mission"><code>{{ m.id }}</code> {{ m.title }} — story {{ m.storyId ?? 'none' }}</li></ul>
        </template>
        <template v-if="r.missions.activeWithoutCheckpoint.length > 0">
          <h4 class="hv-sec">Active without a checkpoint</h4>
          <ul><li v-for="m in r.missions.activeWithoutCheckpoint" :key="m.id" data-testid="handover-nockpt-mission"><code>{{ m.id }}</code> {{ m.title }}</li></ul>
        </template>
      </HandoverBlock>

      <HandoverBlock v-if="r.execution" id="execution" color="mint" icon="⚙" title="Execution discipline" :summary="`${r.execution.mode} · ${r.execution.enforcement.replace(/-/g, ' ')} · ${r.execution.activeContexts.length} owner(s)`" :open="open.has('execution')" @toggle="toggle('execution')">
        <template #badges><span class="hv-badge" :class="r.execution.enforcement === 'configured-hook-found' ? 'hv-b-ok' : r.execution.enforcement === 'inactive-off' ? '' : 'hv-b-warn'">{{ r.execution.enforcement === 'configured-hook-found' ? 'hook found' : r.execution.enforcement.replace(/-/g, ' ') }}</span></template>
        <p data-testid="handover-execution">
          <StatusPill :tone="r.execution.enforcement === 'configured-hook-found' ? 'info' : r.execution.enforcement === 'inactive-off' ? 'neutral' : 'warn'" :label="`${r.execution.mode.toUpperCase()} · ${r.execution.enforcement}`" />
          {{ r.execution.summary }}
        </p>
        <ul v-if="r.execution.activeContexts.length > 0" class="list" data-testid="handover-contexts">
          <li v-for="c in r.execution.activeContexts" :key="c.missionId">
            <code>{{ c.missionId }}</code>
            <template v-if="c.relation === 'unowned'"> — no owner recorded (manual/legacy mission)</template>
            <template v-else> — {{ c.relation }}, owner {{ c.agent }}; owner liveness {{ c.liveness.toUpperCase() }}</template>
          </li>
        </ul>
        <p v-if="r.execution.untrackedImplementation === true" class="muted" data-testid="handover-untracked">UNTRACKED IMPLEMENTATION: uncommitted changes exist and no active mission is owned by this worktree.</p>
      </HandoverBlock>

      <HandoverBlock id="architecture" color="indigo" icon="§" title="Architecture decisions" :summary="r.architecture.available ? `${r.architecture.total} ADRs${r.architecture.missingMetadata > 0 ? ` · ${r.architecture.missingMetadata} with missing metadata` : ''}` : 'UNKNOWN'" :open="open.has('architecture')" nav-label="Architecture Decisions" @toggle="toggle('architecture')" @nav="emit('navigate', 'decisions')">
        <template #badges><span v-if="r.architecture.available && !r.architecture.complete" class="hv-badge hv-b-meta">list incomplete</span></template>
        <p data-testid="handover-adr">
          <template v-if="!r.architecture.available"><span class="unknown">UNKNOWN</span> docs/adr is not available.</template>
          <template v-else>
            {{ r.architecture.total }} ADR(s): {{ r.architecture.accepted }} accepted · {{ r.architecture.proposed }} proposed
            <template v-for="o in r.architecture.other" :key="o.status"> · {{ o.count }} {{ o.status }}</template>
            · {{ r.architecture.unrecognized }} unrecognised · {{ r.architecture.missingMetadata }} with missing metadata<template v-if="!r.architecture.complete"> (list incomplete)</template>
          </template>
        </p>
      </HandoverBlock>

      <HandoverBlock id="limits" color="grey" icon="ⓘ" title="Not established by this report" :summary="`${r.limitations.length} statements`" :open="open.has('limits')" @toggle="toggle('limits')">
        <ul class="muted" data-testid="handover-limitations">
          <li v-for="(l, n) in r.limitations" :key="n">{{ l }}</li>
        </ul>
      </HandoverBlock>
    </template>
    <HandoverDetailPanel v-if="panelOpen !== null" :card="panelOpen.card" :color="panelOpen.color" :entries="panelEntries" :card-rect="panelOpen.rect" :current-card-rect="() => panelOpen!.el.getBoundingClientRect()" @closed="panelClosed" />
  </section>
</template>
