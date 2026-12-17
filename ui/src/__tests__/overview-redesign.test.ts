import { mount } from '@vue/test-utils';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import ProjectOverview from '../components/ProjectOverview.vue';
import { activeMissionViews, groupByMission, latestCheckpoint, phaseStrip, relativeTime } from '../overviewModel';
import type { DevelopmentHistory, HistoryEventView, HistoryMissionView, Mission, StructuredRoadmapView } from '../types/dashboard';

const NOW = Date.parse('2026-12-17T20:00:00Z');

describe('relativeTime (computed in the browser from the recorded timestamp)', () => {
  it.each([
    ['2026-12-17T19:59:40Z', 'just now'],
    ['2026-12-17T19:30:00Z', '30 min ago'],
    ['2026-12-17T17:45:00Z', '2 h ago'],
    ['2026-12-15T08:00:00Z', '2 days ago'],
    ['2026-10-01T00:00:00Z', '2 mo ago'],
    ['2026-12-17T20:30:00Z', 'in the future'],
  ])('%s → %s', (iso, text) => expect(relativeTime(iso, NOW)).toBe(text));
  it('yesterday means the previous local calendar day', () => {
    const t = new Date(2026, 11, 16, 23, 30).getTime(); // 23:30 the day before…
    const now = new Date(2026, 11, 17, 8, 0).getTime(); // …seen at 08:30 the next morning (> 1 h, < 24 h)
    expect(relativeTime(new Date(t).toISOString(), now)).toBe('8 h ago');
    expect(relativeTime(new Date(2026, 11, 16, 6, 0).toISOString(), new Date(2026, 11, 17, 20, 0).getTime())).toBe('yesterday');
  });
  it('an invalid or missing timestamp yields null, never a made-up phrase', () => {
    expect(relativeTime(null, NOW)).toBeNull();
    expect(relativeTime('not a date', NOW)).toBeNull();
  });
});

const hm = (id: string, status: HistoryMissionView['status'], over: Partial<HistoryMissionView> = {}): HistoryMissionView => ({
  id, title: `Title ${id}`, system: 'implementation', status, startedAt: '2026-12-15T08:00:00Z', updatedAt: '2026-12-15T09:00:00Z',
  summary: null, storyId: null, checkpointCount: 0, checkpoints: [], checkpointsTruncated: false, ...over,
});
const ev = (kind: HistoryEventView['kind'], missionId: string, at: string, over: Partial<HistoryEventView> = {}): HistoryEventView =>
  ({ kind, at, missionId, missionTitle: `Title ${missionId}`, checkpointId: null, summary: null, result: null, ...over });
const history = (missions: HistoryMissionView[], recent: HistoryEventView[]) => ({
  sources: [],
  data: { missions, totalMissions: missions.length, truncated: false, counts: { in_progress: 1, completed: 1, failed: 0, cancelled: 0 }, totalCheckpoints: 0, orphanCheckpoints: 0, recent } as DevelopmentHistory,
});
const live = (id: string, title: string | null = `Title ${id}`): Mission => ({ id, title, status: 'in_progress', summary: null, startedAt: null, updatedAt: '2026-12-15T09:00:00Z' });

describe('active mission view', () => {
  it('takes owner chips and the checkpoint only from recorded fields; the title stays the full recorded one', () => {
    const owner = { agent: 'cli', worktree: 'theatre-of-war', sessionId: null, branch: 'feat/theatre-of-war', source: 'x', enrolledAt: '2026-12-15T08:00:00Z' };
    const h = history([hm('MIS-1', 'in_progress', { owner })], [ev('checkpoint', 'MIS-1', '2026-12-15T09:00:00Z', { checkpointId: 'MIS-1-CKPT-0002', summary: 'Stage I integrated' })]);
    const [v] = activeMissionViews([live('MIS-1', 'Managed implementation (cli, worktree theatre-of-war, branch feat/theatre-of-war)')], h);
    expect(v).toMatchObject({ id: 'MIS-1', via: 'cli', worktree: 'theatre-of-war', branch: 'feat/theatre-of-war', system: 'implementation' });
    expect(v!.title).toContain('Managed implementation');
    expect(v!.checkpoint).toEqual({ id: 'MIS-1-CKPT-0002', at: '2026-12-15T09:00:00Z', summary: 'Stage I integrated', source: 'recent' });
  });
  it('without history the mission still shows, with no owner chips and no checkpoint', () => {
    const [v] = activeMissionViews([live('MIS-2')], undefined);
    expect(v).toMatchObject({ id: 'MIS-2', via: null, worktree: null, branch: null, checkpoint: null });
  });
  it('a truncated checkpoint list is not trusted for "latest" (it does not say which end was kept)', () => {
    const c = { id: 'C-1', createdAt: '2026-01-01T00:00:00Z', summary: 's', remainingSteps: [], context: null };
    expect(latestCheckpoint('M', hm('M', 'in_progress', { checkpoints: [c], checkpointsTruncated: true }), [])).toBeNull();
    expect(latestCheckpoint('M', hm('M', 'in_progress', { checkpoints: [c], checkpointsTruncated: false }), [])).toMatchObject({ id: 'C-1', source: 'mission' });
  });
});

