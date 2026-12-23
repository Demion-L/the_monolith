<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import type {
  ActivePhaseView,
  Checkpoint,
  DevelopmentHistory,
  Diagnostic,
  Mission,
  ProjectOverview,
  Section,
  StateProvenanceView,
  StoryState,
  StructuredRoadmapView,
  StructuredStoryIndexView,
} from '../types/dashboard';
import type { SectionId } from '../sections';
import { stripDecorativeMarkers } from '../knowledge';
import { extractStoryFields, splitLead, splitMilestone, splitStatus, splitTitle, statusKind, statusTags } from '../storyFields';
import ValueOrUnknown from './ValueOrUnknown.vue';
import ProjectStateCards from './ProjectStateCards.vue';
import StatusPill from './StatusPill.vue';
import { attentionCards } from '../handoverView';
import type { HandoverLoadState } from '../live/handover';
import { lastCompleted, nextStep } from '../continuity';
import type { DoneSlot, NextStep } from '../continuity';
import { activeMissionViews, groupByMission, phaseStrip, relativeTime } from '../overviewModel';

/**
 * Mission Command Overview (UI-009). Presentation only: every value is a Core
 * read-model field shown as given. Nothing is parsed from Markdown, no status is
 * derived, no severity is assigned, and nothing is invented when Core is silent.
 */
const props = defineProps<{
  overview: ProjectOverview;
  roadmap?: StructuredRoadmapView;
  storyIndex?: Section<StructuredStoryIndexView>;
  diagnostics?: Diagnostic[];
  sources?: { total: number; available: number };
  provenance?: StateProvenanceView;
  checkpoints?: Checkpoint[] | null;
  /** Core's Development History; Recent Activity reads its `recent` events. `undefined` = not provided (block hidden). */
  history?: Section<DevelopmentHistory>;
  /** Operational missions (Core's Coordinatorium model). Listed here only when there are active ones. */
  missions?: Mission[] | null;
  /** The handover report (Project State and attention). `undefined` = not provided: both blocks are hidden. */
  handover?: HandoverLoadState;
}>();
const emit = defineEmits<{ (e: 'navigate', id: SectionId): void }>();
const go = (id: SectionId): void => emit('navigate', id);

const SOURCE_LABEL: Record<Extract<StoryState, { kind: 'source' }>['status'], string> = {
  absent: 'Source absent',
  corrupt: 'Source corrupt',
  forbidden: 'Source forbidden',
  unreadable: 'Source unreadable',
  unavailable: 'Source unavailable',
};

const PREVIEW_CHARS = 280;
// Preview only: decorative `**`/backtick pairs are dropped for reading; the full text is always the raw source.
const preview = (text: string): { short: string; truncated: boolean } => {
  const shown = stripDecorativeMarkers(text);
  return shown.length > PREVIEW_CHARS
    ? { short: `${shown.slice(0, PREVIEW_CHARS).trimEnd()}…`, truncated: true }
    : { short: shown, truncated: text.length > PREVIEW_CHARS };
};

const story = computed<StoryState | null>(() => props.overview.story ?? null);

/** The raw text Core carries for the current story: structured excerpt first, legacy excerpt otherwise. */
const storyText = computed<string | null>(() => {
  const s = story.value;
  if (s !== null) return s.kind === 'active' || s.kind === 'none' || s.kind === 'unknown' ? s.excerpt : null;
  return props.overview.currentStory ? props.overview.currentStory : null;
});
const storyPreview = computed(() => (storyText.value ? preview(storyText.value) : null));
/** Known labelled lines of the excerpt, or null (unknown format → plain source preview). Extracted text, not a Core fact. */
const fields = computed(() => extractStoryFields(storyText.value));
const title = computed(() => (fields.value?.title ? splitTitle(fields.value.title) : null));
const status = computed(() => (fields.value?.status ? splitStatus(fields.value.status) : null));
const milestone = computed(() => (fields.value?.milestone ? splitMilestone(fields.value.milestone) : null));
const branch = computed(() => (fields.value?.branch ? splitLead(fields.value.branch) : null));
const kind = computed(() => (status.value ? statusKind(status.value.badge) : 'unknown'));
const tags = computed(() => (status.value?.detail ? statusTags(status.value.detail) : null));
// "Live" only when Core also records the story as active; the words in the document alone do not make it so.
const live = computed(() => kind.value === 'progress' && story.value?.kind === 'active');
const sameObjective = computed(() => {
  const goal = fields.value?.objective;
  return !!goal && (goal === fields.value?.title || goal === title.value?.name);
});
const milestoneOpen = ref(false);
// About two lines of text; anything shorter needs no control.
const milestoneLong = computed(() => (milestone.value?.rest.length ?? 0) > 160);
/** The story id sits next to the heading as a chip; without a heading it keeps its own line. */
const chipStory = computed(() => title.value !== null && story.value?.kind === 'active');
const activeMissions = computed(() => (props.missions ?? []).filter((m) => m.status === 'in_progress'));

const hasMissions = computed(
  () => props.overview.activeMissionCount !== undefined || props.overview.finishedMissionCount !== undefined,
);

