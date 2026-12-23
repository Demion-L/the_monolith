import { mount } from '@vue/test-utils';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import ProjectOverview from '../components/ProjectOverview.vue';
import RoadmapPanel from '../components/RoadmapPanel.vue';
import { demoHandover } from '../fixtures/handover';
import { isSectionId, sectionFromHash } from '../sections';
import { extractStoryFields, splitLead, splitMilestone, splitStatus, splitTitle, statusKind, statusTags } from '../storyFields';
import type { Mission, ProjectOverview as Ov, Section, StructuredRoadmapView, StructuredStoryIndexView } from '../types/dashboard';

const KNOWN = [
  '**Story:** BETA-020',
  '**Title:** MONOLITH v0.2.0-beta.1',
  '**Goal:** Interactive Mission Control & Project Universe',
  '**Status:** IN PROGRESS',
  '**Branch:** `feat/beta-020-development`',
  '**Current milestone:** Phase 3 — Interactive Diagnostics (Phase 2 accepted)',
  '',
  'Previous recorded story: **CONTEXT-001A**',
].join('\n');

describe('extractStoryFields (narrow adapter, known active.md labels only)', () => {
  it('reads the known labels and nothing else', () => {
    expect(extractStoryFields(KNOWN)).toEqual({
      title: 'MONOLITH v0.2.0-beta.1',
      objective: 'Interactive Mission Control & Project Universe',
      status: 'IN PROGRESS',
      milestone: 'Phase 3 — Interactive Diagnostics (Phase 2 accepted)',
      branch: 'feat/beta-020-development',
    });
  });
  it.each([
    ['null', null],
    ['empty', ''],
    ['free prose', 'We are working on something.\nNo labels here.'],
    ['unknown label only', '**Owner:** someone'],
    ['label without value', '**Title:**'],
    ['label not at line start', 'see **Title:** X'],
  ])('unknown format (%s) → null, never a guess', (_n, text) => {
    expect(extractStoryFields(text as string | null)).toBeNull();
  });
  it('first occurrence wins; partial data leaves the rest null', () => {
    const f = extractStoryFields('**Title:** A\n**Title:** B\n**Goal:** G');
    expect(f).toMatchObject({ title: 'A', objective: 'G', status: null, milestone: null, branch: null });
  });
  it('does not interpret status as a lifecycle state', () => {
    expect(extractStoryFields('**Status:** COMPLETED')!.status).toBe('COMPLETED');
  });
  it('bounds very long values', () => {
    expect(extractStoryFields(`**Goal:** ${'x'.repeat(1000)}`)!.objective!.length).toBeLessThanOrEqual(301);
  });
});

const ov = (excerpt: string | null, o: Partial<Ov> = {}): Ov => ({
  name: 'P', stateRevision: null,
  story: { kind: 'active', ids: ['BETA-020'], excerpt }, ...o,
});
const mnt = (props: Record<string, unknown>) => mount(ProjectOverview, { props: props as never });