describe('phase strip', () => {
  const ph = (id: string | null, status: string | null, title = `T${id}`) => ({ id, title, status: { value: status, recognized: true, provenance: 'REPORTED' as const }, goal: null, details: null });
  const road = (phases: ReturnType<typeof ph>[], active: StructuredRoadmapView['activePhase']): StructuredRoadmapView => ({ state: 'ok', activePhase: active, diagnostics: [], phases: phases as never });
  it('lists only recorded phases, around the current one, and says the date is not reported', () => {
    const s = phaseStrip(road([ph('1', 'COMPLETED'), ph('2', 'COMPLETED'), ph('3', 'IN PROGRESS'), ph('4', 'PLANNED'), ph('5', 'PLANNED'), ph('6', 'PLANNED')], { kind: 'phase', id: '3' }))!;
    expect(s.nodes.map((n) => [n.id, n.tone])).toEqual([['2', 'done'], ['3', 'current'], ['4', 'next'], ['5', 'next']]);
    expect(s).toMatchObject({ before: 1, after: 1, total: 6 });
    expect(s.nodes.every((n) => n.date === null)).toBe(true);
  });
  it('no confirmed active phase: nothing is marked current', () => {
    const s = phaseStrip(road([ph('1', 'COMPLETED'), ph('2', 'PLANNED')], { kind: 'unmatched' }))!;
    expect(s.nodes.some((n) => n.tone === 'current')).toBe(false);
  });
  it('no roadmap, unreadable roadmap or no phases: null (the page then says so)', () => {
    expect(phaseStrip(undefined)).toBeNull();
    expect(phaseStrip(road([], { kind: 'none' }))).toBeNull();
    expect(phaseStrip({ ...road([ph('1', 'COMPLETED')], { kind: 'none' }), state: 'error' })).toBeNull();
  });
});

describe('recent activity grouping', () => {
  it('groups by mission in order of first appearance, keeping each group newest first', () => {
    const events = [ev('mission_finished', 'B', '4'), ev('checkpoint', 'A', '3'), ev('mission_started', 'B', '2'), ev('mission_started', 'A', '1')];
    const g = groupByMission(events, history([hm('A', 'completed'), hm('B', 'completed')], events));
    expect(g.map((x) => [x.missionId, x.events.map((e) => e.at)])).toEqual([['B', ['4', '2']], ['A', ['3', '1']]]);
    expect(g[0]!.description).toBe('Title B');
  });
});

const baseProps = (o: Record<string, unknown> = {}) => ({
  overview: { name: 'P', stateRevision: 7, activeMissionCount: 1, finishedMissionCount: 4, story: { kind: 'none', excerpt: 'No active story recorded.\n\nPrevious recorded story: X' } },
  ...o,
});