// ---- Active phase (ActivePhaseView; CURRENT only for a confirmed `phase`) ----
const phase = computed(() => {
  const r = props.roadmap;
  if (r === undefined) return { state: 'unavailable' as const, id: null, title: null, label: 'Unavailable' };
  const a: ActivePhaseView = r.activePhase;
  if (a.kind === 'phase') {
    const match = r.phases.find((p) => p.id === a.id);
    return { state: 'current' as const, id: a.id, title: match?.title ?? null, label: `Phase ${a.id}` };
  }
  const label: Record<Exclude<ActivePhaseView['kind'], 'phase'>, string> = {
    none: 'No active phase declared',
    not_declared: 'Not declared',
    unmatched: 'Uncertain — pointer matches no phase',
    ambiguous: 'Uncertain — contradictory pointers',
  };
  return { state: a.kind, id: null, title: null, label: label[a.kind] };
});

// ---- Story index (Core's StructuredStoryIndexView) ----
const stories = computed(() => {
  const si = props.storyIndex;
  if (si === undefined || si.data === null || si.data.state === 'error' || si.data.state === 'unrecognized') return null;
  return si.data;
});
const storyIndexReason = computed(() => {
  const si = props.storyIndex;
  if (si === undefined) return 'Not provided by this data source';
  if (si.data === null) {
    const s = si.sources[0];
    return s ? `Source ${s.status}${s.code ? ` [${s.code}]` : ''}` : 'Source not available';
  }
  if (si.data.state === 'error' || si.data.state === 'unrecognized') return `Core could not interpret it (${si.data.state})`;
  return null;
});

// ---- Recent Activity: Core's latest recorded events (Development History), grouped by mission; nothing derived here ----
const EVENT_LABEL = { mission_started: 'Mission started', checkpoint: 'Checkpoint', mission_finished: 'Mission finished' } as const;
const EVENT_ICON = { mission_started: '▶', checkpoint: '◆', mission_finished: '✓' } as const;
const RESULT_ICON = { completed: '✓', failed: '✕', cancelled: '⊘' } as const;
const RECENT_SHOWN = 5;
const allRecent = computed(() => props.history?.data?.recent ?? []);
const recentEvents = computed(() => allRecent.value.slice(0, RECENT_SHOWN));
const groups = computed(() => groupByMission(recentEvents.value, props.history));

// Relative times are counted in the browser from the recorded timestamp; the ISO value stays visible beside them.
const now = ref(Date.now());
let timer: ReturnType<typeof setInterval> | undefined;
onMounted(() => { timer = setInterval(() => { now.value = Date.now(); }, 30_000); });
onBeforeUnmount(() => { if (timer !== undefined) clearInterval(timer); });
/** Last path segment of a recorded worktree path; the full recorded value stays in the tooltip. */
const baseName = (p: string): string => p.replace(/[\\/]+$/, '').split(/[\\/]/).pop() || p;
const rel = (iso: string | null): string | null => relativeTime(iso, now.value);

// ---- Diagnostics: Core's own list, severity untouched ----
const problems = computed(() => (props.diagnostics ?? []).filter((d) => d.severity !== 'info'));
const errorCount = computed(() => problems.value.filter((d) => d.severity === 'error').length);
const warningCount = computed(() => problems.value.filter((d) => d.severity === 'warning').length);

const continuityInput = computed(() => ({
  roadmap: props.roadmap,
  storyIndex: props.storyIndex,
  history: props.history,
  missions: props.missions,
  activeMissionCount: props.overview.activeMissionCount ?? null,
  story: story.value,
}));
const last = computed(() => lastCompleted(continuityInput.value));
const next = computed<NextStep>(() => nextStep(continuityInput.value));
const splitBrain = computed(() => props.provenance?.splitBrain.detected === true);

// ---- Live indicator, active mission, phase strip ----
const activeViews = computed(() => activeMissionViews(props.missions, props.history));
const activeCount = computed<number | null>(() => {
  const n = props.overview.activeMissionCount;
  if (n !== undefined && n !== null) return n;
  return props.missions == null ? null : activeViews.value.length;
});
const primary = computed(() => activeViews.value[0] ?? null);
const others = computed(() => activeViews.value.slice(1));
const hasActive = computed(() => (activeCount.value ?? 0) > 0 || activeViews.value.length > 0);
const strip = computed(() => phaseStrip(props.roadmap));
const activeIds = computed(() => activeViews.value.map((m) => m.id).join(', '));
const latestFinished = computed(() => (last.value.mission.kind === 'found' ? last.value.mission.item.id : null));

