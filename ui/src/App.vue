<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { fetchHandover } from './live/handover';
import type { HandoverLoadState } from './live/handover';
import CheckpointsPanel from './components/CheckpointsPanel.vue';
import HistoryPanel from './components/HistoryPanel.vue';
import HandoverPanel from './components/HandoverPanel.vue';
import { demoHandover } from './fixtures/handover';
import DecisionsPanel from './components/DecisionsPanel.vue';
import ExecutionGraphPanel from './components/ExecutionGraphPanel.vue';
import DiagnosticsPanel from './components/DiagnosticsPanel.vue';
import KnowledgeLabPanel from './components/KnowledgeLabPanel.vue';
import ProjectOverview from './components/ProjectOverview.vue';
import RoadmapPanel from './components/RoadmapPanel.vue';
import SideNav from './components/SideNav.vue';
import { scenarioIds, scenarios } from './fixtures/dashboard';
import { toDashboardData } from './live/adapter';
import { DEFAULT_SECTION, isKnownHash, sectionFromHash } from './sections';
import type { SectionId } from './sections';
import { DashboardLoadError, fetchDashboard } from './live/client';
import type { DashboardLoadState } from './live/client';
import { createRunners } from './live/diagnostics';
import type { ScenarioId } from './types/dashboard';

const params = new URLSearchParams(window.location.search);

// LIVE is the default. DEMO is only ever entered explicitly (`?mode=demo`) and
// is never a fallback: a failed LIVE load stays an error, see `load()`.
const demo = params.get('mode') === 'demo';

function initialScenario(): ScenarioId {
  return scenarioIds.find((id) => id === params.get('scenario')) ?? 'normal';
}
const scenario = ref<ScenarioId>(initialScenario());

// Owned here, not by the Diagnostics section: switching sections must not forget a run of this session.
const runners = createRunners();

const live = ref<DashboardLoadState>({ status: 'loading' });
let request = 0;

async function load(): Promise<void> {
  const mine = ++request;
  // Drop the previous snapshot first: after a failure no old data may remain on screen.
  live.value = { status: 'loading' };
  try {
    const data = await fetchDashboard();
    if (mine === request) live.value = { status: 'ready', data };
  } catch (e) {
    if (mine !== request) return;
    const message = e instanceof DashboardLoadError ? e.message : 'The dashboard could not be loaded.';
    live.value = { status: 'error', message };
  }
}

// The active section lives in the URL hash and is only a view choice: the data
// above is loaded once and never refetched when sections change.
const section = ref<SectionId>(sectionFromHash(window.location.hash));

// An unknown hash is replaced, not pushed: Back must not return to it.
function normalizeHash(): void {
  const hash = window.location.hash;
  if (hash !== '' && !isKnownHash(hash.slice(1))) {
    window.history.replaceState(window.history.state, '', `#${DEFAULT_SECTION}`);
  }
}

function syncFromHash(): void {
  normalizeHash();
  section.value = sectionFromHash(window.location.hash);
}

function selectSection(id: SectionId): void {
  if (id === section.value && window.location.hash === `#${id}`) return;
  // pushState adds a history entry without the browser scrolling to an anchor.
  window.history.pushState(window.history.state, '', `#${id}`);
  section.value = id;
}

// Scroll back to the top once the old section is gone, so the new one starts in view.
function onSectionLeft(): void {
  if (window.scrollY > 0) window.scrollTo({ top: 0 });
}

onMounted(() => {
  normalizeHash();
  window.addEventListener('hashchange', syncFromHash);
  window.addEventListener('popstate', syncFromHash);
  if (!demo) void load();
});

onBeforeUnmount(() => {
  window.removeEventListener('hashchange', syncFromHash);
  window.removeEventListener('popstate', syncFromHash);
});