describe('Current Mission card', () => {
  it('known format: id, title, status, objective, milestone, branch are separate elements; source stays reachable', () => {
    const w = mnt({ overview: ov(KNOWN) });
    expect(w.get('[data-testid="story-ids"]').text()).toBe('BETA-020');
    expect(w.get('[data-testid="story-title"] .mc-fv').text()).toBe('MONOLITH v0.2.0-beta.1');
    expect(w.get('[data-testid="story-status-text"]').text()).toBe('IN PROGRESS');
    expect(w.get('[data-testid="story-objective"]').text()).toContain('Interactive Mission Control');
    expect(w.get('[data-testid="story-milestone"]').text()).toContain('Phase 3');
    expect(w.get('[data-testid="story-branch"] code').text()).toBe('feat/beta-020-development');
    expect(w.get('[data-testid="story-fields-note"]').text()).toContain('Core confirms only the story identity');
    expect(w.get('[data-testid="current-story-full"]').element.textContent).toBe(KNOWN);
    expect(w.find('[data-testid="current-story"]').exists()).toBe(false);
  });
  it('the extracted status never changes the Core-derived state', () => {
    const w = mnt({ overview: ov('**Status:** COMPLETED\n**Title:** T') });
    expect(w.get('[data-testid="story-state"]').text()).toContain('active');
    const none = mnt({ overview: ov('**Status:** IN PROGRESS', { story: { kind: 'none', excerpt: '**Status:** IN PROGRESS' } }) });
    // "No active story recorded" is a normal state, stated on the muted story line
    expect(none.get('[data-testid="story-state"]').text()).toBe('No active story recorded');
  });
  it('unknown format: plain source preview fallback, no structured fields', () => {
    const w = mnt({ overview: ov('Just some prose about the story.') });
    expect(w.find('[data-testid="story-title"]').exists()).toBe(false);
    expect(w.get('[data-testid="current-story"]').text()).toContain('Just some prose');
    expect(w.text()).toContain('format not recognised');
  });
  it('no story at all: honest state, no card fields', () => {
    const w = mnt({ overview: ov(null, { story: { kind: 'none', excerpt: null } }) });
    expect(w.get('[data-testid="story-state"]').text()).toBe('No active story recorded');
    expect(w.find('[data-testid="story-objective"]').exists()).toBe(false);
  });
  it('untrusted text is escaped', () => {
    const w = mnt({ overview: ov('**Title:** <img src=x onerror=alert(1)>') });
    expect(w.find('img').exists()).toBe(false);
    expect(w.get('[data-testid="story-title"] .mc-fv').text()).toContain('<img');
    expect(readFileSync(join(__dirname, '../components/ProjectOverview.vue'), 'utf8')).not.toMatch(/v-html|innerHTML/);
  });
  it('operational missions appear in the overview only when active ones exist', () => {
    const ms: Mission[] = [
      { id: 'MIS-1', title: 'Active one', status: 'in_progress', summary: null, startedAt: null, updatedAt: null },
      { id: 'MIS-2', title: 'Done one', status: 'completed', summary: null, startedAt: null, updatedAt: null },
    ];
    const w = mnt({ overview: ov(KNOWN), missions: ms });
    expect(w.findAll('[data-testid="mission"]')).toHaveLength(1);
    expect(w.text()).toContain('Active one');
    expect(w.text()).not.toContain('Done one');
    expect(mnt({ overview: ov(KNOWN), missions: [] }).find('[data-testid="ov-mission-list"]').exists()).toBe(false);
    expect(mnt({ overview: ov(KNOWN), missions: null }).find('[data-testid="ov-mission-list"]').exists()).toBe(false);
  });
});

describe('navigation without the duplicate Current Mission entry', () => {
  it('#mission is no longer a section and falls back to the overview', () => {
    expect(isSectionId('mission')).toBe(false);
    expect(sectionFromHash('#mission')).toBe('overview');
  });
});

const status = (v: string | null) => ({ value: v, recognized: v !== null, provenance: 'REPORTED' as const });
const rm = (): StructuredRoadmapView => ({
  state: 'ok', diagnostics: [], activePhase: { kind: 'phase', id: '1' },
  phases: [
    { id: '1', title: 'Core', status: status('IN PROGRESS'), goal: 'Build the core', details: '| Story | Title |\n| 1.1 | X |' },
    { id: '2+', title: null, status: status('NOT DEFINED'), goal: null, details: null },
  ],
});
const idx = (): Section<StructuredStoryIndexView> => ({
  sources: [],
  data: {
    state: 'ok', diagnostics: [],
    stories: [
      { id: 'STORY 1.1', idStatus: 'unique', title: 'Foundation', status: status('COMPLETED'), date: '2026-06-26', phase: { kind: 'matched', phaseId: '1', token: '1' } },
      { id: 'LOST-1', idStatus: 'unique', title: 'Elsewhere', status: status('COMPLETED'), date: null, phase: { kind: 'unmatched', token: '9' } },
    ],
  },
});