const LEVELS: { key: 'mission' | 'story' | 'phase'; label: string; testid: string }[] = [
  { key: 'mission', label: 'Mission', testid: 'last-mission' },
  { key: 'story', label: 'Story', testid: 'last-story' },
  { key: 'phase', label: 'Phase', testid: 'last-phase' },
];
const ladder = computed(() => LEVELS.map((l) => ({ ...l, slot: last.value[l.key] as DoneSlot })));
const KIND_TAG: Record<NextStep['kind'], string> = {
  continue_mission: 'ACTIVE MISSION',
  continue_story: 'ACTIVE STORY',
  resolve_conflict: 'NEEDS ATTENTION',
  continue_phase: 'IN PROGRESS',
  next_phase: 'NEXT PHASE',
  no_next: 'NOTHING PLANNED',
  start: 'GETTING STARTED',
  unknown: 'UNKNOWN',
};
// ---- Project State and Requires Your Attention: the handover report as served; nothing is re-derived ----
const report = computed(() => (props.handover?.status === 'ready' ? props.handover.data : null));
// Branches of the missions in progress: the report's owner record and git state, dated by the mission history.
const branchRows = computed(() => (report.value?.execution.activeContexts ?? []).map((c) => {
  const view = activeViews.value.find((v) => v.id === c.missionId);
  const g = c.git;
  const marks: { tone: 'ok' | 'attention' | 'unknown'; text: string }[] = [];
  if (g === null) marks.push({ tone: 'unknown', text: 'no branch recorded' });
  else if (g.exists === false) marks.push({ tone: 'unknown', text: 'branch not found' });
  else if (g.unmerged === null) marks.push({ tone: 'unknown', text: 'git state unknown' });
  else if (g.unmerged > 0) marks.push({ tone: 'attention', text: `${g.unmerged} commit${g.unmerged === 1 ? '' : 's'} not in ${g.base}` });
  else marks.push({ tone: 'ok', text: `all commits in ${g.base}` });
  if (g?.uncommitted === true) marks.push({ tone: 'attention', text: 'uncommitted changes' });
  return { id: c.missionId, branch: c.branch ?? null, worktree: c.worktree?.split('/').pop() ?? null, marks, story: view?.storyId ?? null, updatedAt: view?.updatedAt ?? null };
}));
const ATTENTION_SHOWN = 4;
const attention = computed(() => (report.value === null ? [] : attentionCards(report.value)));
const attentionShown = computed(() => attention.value.slice(0, ATTENTION_SHOWN));
const gitLabel = computed(() => {
  const g = report.value?.verification.git;
  if (g === undefined) return null;
  if (!g.available) return 'unavailable';
  return `${g.head?.slice(0, 12) ?? '(none)'} · ${g.dirty === null ? 'tree unknown' : g.dirty ? 'tree dirty' : 'tree clean'}`;
});

/** Previous finalized story, from the structured story index (not parsed out of the excerpt). */
const previousStory = computed(() => (last.value.story.kind === 'found' ? last.value.story.item : null));
</script>