// Project Overview also shows the handover report. It is fetched when the overview is on screen with live data, and
// dropped on Refresh together with the dashboard snapshot.
const handover = ref<HandoverLoadState>({ status: 'idle' });
let handoverRequest = 0;
async function loadHandover(): Promise<void> {
  const mine = ++handoverRequest;
  // A report already on screen stays there while a newer one is fetched.
  if (handover.value.status !== 'ready') handover.value = { status: 'loading' };
  try {
    const report = await fetchHandover();
    if (mine === handoverRequest) handover.value = { status: 'ready', data: report };
  } catch (e) {
    if (mine === handoverRequest) handover.value = { status: 'error', message: e instanceof Error ? e.message : 'The handover report could not be loaded.' };
  }
}
watch([section, () => live.value.status], ([id, status], [previous]) => {
  if (demo) return;
  if (status !== 'ready') {
    handoverRequest++;
    handover.value = { status: 'idle' };
  } else if (id === 'overview' && (previous !== 'overview' || handover.value.status === 'idle')) void loadHandover();
});
const overviewHandover = computed<HandoverLoadState | undefined>(() => {
  if (!demo) return handover.value;
  return scenario.value === 'normal' ? { status: 'ready', data: demoHandover } : undefined;
});

const data = computed(() => {
  if (demo) return scenarios[scenario.value];
  return live.value.status === 'ready' ? toDashboardData(live.value.data) : null;
});
const loading = computed(() => !demo && live.value.status === 'loading');
</script>

<template>
  <div class="shell">
    <SideNav :sections="data !== null" :active="section" :history-count="data?.history?.data?.recent.length ?? null" @select="selectSection" />
    <div class="shell-main">
      <header class="topbar">
        <div class="project">{{ data?.overview.name ?? 'UNKNOWN' }}</div>
        <div class="topbar-right">
          <label v-if="demo" class="scenario">
            Scenario
            <select v-model="scenario" data-testid="scenario-select">
              <option v-for="id in scenarioIds" :key="id" :value="id">{{ id }}</option>
            </select>
          </label>
          <button v-else type="button" data-testid="refresh" :disabled="loading" @click="load">Refresh</button>
          <span v-if="demo" class="demo-badge" data-testid="demo-badge">DEMO DATA</span>
        </div>
      </header>
      <main v-if="data" class="content">
        <Transition name="section-fade" mode="out-in" @after-leave="onSectionLeft">
          <ProjectOverview
            v-if="section === 'overview'"
            key="overview"
            :overview="data.overview"
            :roadmap="data.roadmap"
            :story-index="data.storyIndex"
            :diagnostics="data.diagnostics"
            :sources="data.sources"
            :provenance="data.provenance"
            :checkpoints="data.checkpoints"
            :history="data.history"
            :missions="data.missions"
            :handover="overviewHandover"
            @navigate="selectSection"
          />
          <template v-else-if="section === 'history'">
            <HistoryPanel v-if="data.history !== undefined" key="history" :history="data.history" />
            <CheckpointsPanel v-else key="history-legacy" :checkpoints="data.checkpoints" />
          </template>
          <RoadmapPanel v-else-if="section === 'roadmap'" key="roadmap" :text="data.roadmapText" :structured="data.roadmap" :story-index="data.storyIndex" />
          <ExecutionGraphPanel v-else-if="section === 'graph'" key="graph" :roadmap-text="data.roadmapText" :roadmap="data.roadmap" :story-index="data.storyIndex" :story="data.overview.story" />
          <HandoverPanel v-else-if="section === 'handover'" key="handover" :demo-report="demo ? (scenario === 'normal' ? demoHandover : null) : undefined" @navigate="selectSection" />
          <KnowledgeLabPanel v-else-if="section === 'knowledge'" key="knowledge" :ideas="data.ideas" :hypotheses="data.hypotheses" :hypotheses-info="data.hypothesesInfo" :demo="data.isDemo" />
          <DecisionsPanel v-else-if="section === 'decisions'" key="decisions" :items="data.decisions" :info="data.decisionsInfo" :demo="data.isDemo" />
          <DiagnosticsPanel v-else key="diagnostics" :data="data" :runners="demo ? undefined : runners" />
        </Transition>
      </main>
      <main v-else class="content">
        <section v-if="live.status === 'error'" class="panel" role="alert" data-testid="load-error">
          <h2>Live data could not be loaded</h2>
          <p>{{ live.message }}</p>
          <p class="muted">No data is shown. Demo data is never substituted for live data.</p>
          <button type="button" data-testid="retry" @click="load">Retry</button>
        </section>
        <section v-else class="panel" role="status" data-testid="loading">
          <p class="muted">Loading live data…</p>
        </section>
      </main>
    </div>
  </div>
</template>