describe('Roadmap phase explorer', () => {
  it('shows objective, Core-matched stories with reported status, and notes behind a fold', () => {
    const w = mount(RoadmapPanel, { props: { text: '# raw', structured: rm(), storyIndex: idx() } as never });
    const first = w.findAll('[data-testid="roadmap-phase"]').find((p) => p.attributes('data-phase-id') === '1')!;
    expect(first.get('[data-testid="phase-goal"]').text()).toContain('Build the core');
    const rows = first.findAll('[data-testid="phase-story"]');
    expect(rows).toHaveLength(1);
    expect(rows[0].text()).toContain('STORY 1.1');
    expect(rows[0].text()).toContain('COMPLETED');
    expect(first.text()).toContain('not verified');
    expect(first.text()).not.toContain('LOST-1');
    expect(first.get('[data-testid="phase-details"]').element.tagName).toBe('DETAILS');
    expect(first.get('[data-testid="phase-details"] pre').text()).toContain('| 1.1 | X |');
    expect(w.get('[data-testid="roadmap-raw"] pre').text()).toBe('# raw');
  });
  it('phase without stories and missing story index are stated honestly', () => {
    const w = mount(RoadmapPanel, { props: { text: '#', structured: rm(), storyIndex: idx() } as never });
    const second = w.findAll('[data-testid="roadmap-phase"]').find((p) => p.attributes('data-phase-id') === '2+')!;
    expect(second.find('[data-testid="phase-stories-none"]').exists()).toBe(true);
    expect(second.find('[data-testid="phase-goal"]').exists()).toBe(false);
    const w2 = mount(RoadmapPanel, { props: { text: '#', structured: rm() } as never });
    expect(w2.findAll('[data-testid="phase-stories-unavailable"]').length).toBe(2);
    const bad = idx(); bad.data!.state = 'error';
    expect(mount(RoadmapPanel, { props: { text: '#', structured: rm(), storyIndex: bad } as never }).findAll('[data-testid="phase-story"]')).toHaveLength(0);
  });
  it('does not claim completion from roadmap text', () => {
    const r = rm(); r.phases[0].details = 'COMPLETED everything';
    const w = mount(RoadmapPanel, { props: { text: 'COMPLETED', structured: r } as never });
    expect(w.findAll('[data-testid="phase-status"]').map((x) => x.text())).toEqual(['NOT DEFINED', 'IN PROGRESS']);
    expect(w.findAll('[data-testid="phase-story"]')).toHaveLength(0);
  });
});

import { statusBadgeTone } from '../knowledge';
describe('status badge tone', () => {
  it.each([
    ['IN PROGRESS', true, 'progress'], ['IN PROGRESS (phase 3)', true, 'progress'], ['NOT DEFINED', true, 'warn'],
    ['COMPLETED', true, 'done'], ['COMPLETE', true, 'done'], ['PLANNED', true, 'planned'],
    ['IN PROGRESS', false, 'neutral'], ['WEIRD', true, 'neutral'], [null, false, 'neutral'],
  ])('%s (recognized=%s) → %s', (v, r, t) => {
    expect(statusBadgeTone(v as string | null, r as boolean)).toBe(t);
  });
  it('is rendered on the roadmap badges', () => {
    const w = mount(RoadmapPanel, { props: { text: '#', structured: rm(), storyIndex: idx() } as never });
    const cls = w.findAll('[data-testid="phase-status"]').map((x) => x.classes());
    expect(cls[0]).toContain('tone-warn');
    expect(cls[1]).toContain('tone-progress');
  });
});

