<script setup lang="ts">
import { computed } from 'vue';
import type { HandoverReport } from '../../../src/handover/types';
import {
  adrSegments, evidenceAccent, evidenceInsight, evidenceSegments, evidenceTotal, executionPillLabel, missionAccent, missionInsight, missionSegments, storySegments,
} from '../handoverView';
import HandoverRing from './HandoverRing.vue';

/**
 * Project state rings (approved Handover design), shown on Project Overview. Counts only, exactly as the
 * handover report states them; no score and no completion percentage is derived.
 */
const props = defineProps<{ report: HandoverReport }>();
const r = computed(() => props.report);

const evidenceSegs = computed(() => evidenceSegments(r.value.verification.counts));
const missionSegs = computed(() => missionSegments(r.value.missions));
const storySegs = computed(() => storySegments(r.value.progress));
const adrSegs = computed(() => adrSegments(r.value.architecture));
const evInsight = computed(() => evidenceInsight(r.value.verification.counts));
const msInsight = computed(() => missionInsight(r.value.missions));
const evAccent = computed(() => evidenceAccent(r.value.verification.counts));
const msAccent = computed(() => missionAccent(r.value.missions));
const evTotal = computed(() => evidenceTotal(r.value.verification.counts));
</script>

<template>
  <div class="hv-state">
    <article class="hv-glass hv-sc" :class="`hv-k-${evAccent}`" data-testid="handover-state-evidence">
      <header><h4>Verification evidence</h4></header>
      <p class="hv-insight" data-testid="handover-insight-evidence"><strong v-if="evInsight.hl !== null" :class="`hv-hl hv-hl-${evInsight.tone}`">{{ evInsight.hl }}</strong>{{ evInsight.text }}</p>
      <HandoverRing title="Verification evidence" :segments="evidenceSegs" center-sub="RECORDS" :center-main="String(evTotal)" />
      <p class="hv-note hv-notei"><span aria-hidden="true">ⓘ </span>VERIFIED: MONOLITH ran it, it passed, and HEAD is unchanged on a clean tree. REPORTED is a statement, not verification.</p>
    </article>
    <article class="hv-glass hv-sc" :class="`hv-k-${msAccent}`" data-testid="handover-state-missions">
      <header><h4>Missions</h4></header>
      <p class="hv-insight" data-testid="handover-insight-missions"><strong v-if="msInsight.hl !== null" :class="`hv-hl hv-hl-${msInsight.tone}`">{{ msInsight.hl }}</strong>{{ msInsight.text }}</p>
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
</template>