describe('Project Overview — redesigned page', () => {
  const owner = { agent: 'cli', worktree: 'wt', sessionId: null, branch: 'feat/x', source: 's', enrolledAt: '2026-12-15T08:00:00Z' };
  const recent = [
    ev('checkpoint', 'MIS-1', '2026-12-15T09:00:00Z', { checkpointId: 'MIS-1-CKPT-0001', summary: 'Stage I emblems integrated; awaiting owner visual acceptance' }),
    ev('mission_started', 'MIS-1', '2026-12-15T08:00:00Z'),
  ];
  const withMission = () => mount(ProjectOverview, { props: baseProps({ missions: [live('MIS-1')], history: history([hm('MIS-1', 'in_progress', { owner })], recent) }) as never });

  it('shows the last checkpoint neutrally: free text such as "awaiting owner" never creates a "waiting on you" claim', () => {
    const w = withMission();
    const c = w.get('[data-testid="latest-checkpoint"]');
    expect(c.text()).toContain('Latest checkpoint');
    expect(c.text()).toContain('awaiting owner visual acceptance'); // quoted verbatim, as the record's own text
    expect(w.text()).not.toMatch(/waiting on you/i);
    expect(w.find('.mc-attn, [data-attention]').exists()).toBe(false);
    expect(w.get('[data-testid="live-indicator"]').text()).toContain('1 mission in progress');
  });

  it('active mission card: id, system, full title and the recorded owner chips', () => {
    const w = withMission();
    expect(w.get('[data-testid="mission"]').text()).toContain('MIS-1');
    expect(w.get('[data-testid="active-mission-title"]').text()).toBe('Title MIS-1');
    const meta = w.get('[data-testid="active-mission-meta"]').text();
    expect(meta).toContain('wt');
    expect(meta).toContain('feat/x');
    expect(meta).toContain('cli');
  });

  it('timeline: grouped by mission with typed icons, relative time and the exact ISO value', () => {
    const w = withMission();
    expect(w.findAll('[data-testid="recent-group"]')).toHaveLength(1);
    expect(w.get('[data-testid="recent-group"]').text()).toContain('MIS-1');
    const first = w.get('[data-testid="recent-event"]');
    expect(first.find('.mc-ev-icon').text()).toBe('◆');
    expect(first.text()).toContain('2026-12-15T09:00:00Z');
    expect(first.get('time').attributes('datetime')).toBe('2026-12-15T09:00:00Z');
    expect(w.get('[data-testid="recent-more"]').text()).toBe('latest 2 of 2 events');
  });

  it('the format warning is behind a fold, not in the main block', () => {
    const w = mount(ProjectOverview, { props: baseProps() as never });
    const src = w.get('[data-testid="story-source"]');
    expect(src.element.tagName).toBe('DETAILS');
    expect(src.get('summary').text()).toContain('format not recognised');
  });

  it('previous finalized story comes from the story index, not from the excerpt text', () => {
    const storyIndex = { sources: [], data: { state: 'ok', diagnostics: [], stories: [{ id: 'DR-07.12', idStatus: 'unique', title: 'Telemetry', status: { value: 'COMPLETED', recognized: true, provenance: 'REPORTED' }, date: '2026-11-30', phase: { kind: 'none' } }] } };
    const w = mount(ProjectOverview, { props: baseProps({ storyIndex }) as never });
    expect(w.get('[data-testid="story-previous"]').text()).toContain('DR-07.12 completed 2026-11-30');
  });

  it('last completed is a Mission → Story → Phase ladder with the independence footnote', () => {
    const w = withMission();
    expect(w.findAll('.mc-ladder > li').map((l) => l.classes().find((c) => c.startsWith('mc-lv-')))).toEqual(['mc-lv-mission', 'mc-lv-story', 'mc-lv-phase']);
    expect(w.get('[data-testid="ov-last-completed"]').text()).toContain('a completed mission does not finalize a story');
  });

  it('empty states: no history, no roadmap, no counters', () => {
    const w = mount(ProjectOverview, { props: { overview: { name: 'P', stateRevision: null } } as never });
    expect(w.get('[data-testid="live-indicator"]').text()).toContain('unknown');
    expect(w.get('[data-testid="ov-phases"]').text()).toMatch(/unavailable/i);
    expect(w.get('[data-testid="ov-focus"]').text()).toContain('Nothing in progress');
  });

  it('pulse animation only under no-preference; styling uses tokens only', () => {
    const css = readFileSync(join(__dirname, '../styles/overview.css'), 'utf8');
    const rules = css.slice(css.indexOf('---- rules'));
    expect(rules).not.toMatch(/#[0-9a-f]{3,8}\b|rgba?\(/i);
    for (const m of rules.matchAll(/animation\s*:/g)) {
      const before = rules.slice(0, m.index);
      expect(before.lastIndexOf('@media (prefers-reduced-motion: no-preference)')).toBeGreaterThan(before.lastIndexOf('\n}\n'));
    }
  });
});