<template>
  <section id="overview" class="panel mc" aria-labelledby="overview-h">
    <h2 id="overview-h" class="sr-only">Project Overview</h2>

    <!-- 1. Header: identity on the left, the live state on the right -->
    <div class="ov-block mc-head" data-testid="ov-identity">
      <div class="mc-head-main">
        <h3 class="mc-eyebrow">Project passport</h3>
        <p class="mc-name" data-testid="ov-name"><ValueOrUnknown :value="overview.name" /></p>
        <p v-if="overview.description" class="muted mc-desc">{{ overview.description }}</p>
        <ul class="mc-chips" aria-label="Project state">
          <li data-testid="chip-phase">
            <span class="mc-chip-k">Phase</span>
            <span v-if="phase.state === 'current'" class="mc-mono">{{ phase.id }}</span>
            <span v-else class="muted">{{ phase.label }}</span>
          </li>
          <li data-testid="chip-revision">
            <span class="mc-chip-k">Revision</span>
            <span v-if="overview.stateRevision !== null" class="mc-mono">{{ overview.stateRevision }}</span>
            <span v-else class="muted" data-testid="revision-unavailable">Revision unavailable</span>
          </li>
          <li v-if="report" data-testid="chip-git">
            <span class="mc-chip-k">Git</span>
            <span class="mc-mono"><template v-if="gitLabel?.endsWith('tree dirty')">{{ gitLabel.slice(0, -'tree dirty'.length) }}<span class="mc-dirty">tree dirty</span></template><template v-else>{{ gitLabel }}</template></span>
          </li>
          <li v-if="report && report.project.governance.result !== 'NOT_CHECKED'" data-testid="chip-governance">
            <span class="mc-chip-k">Governance</span>
            <span><span class="mc-mono">{{ report.project.governance.errors }}</span> errors · <span class="mc-mono">{{ report.project.governance.warnings }}</span> warnings</span>
          </li>
          <li v-if="sources" data-testid="chip-sources">
            <span class="mc-chip-k">Sources</span>
            <span><span class="mc-mono">{{ sources.available }} / {{ sources.total }}</span> available</span>
          </li>
        </ul>
      </div>
      <p class="mc-live" :class="{ 'mc-live-on': hasActive }" role="status" data-testid="live-indicator">
        <span class="mc-dot" aria-hidden="true"></span>
        <template v-if="activeCount === null && !hasActive">Active missions unknown</template>
        <template v-else-if="hasActive"><span class="mc-mono">{{ activeCount ?? activeViews.length }}</span> {{ (activeCount ?? activeViews.length) === 1 ? 'mission' : 'missions' }} in progress</template>
        <template v-else>No mission in progress</template>
      </p>
    </div>
    <p v-if="overview.stateRevision === null" class="muted mc-note" data-testid="revision-note">
      Core did not report a state revision. This is not an error by itself; the revision is never derived in the browser.
      <button type="button" class="mc-btn mc-btn-link" data-testid="go-diagnostics-rev" @click="go('diagnostics')">Check Diagnostics</button>
    </p>

    <!-- 2. Indicator tiles -->
    <ul class="mc-tiles" data-testid="ov-pulse" aria-label="Project indicators">
      <li class="mc-tile" data-testid="ov-missions">
        <span class="mc-ticon" aria-hidden="true">▶</span>
        <span class="mc-tile-k">Active missions</span>
        <span class="mc-tile-n mc-mono" data-testid="mission-active"><ValueOrUnknown :value="overview.activeMissionCount ?? (missions == null ? null : activeViews.length)" /></span>
        <span class="mc-tile-s mc-mono muted" data-testid="mission-active-ids">{{ activeIds !== '' ? activeIds : 'none recorded' }}</span>
      </li>
      <li class="mc-tile">
        <span class="mc-ticon" aria-hidden="true">✓</span>
        <span class="mc-tile-k">Finished missions</span>
        <span v-if="overview.finishedMissionCount === undefined" class="mc-tile-n mc-tile-na muted" data-testid="mission-finished">n/a</span>
        <span v-else class="mc-tile-n mc-mono" data-testid="mission-finished"><ValueOrUnknown :value="overview.finishedMissionCount" /></span>
        <span class="mc-tile-s muted" data-testid="mission-latest"><template v-if="overview.finishedMissionCount === undefined">not provided by this data source</template><template v-else-if="latestFinished !== null">latest <span class="mc-mono">{{ latestFinished }}</span></template><template v-else>latest not reported</template></span>
      </li>
      <li class="mc-tile" data-testid="pulse-stories">
        <span class="mc-ticon" aria-hidden="true">◇</span>
        <span class="mc-tile-k">Story index entries</span>
        <template v-if="stories !== null">
          <span class="mc-tile-n mc-mono">{{ stories.stories.length }}</span>
          <span class="mc-tile-s muted">listed in the story index; not overall project completion</span>
        </template>
        <template v-else>
          <span class="mc-tile-n mc-tile-na muted">Unavailable</span>
          <span v-if="storyIndexReason" class="mc-tile-s muted">{{ storyIndexReason }}</span>
        </template>
      </li>
      <li class="mc-tile">
        <span class="mc-ticon" aria-hidden="true">◷</span>
        <span class="mc-tile-k">Revision</span>
        <span v-if="overview.stateRevision !== null" class="mc-tile-n mc-mono">{{ overview.stateRevision }}</span>
        <span v-else class="mc-tile-n mc-tile-na muted">n/a</span>
        <span v-if="sources" class="mc-tile-s muted mc-mono">{{ sources.available }} / {{ sources.total }} sources</span>
        <span v-else class="mc-tile-s muted">sources not reported</span>
      </li>
      <li class="mc-tile">
        <span class="mc-ticon" aria-hidden="true">✚</span>
        <span class="mc-tile-k">Diagnostics</span>
        <span class="mc-tile-d" data-testid="pulse-diagnostics">
          <span v-if="diagnostics === undefined" class="muted">Unavailable</span>
          <span v-else-if="problems.length === 0" class="mc-ok"><span aria-hidden="true">✓ </span>No problems</span>
          <template v-else>
            <span v-if="errorCount > 0" class="mc-ind mc-ind-err" data-testid="pulse-errors">{{ errorCount }} error(s)</span>
            <span v-if="warningCount > 0" class="mc-ind mc-ind-warn" data-testid="pulse-warnings">{{ warningCount }} warning(s)</span>
          </template>
        </span>
        <span v-if="splitBrain" class="mc-tile-s" data-testid="pulse-splitbrain"><span class="mc-ind mc-ind-warn">Split-brain detected</span> <span class="muted">MONOLITH does not choose between the states.</span></span>
        <span class="mc-tile-s muted" data-testid="pulse-freshness">Freshness: not reported by Core</span>
        <button type="button" class="mc-btn mc-btn-sm" data-testid="go-diagnostics" @click="go('diagnostics')">Open Diagnostics <span aria-hidden="true">→</span></button>
      </li>
    </ul>

    <!-- 2. Current objective. Untrusted project text: interpolation only, never HTML. -->
    <div class="ov-block mc-card mc-objective" data-testid="ov-objective">
      <h3 class="mc-h">Current objective</h3>
      <div class="mc-story" data-testid="ov-story">
        <div v-if="title !== null" class="mc-head-story" data-testid="story-title">
          <div class="mc-head-line">
            <h4 class="mc-stitle mc-fv">{{ title.name }}</h4>
            <span v-if="chipStory && story !== null && story.kind === 'active'" class="mc-chip-id" data-story-kind="active" data-testid="story-state" title="Active, as recorded in the working memory"><span class="sr-only">Story, active: </span><span class="mc-mono" data-testid="story-ids">{{ story.ids.join(', ') }}</span></span>
          </div>
          <p v-if="title.note !== null" class="mc-sub" data-testid="story-title-note">{{ title.note }}</p>
        </div>

        <p v-if="!chipStory" class="mc-storyline" :class="{ 'mc-statusbar mc-sk-unknown mc-idle-bar': story !== null && story.kind !== 'active' }">
          <span class="mc-story-k">Story</span>
          <template v-if="story !== null">
            <span :data-story-kind="story.kind" data-testid="story-state" :class="{ 'mc-pill': story.kind !== 'active' }">
              <template v-if="story.kind === 'active'"><span class="mc-mono" data-testid="story-ids">{{ story.ids.join(', ') }}</span> <span class="muted">active, as recorded in the working memory</span></template>
              <template v-else-if="story.kind === 'none'">No active story recorded</template>
              <template v-else-if="story.kind === 'unknown'"><span class="unknown">UNKNOWN — the section could not be classified</span></template>
              <template v-else-if="story.kind === 'no_section'"><span class="unknown">UNKNOWN — no usable “Current Story” section</span></template>
              <template v-else><span class="unknown">NOT AVAILABLE — {{ SOURCE_LABEL[story.status] }}<template v-if="story.code !== null"> [{{ story.code }}]</template></span></template>
            </span>
          </template>
          <span v-else data-story-kind="legacy"><span v-if="overview.currentStory === undefined" class="muted">not provided by this data source</span><span v-else-if="storyText === null" class="unknown">UNKNOWN</span><span v-else class="muted">Source excerpt only; not classified</span></span>
          <span v-if="story !== null && story.kind === 'none' && previousStory !== null" class="mc-stag" data-icon="↩" data-testid="story-previous">
            Previous: <span class="mc-mono">{{ previousStory.id }}</span> {{ [previousStory.status.toLowerCase(), previousStory.at].filter(Boolean).join(' ') }}
          </span>
          <span v-if="story !== null && story.kind === 'none' && previousStory !== null" class="mc-src">story-index.md, reported</span>
        </p>

        <template v-if="fields !== null">
          <div v-if="status !== null" class="mc-statusbar" :class="`mc-sk-${kind}`" data-testid="story-status-bar">
            <span class="mc-pill"><span v-if="live" class="mc-live-dot" aria-hidden="true" data-testid="status-live" /><span v-else class="mc-pill-ico" aria-hidden="true" /><span class="mc-status-t" data-testid="story-status-text">{{ status.badge }}</span></span>
            <template v-if="status.detail !== null">
              <span class="mc-sep" aria-hidden="true" />
              <ul v-if="tags !== null" class="mc-tags" data-testid="story-status-detail">
                <li v-for="t in tags" :key="t.text" class="mc-stag" :data-icon="t.icon">{{ t.text }}</li>
              </ul>
              <span v-else class="mc-sdetail" data-testid="story-status-detail">{{ status.detail }}</span>
            </template>
            <span class="mc-src">as written in the source text</span>
          </div>
          <p v-if="sameObjective" class="mc-match" data-testid="story-objective">Mission objective matches the story title</p>
          <div v-else-if="fields.objective !== null" class="mc-field" data-testid="story-objective"><h4 class="mc-fk">Mission objective</h4><p class="mc-fv">{{ fields.objective }}</p></div>
          <div v-if="milestone !== null" class="mc-field mc-milestone" data-testid="story-milestone">
            <h4 class="mc-fk">Current milestone</h4>
            <p v-if="milestone.name !== null" class="mc-mname"><strong>{{ milestone.name }}</strong><span v-if="milestone.meta.length > 0" class="mc-mono mc-mmeta">{{ milestone.meta.join(' · ') }}</span></p>
            <p v-if="milestone.rest !== ''" class="mc-mrest" :class="{ 'mc-clamp': milestoneLong && !milestoneOpen }">{{ milestone.rest }}</p>
            <button v-if="milestoneLong" type="button" class="mc-mmore" :aria-expanded="milestoneOpen" data-testid="milestone-toggle" @click="milestoneOpen = !milestoneOpen">{{ milestoneOpen ? 'Hide full milestone ▴' : 'Show full milestone ▾' }}</button>
          </div>
          <p class="muted mc-note" data-testid="story-fields-note">Title, objective, status, milestone and branch are read from the Current Story text. Core confirms only the story identity.</p>
          <details v-if="storyText !== null" class="more" data-testid="story-full">
            <summary>Show full source text</summary>
            <pre class="story mc-excerpt-full" data-testid="current-story-full">{{ storyText }}</pre>
          </details>
        </template>
        <details v-else-if="storyPreview !== null" class="more mc-source" data-testid="story-source">
          <summary>Source excerpt (preview) — format not recognised</summary>
          <pre class="story mc-excerpt" data-testid="current-story">{{ storyPreview.short }}</pre>
          <details v-if="storyPreview.truncated" class="more" data-testid="story-full">
            <summary>Show full source text</summary>
            <pre class="story mc-excerpt-full" data-testid="current-story-full">{{ storyText }}</pre>
          </details>
        </details>

        <div v-if="handover !== undefined" class="mc-field mc-branches" data-testid="active-branches">
          <h4 class="mc-fk">Active mission branches</h4>
          <p v-if="report === null" class="muted">{{ handover.status === 'error' ? 'NOT AVAILABLE — the handover report could not be loaded' : 'Loading branches…' }}</p>
          <p v-else-if="branchRows.length === 0" class="muted">No mission is in progress.</p>
          <ul v-else class="mc-blist">
            <li v-for="r in branchRows" :key="r.id" class="mc-brow" data-testid="branch-row">
              <div class="mc-bmain">
                <code class="mc-bname">{{ r.branch ?? 'not recorded' }}</code>
                <span class="muted mc-bmeta">{{ [r.id, r.story, r.worktree === null ? null : `worktree ${r.worktree}`, r.updatedAt === null ? null : `updated ${rel(r.updatedAt) ?? r.updatedAt}`].filter(Boolean).join(' · ') }}</span>
              </div>
              <ul class="mc-bmarks">
                <li v-for="m in r.marks" :key="m.text" class="mc-bmark" :class="`mc-bm-${m.tone}`">{{ m.text }}</li>
              </ul>
            </li>
          </ul>
          <p v-if="report !== null && branchRows.length > 0" class="muted mc-prov">From mission records and git as of the last fetch. A mission in progress does not mean someone is working on it now.</p>
        </div>
        <details v-if="branch !== null" class="more" data-testid="story-branch-source">
          <summary>Development branch, as written in the source</summary>
          <div class="mc-field mc-branch" data-testid="story-branch"><p class="mc-fv"><code><span v-if="branch.lead !== null" class="mc-lead">{{ branch.lead + ' ' }}</span><span :class="{ 'mc-brest': branch.lead !== null }">{{ branch.rest }}</span></code></p></div>
        </details>
      </div>
    </div>

    <!-- 3. Project state: the rings of the handover report, shared with Handover -->
    <div v-if="handover !== undefined" class="ov-block hv hv-embed" data-testid="ov-state">
      <div class="mc-card-head">
        <h3 class="mc-h">Project state</h3>
        <span class="muted mc-count">as reported by documents and records</span>
      </div>
      <ProjectStateCards v-if="report" :report="report" />
      <p v-else-if="handover.status === 'error'" class="empty" role="alert" data-testid="ov-state-error"><span class="unknown">NOT AVAILABLE</span> {{ handover.message }}</p>
      <p v-else class="muted" role="status" data-testid="ov-state-loading">Loading project state…</p>
    </div>

    <!-- 4. Active missions -->
    <div class="mc-grid mc-grid-main">
      <!-- 4. In progress now. Untrusted project text: interpolation only, never HTML. -->
      <div class="ov-block mc-card mc-now" :class="{ 'mc-now-idle': !hasActive }" data-testid="ov-focus">
        <div class="mc-card-head">
          <h3 class="mc-h"><span v-if="hasActive" class="mc-dot mc-dot-s" aria-hidden="true"></span>{{ hasActive ? 'In progress now' : 'Nothing in progress' }}</h3>
          <button type="button" class="mc-btn" data-testid="go-graph" @click="go('graph')">Open Execution Graph <span aria-hidden="true">→</span></button>
        </div>

        <template v-if="hasActive">
          <template v-if="primary !== null">
            <p class="mc-mid" data-testid="mission"><span class="sr-only">Mission </span><span class="mc-mono mc-mid-id">{{ primary.id }}</span><span v-if="primary.system" class="mc-mono muted mc-mid-sys">· {{ primary.system }}</span></p>
            <p class="mc-mtitle" data-testid="active-mission-title"><ValueOrUnknown :value="primary.title" /></p>
            <ul v-if="primary.worktree || primary.branch || primary.via || primary.updatedAt" class="mc-meta" data-testid="active-mission-meta">
              <li v-if="primary.worktree"><span class="mc-chip-k">worktree</span> <span class="mc-mono" :title="primary.worktree">{{ baseName(primary.worktree) }}</span></li>
              <li v-if="primary.branch"><span class="mc-chip-k">branch</span> <span class="mc-mono">{{ primary.branch }}</span></li>
              <li v-if="primary.via"><span class="mc-chip-k">via</span> <span class="mc-mono">{{ primary.via }}</span></li>
              <li v-if="primary.updatedAt"><span class="mc-chip-k">updated</span> <time :datetime="primary.updatedAt" :title="primary.updatedAt">{{ rel(primary.updatedAt) ?? primary.updatedAt }}</time></li>
            </ul>
            <div v-if="primary.checkpoint !== null" class="mc-ckpt" data-testid="latest-checkpoint">
              <p class="mc-ckpt-h"><span aria-hidden="true">◆</span> Latest checkpoint <span class="mc-mono muted">{{ primary.checkpoint.id }}</span>
                <time class="muted mc-ckpt-t" :datetime="primary.checkpoint.at" :title="primary.checkpoint.at">· {{ rel(primary.checkpoint.at) ?? primary.checkpoint.at }}</time></p>
              <blockquote v-if="primary.checkpoint.summary" class="mc-quote" data-testid="latest-checkpoint-text">“{{ preview(primary.checkpoint.summary).short }}”</blockquote>
              <p v-else class="muted mc-note">The checkpoint carries no summary text.</p>
            </div>
            <p v-else class="mc-ckpt mc-ckpt-none muted" data-testid="latest-checkpoint-none">No checkpoint recorded for this mission.</p>
            <ul v-if="others.length > 0" class="mc-others" data-testid="other-missions">
              <li v-for="m in others" :key="m.id" data-testid="mission"><span class="mc-mono">{{ m.id }}</span> <ValueOrUnknown :value="m.title" /></li>
            </ul>
          </template>
          <p v-else class="muted mc-note" data-testid="active-no-detail">Core reports {{ activeCount }} active {{ activeCount === 1 ? 'mission' : 'missions' }} but lists no mission record.</p>
        </template>

        <div v-else class="mc-idle" :data-next-kind="next.kind" data-testid="ov-next">
          <p class="mc-note muted" data-testid="idle-note">No mission is in progress in the operational state.</p>
          <p class="mc-next-head" data-testid="next-headline">{{ next.headline }}</p>
          <p class="mc-next-reason" data-testid="next-reason">{{ next.reason }}</p>
          <p class="muted mc-note" data-testid="next-source"><span class="mc-next-tag" data-testid="next-kind">{{ KIND_TAG[next.kind] }}</span> Source: {{ next.source }}. A suggestion from the recorded data, not a plan.</p>
          <p class="mc-actions">
            <button v-for="a in next.actions" :key="a.target" type="button" class="mc-btn" :data-testid="`next-go-${a.target}`" @click="go(a.target)">{{ a.label }} <span aria-hidden="true">→</span></button>
          </p>
        </div>

      </div>

      <!-- 5. Last completed: Mission → Story → Phase -->
      <div class="ov-block mc-card mc-last" data-testid="ov-last-completed">
        <h3 class="mc-h">Last completed</h3>
        <ul class="mc-ladder">
          <li v-for="r in ladder" :key="r.key" :class="`mc-lv-${r.key}`" :data-testid="r.testid" :data-kind="r.slot.kind">
            <span class="mc-lv">{{ r.label }}</span>
            <div class="mc-lv-body">
              <template v-if="r.slot.kind === 'found'">
                <p class="mc-lv-t"><span class="mc-mono mc-lv-id">{{ r.slot.item.id }}</span><template v-if="r.slot.item.title"> {{ r.slot.item.title }}</template></p>
                <p class="mc-lv-m">
                  <span class="mc-done-status" :title="r.slot.item.statusVerbatim">{{ r.slot.item.status.toLowerCase() }}</span>
                  <span v-if="r.slot.item.finalized" class="mc-final" data-testid="last-finalized" title="The status text says finalized (REPORTED, not confirmed here)">FINALIZED</span>
                  · <time v-if="r.slot.item.at !== null" :datetime="r.slot.item.at" :title="r.slot.item.at">{{ r.key === 'mission' ? (rel(r.slot.item.at) ?? r.slot.item.at) : r.slot.item.at }}</time><span v-else class="muted">date not reported</span>
                  · <span class="muted" data-testid="last-source">{{ r.slot.item.source }}</span>
                </p>
                <p v-if="r.slot.note" class="muted mc-done-note">{{ r.slot.note }}</p>
              </template>
              <p v-else-if="r.slot.kind === 'unknown'" class="mc-lv-t mc-done-unknown">UNKNOWN — {{ r.slot.text }}</p>
              <p v-else class="mc-lv-t muted">{{ r.slot.text }}</p>
            </div>
          </li>
        </ul>
        <p class="mc-foot muted"><span class="mc-info" aria-hidden="true">ⓘ</span> Three independent facts: a completed mission does not finalize a story, and a finalized story does not complete a phase.</p>
      </div>
    </div>

    <!-- 5. Roadmap progress: only phases the roadmap lists; no completion percentage -->
    <div class="ov-block mc-strip" data-testid="ov-phases" aria-label="Phases">
      <h3 class="mc-h mc-strip-h">Roadmap progress</h3>
      <div v-if="strip !== null" class="mc-strip-main">
        <p v-if="phase.state !== 'current'" class="mc-strip-more muted" data-testid="pulse-phase">{{ phase.label }}</p>
        <p v-if="strip.before > 0" class="mc-strip-more muted" data-testid="phases-before">+{{ strip.before }} earlier</p>
        <ol class="mc-phases">
          <li v-for="n in strip.nodes" :key="n.key" class="mc-phase" :class="`mc-phase-${n.tone}`" :aria-current="n.tone === 'current' ? 'step' : undefined" :data-testid="n.tone === 'current' ? 'pulse-phase' : 'phase-node'">
            <span class="mc-ring" aria-hidden="true"><template v-if="n.tone === 'done'">✓</template></span>
            <span class="mc-phase-text">
              <span class="mc-phase-t"><span class="mc-mono">{{ n.id }}</span><template v-if="n.title"> · {{ n.title }}</template></span>
              <span class="mc-phase-s muted">
                <span class="mc-phase-st">{{ n.tone === 'current' ? 'current phase' : n.statusWord }}</span> · {{ n.date ?? 'date not reported' }}
              </span>
            </span>
          </li>
        </ol>
        <p v-if="strip.after > 0" class="mc-strip-more muted" data-testid="phases-after">+{{ strip.after }} later</p>
      </div>
      <p v-else class="mc-strip-main muted" data-testid="pulse-phase">
        {{ roadmap === undefined ? 'Phases unavailable: this data source provides no structured roadmap.' : phase.label }}
      </p>
      <span class="mc-strip-src muted mc-mono">roadmap-index.md (reported)</span>
    </div>

    <!-- 6. Recent activity, grouped by mission -->
    <div v-if="history !== undefined" class="ov-block mc-card mc-activity" data-testid="ov-recent">
      <div class="mc-card-head">
        <h3 class="mc-h">Recent activity</h3>
        <p v-if="history.data !== null && allRecent.length > 0" class="muted mc-count" data-testid="recent-more">latest {{ recentEvents.length }} of {{ allRecent.length }} events</p>
      </div>
      <p v-if="history.data === null" class="empty" data-testid="recent-unavailable">Mission history is not available from Core.</p>
      <p v-else-if="recentEvents.length === 0" class="empty" data-testid="recent-empty">No mission activity recorded.</p>
      <div v-else data-testid="recent-list">
        <section v-for="g in groups" :key="g.missionId" class="mc-group" :aria-label="`Mission ${g.missionId}`" data-testid="recent-group">
          <p class="mc-group-h"><span class="mc-id-chip mc-mono">{{ g.missionId }}</span> <span class="muted">{{ g.description }}</span></p>
          <ul class="mc-tl">
            <li v-for="(e, i) in g.events" :key="`${e.kind}-${e.checkpointId ?? ''}-${i}`" class="mc-ev" :class="`mc-ev-${e.kind}${e.result ? '-' + e.result : ''}`" data-testid="recent-event">
              <span class="mc-ev-icon" aria-hidden="true">{{ e.kind === 'mission_finished' && e.result ? RESULT_ICON[e.result] : EVENT_ICON[e.kind] }}</span>
              <div class="mc-ev-body">
                <p class="mc-ev-k"><span>{{ EVENT_LABEL[e.kind] }}<template v-if="e.result"> · {{ e.result }}</template></span><template v-if="e.checkpointId"> <span class="mc-mono mc-ev-id">{{ e.checkpointId }}</span></template></p>
                <p class="mc-ev-sum">{{ e.summary ? preview(e.summary).short : e.missionTitle }}</p>
              </div>
              <div class="mc-ev-time">
                <time :datetime="e.at" class="mc-rel">{{ rel(e.at) ?? e.at }}</time>
                <span class="mc-iso mc-mono">{{ e.at }}</span>
              </div>
            </li>
          </ul>
        </section>
      </div>
      <div class="mc-card-foot">
        <p class="muted mc-note">The full record is in Development History.</p>
        <button type="button" class="mc-btn" data-testid="go-history" @click="go('history')">Open Development History <span aria-hidden="true">→</span></button>
      </div>
    </div>
    <!-- 7. Requires your attention: a short pointer; acceptance happens in Handover -->
    <div v-if="handover !== undefined" class="ov-block mc-card mc-attention" data-testid="ov-attention">
      <div class="mc-card-head">
        <h3 class="mc-h">Requires your attention</h3>
        <button type="button" class="mc-btn" data-testid="go-handover" @click="go('handover')">Open Handover <span aria-hidden="true">→</span></button>
      </div>
      <template v-if="report">
        <p class="muted mc-note" data-testid="ov-attention-status">Handover status: <code>{{ report.status }}</code></p>
        <p v-if="report.status === 'INCOMPLETE'" class="mc-note" data-testid="ov-attention-incomplete"><span class="unknown">INCOMPLETE</span> Some sources could not be read, so this list may not show everything. Open Handover for the reasons.</p>
        <ul v-if="attention.length > 0" class="mc-attn">
          <li v-for="c in attentionShown" :key="c.id" data-testid="ov-attention-item">
            <StatusPill :tone="c.tone" :label="String(c.count)" />
            <span class="mc-attn-t">{{ c.title }}</span>
            <span class="muted mc-attn-d">{{ c.text }}</span>
          </li>
        </ul>
        <p v-else-if="report.status !== 'INCOMPLETE'" class="muted mc-note" data-testid="ov-attention-none">Handover lists nothing that waits for you. This does not mean the project is correct.</p>
        <p v-if="attention.length > attentionShown.length" class="muted mc-note" data-testid="ov-attention-more">{{ attention.length - attentionShown.length }} more in Handover.</p>
      </template>
      <p v-else-if="handover.status === 'error'" class="muted mc-note"><span class="unknown">UNKNOWN</span> The handover report could not be loaded.</p>
      <p v-else class="muted mc-note" role="status">Loading…</p>
    </div>
  </section>
</template>