describe('objective card splits cut only at written delimiters', () => {
  it('title: the registration note moves under the heading', () => {
    expect(splitTitle('Core (registered 2026-11-16 as "X")')).toEqual({ name: 'Core', note: 'Registered 2026-11-16 as "X"' });
    expect(splitTitle('Core (beta)')).toEqual({ name: 'Core (beta)', note: null });
  });
  it('status: badge and detail', () => {
    expect(splitStatus('IN PROGRESS — open umbrella Story; not finalized')).toEqual({ badge: 'IN PROGRESS', detail: 'open umbrella Story; not finalized' });
    expect(splitStatus('IN PROGRESS')).toEqual({ badge: 'IN PROGRESS', detail: null });
  });
  it('milestone: name, facts and the rest, with nothing lost', () => {
    expect(splitMilestone('Beta VII, the Hyper Release (0.2.0-beta.7; not prepared yet; beta.6 stays). Dashboard merged.')).toEqual({
      name: 'Beta VII, the Hyper Release', meta: ['0.2.0-beta.7', 'not prepared yet'], rest: 'beta.6 stays. Dashboard merged.',
    });
    const prose = 'We are still polishing the interface. More later (soon)';
    expect(splitMilestone(prose)).toEqual({ name: null, meta: [], rest: prose });
  });
  it('branch: the first sentence leads only when one is written', () => {
    expect(splitLead('no single branch. Registered on x.')).toEqual({ lead: 'no single branch.', rest: 'Registered on x.' });
    expect(splitLead('feat/beta-020-development')).toEqual({ lead: null, rest: 'feat/beta-020-development' });
  });
  it('an objective equal to the title is not repeated, and a long milestone can be opened', async () => {
    const w = mnt({ overview: ov(`**Title:** Core (registered 2026-11-16 as "X")\n**Goal:** Core\n**Current milestone:** Beta (1.0; ready). ${'word '.repeat(60)}`) });
    expect(w.get('[data-testid="story-objective"]').text()).toBe('Mission objective matches the story title');
    expect(w.get('[data-testid="story-title"] .mc-fv').text()).toBe('Core');
    const toggle = w.get('[data-testid="milestone-toggle"]');
    await toggle.trigger('click');
    expect(toggle.attributes('aria-expanded')).toBe('true');
  });
});

describe('status bar', () => {
  it.each([
    ['IN PROGRESS', 'progress'], ['COMPLETED', 'done'], ['FINALIZED', 'done'], ['PLANNED', 'planned'],
    ['BLOCKED', 'attention'], ['FAILED', 'failed'], ['SUPERSEDED', 'dropped'], ['NOT FINALIZED', 'unknown'], ['whatever', 'unknown'],
  ])('%s is coloured as %s', (word, kind) => {
    expect(statusKind(word)).toBe(kind);
    expect(mnt({ overview: ov(`**Status:** ${word}`) }).get('[data-testid="story-status-bar"]').classes()).toContain(`mc-sk-${kind}`);
  });
  it('short written lists become tags; prose stays one line', () => {
    expect(statusTags('open umbrella Story; not finalized, not in story-index.md')!.map((t) => t.icon)).toEqual(['◇', '○', '⊘']);
    expect(statusTags('waiting for the owner to decide whether this story should be closed, split or retitled')).toBeNull();
    expect(statusTags('see notes (a, b)')).toBeNull();
  });
  it('the live dot needs both the words and the Core state', () => {
    expect(mnt({ overview: ov('**Status:** IN PROGRESS') }).find('[data-testid="status-live"]').exists()).toBe(true);
    const idle = mnt({ overview: ov('**Status:** IN PROGRESS', { story: { kind: 'none', excerpt: '**Status:** IN PROGRESS' } }) });
    expect(idle.find('[data-testid="status-live"]').exists()).toBe(false);
  });
});

describe('active mission branches', () => {
  const ctx = (missionId: string, branch: string | null, git: object | null) => ({ missionId, relation: 'other-worktree', agent: 'claude-code', worktree: '/w/x', branch, git, liveness: 'unknown' });
  const handover = (contexts: unknown[]) => ({ status: 'ready', data: { ...demoHandover, execution: { ...demoHandover.execution, activeContexts: contexts } } });
  it('lists each branch with its git state, and keeps the written line as source', () => {
    const w = mnt({ overview: ov(KNOWN), handover: handover([
      ctx('MIS-1', 'feat/a', { base: 'origin/main', exists: true, unmerged: 1, uncommitted: true }),
      ctx('MIS-2', 'feat/b', { base: 'origin/main', exists: true, unmerged: 0, uncommitted: null }),
      ctx('MIS-3', null, null),
    ]) });
    const rows = w.findAll('[data-testid="branch-row"]').map((r) => r.text());
    expect(rows[0]).toContain('1 commit not in origin/main');
    expect(rows[0]).toContain('uncommitted changes');
    expect(rows[1]).toContain('all commits in origin/main');
    expect(rows[2]).toContain('no branch recorded');
    expect(w.get('[data-testid="story-branch-source"]').text()).toContain('feat/beta-020-development');
  });
});
