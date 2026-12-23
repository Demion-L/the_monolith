// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { mount } from '@vue/test-utils';
import { describe, expect, it } from 'vitest';
import HandoverPanel from '../components/HandoverPanel.vue';
import ProjectStateCards from '../components/ProjectStateCards.vue';
import { demoHandover } from '../fixtures/handover';
import { evidenceDayChart, LEVEL_ORDER, reasonItems } from '../handoverView';
import type { HandoverEvidenceItem, HandoverReport } from '../../../src/handover/types';

const base = (): HandoverReport => structuredClone(demoHandover);
const mountR = (r: HandoverReport) => mount(HandoverPanel, { props: { demoReport: r } });
const mountS = (r: HandoverReport) => mount(ProjectStateCards, { props: { report: r } });
const rec = (id: number, level: HandoverEvidenceItem['level'], recordedAt: string): HandoverEvidenceItem => ({
  ...demoHandover.verification.items[0], id: `EVD-${id}`, level, recordedAt,
});
const calm = (): HandoverReport => {
  const r = base();
  r.status = 'READY_FOR_REVIEW';
  r.statusReasons = [];
  r.verification = { ...r.verification, counts: { verified: 1, reported: 0, stale: 0, unknown: 0, failed: 0 }, items: [], storiesWithoutVerifiedEvidence: [] };
  r.missions = { ...r.missions, failed: 0, failedMissions: [], withoutStoryLink: 0, activeWithoutCheckpoint: [] };
  r.outstanding = { issues: [], ownerDecisions: [] };
  r.project.governance = { result: 'NO_ISSUES', errors: 0, warnings: 0 };
  r.execution = { ...r.execution!, untrackedImplementation: null };
  return r;
};

describe('reasons by severity level', () => {
  it('places every code exactly once, ordered blocking, needs check, metadata, info', () => {
    const codes = ['MISSION_STORY_UNKNOWN', 'ADR_FRONTMATTER_MISSING', 'WORKING_TREE_DIRTY', 'EVIDENCE_FAILED', 'MISSIONS_IN_PROGRESS', 'ADR_METADATA', 'EVIDENCE_STALE'];
    const items = reasonItems(codes, []);
    expect(items.map((i) => i.code).sort()).toEqual([...codes].sort());
    expect(items.map((i) => i.level)).toEqual(['blocking', 'check', 'check', 'metadata', 'metadata', 'info', 'info']);
    expect(LEVEL_ORDER).toEqual(['blocking', 'check', 'metadata', 'info']);
  });
  it('a code without a defined severity goes to INFO and is flagged, never guessed', () => {
    const [x] = reasonItems(['SOMETHING_NEW'], []);
    expect(x.level).toBe('info');
    expect(x.unclassified).toBe(true);
  });
});

describe('verdict ring', () => {
  it('has one equal segment per reason code and shows the count', () => {
    const r = base();
    r.statusReasons = ['EVIDENCE_FAILED', 'COMPLETION_UNVERIFIED', 'ADR_METADATA', 'MISSIONS_IN_PROGRESS'];
    const w = mountR(r);
    const segs = w.findAll('[data-testid="handover-ring-seg"]');
    expect(segs).toHaveLength(4);
    expect(new Set(segs.map((s) => s.attributes('stroke-dasharray'))).size).toBe(1);
    expect(w.get('[data-testid="handover-ring-count"]').text()).toBe('4');
    expect(w.findAll('[data-testid="handover-reason"]')).toHaveLength(4);
    expect(w.get('[data-testid="handover-ring"]').attributes('aria-label')).toContain('1 blocking, 1 needs check, 1 metadata, 1 info');
  });
  it('shows the groups in order and hides empty levels (only info)', () => {
    const r = base();
    r.statusReasons = ['MISSIONS_IN_PROGRESS'];
    const w = mountR(r);
    expect(w.find('[data-testid="handover-level-info"]').exists()).toBe(true);
    for (const l of ['blocking', 'check', 'metadata']) expect(w.find(`[data-testid="handover-level-${l}"]`).exists()).toBe(false);
  });
  it('without reasons the ring is one mint ring with 0', () => {
    const w = mountR(calm());
    const segs = w.findAll('[data-testid="handover-ring-seg"]');
    expect(segs).toHaveLength(1);
    expect(segs[0].classes()).toContain('hv-lv-ok');
    expect(w.get('[data-testid="handover-ring-count"]').text()).toBe('0');
    expect(w.find('[data-testid="handover-reasons"]').exists()).toBe(false);
  });
  it('clicking a segment opens the same block as the chip', async () => {
    const r = base();
    r.statusReasons = ['EVIDENCE_FAILED'];
    const w = mountR(r);
    await w.get('[data-testid="handover-ring-seg"]').trigger('click');
    expect(w.get('[data-testid="handover-toggle-evidence"]').attributes('aria-expanded')).toBe('true');
  });
  it('the main button names the most important category; none when nothing needs attention', async () => {
    const w = mountR(base());
    const cards = w.findAll('[data-testid="handover-attention"]');
    expect(w.get('[data-testid="handover-start"]').text().toLowerCase()).toContain(cards[0].find('.hv-atitle').text().toLowerCase());
    expect(w.find('[data-testid="handover-diagnostics"]').exists()).toBe(true);
    expect(mountR(calm()).find('[data-testid="handover-start"]').exists()).toBe(false);
  });
});

describe('attention cards', () => {
  it('the first card is the main one; owner decisions carry the review link', () => {
    const w = mountR(base());
    const cards = w.findAll('[data-testid="handover-attention"]');
    expect(cards[0].classes()).toContain('hv-acard-main');
    expect(cards.slice(1).every((c) => !c.classes().includes('hv-acard-main'))).toBe(true);
    expect(cards.find((c) => c.text().includes('Owner decisions'))?.text()).toContain('Review decisions');
  });
});

describe('per-day chart', () => {
  const days = (n: number, level: HandoverEvidenceItem['level'] = 'FAILED') => Array.from({ length: n }, (_, i) => rec(i + 1, level, `2026-12-${String(10 + i).padStart(2, '0')}T10:00:00.000Z`));
  it('is built from real dates: 14 bars, counts per UTC day', () => {
    const items = [...days(3), rec(9, 'FAILED', '2026-12-10T22:00:00.000Z'), rec(10, 'STALE', '2026-12-11T10:00:00.000Z')];
    const c = evidenceDayChart(items, ['FAILED'])!;
    expect(c.bars).toHaveLength(14);
    expect(c.to).toBe('2026-12-12');
    expect(c.bars.find((b) => b.date === '2026-12-10')?.count).toBe(2);
    expect(c.bars.reduce((n, b) => n + b.count, 0)).toBe(4);
  });
  it('is hidden below three days of data, without dates, or with an unreadable date', () => {
    expect(evidenceDayChart(days(2), ['FAILED'])).toBeNull();
    expect(evidenceDayChart([], ['FAILED'])).toBeNull();
    expect(evidenceDayChart([...days(3), rec(8, 'FAILED', 'not a date')], ['FAILED'])).toBeNull();
    expect(evidenceDayChart(days(3), ['STALE'])).toBeNull();
  });
  it('drops records older than the 14-day window', () => {
    const c = evidenceDayChart([...days(3), rec(7, 'FAILED', '2026-11-01T10:00:00.000Z')], ['FAILED'])!;
    expect(c.counted).toBe(3);
  });
  it('renders in the main card with a text alternative and an honest caption; hidden when the data is thin', () => {
    const r = base();
    r.verification.counts = { ...r.verification.counts, failed: 4 };
    r.verification.items = days(3);
    const w = mountR(r);
    expect(w.findAll('[data-testid="handover-chart-col"]')).toHaveLength(14);
    expect(w.get('[data-testid="handover-chart"]').attributes('aria-label')).toContain('2026-12-12: 1');
    expect(w.get('[data-testid="handover-chart-caption"]').text()).toContain('3 of 4');
    r.verification.items = days(2);
    expect(mountR(r).find('[data-testid="handover-chart"]').exists()).toBe(false);
  });
});

describe('stylesheet', () => {
  const css = readFileSync(join(__dirname, '../styles/handover-v2.css'), 'utf8');
  it('uses palette tokens only: no colour literals, no warn/amber token, no yellow', () => {
    expect(css).not.toMatch(/#[0-9a-f]{3,8}\b|rgba?\(/i);
    expect(css).not.toContain('var(--warn)');
    expect(css).not.toMatch(/yellow|amber|gold|orange/i);
  });
  it('keeps every transition and transform inside prefers-reduced-motion: no-preference', () => {
    const [before, after] = css.split('@media (prefers-reduced-motion: no-preference)');
    expect(before).not.toMatch(/transition|animation|translateY/);
    expect(after).toContain('transition:');
  });
});

// ---- Project state and Details ------------------------------------------------------------------------------------
import { evidenceAccent, evidenceInsight, executionPillLabel, missionAccent, missionInsight, adrSegments, evidenceSegments, storySegments } from '../handoverView';

describe('Project state insights (same counts as the rings)', () => {
  const c = (o: Partial<HandoverReport['verification']['counts']>) => ({ verified: 0, reported: 0, stale: 0, unknown: 0, failed: 0, ...o });
  it('evidence: pink while something is not verified, mint when all are, plain when there are no records', () => {
    expect(evidenceInsight(c({ stale: 123, unknown: 3, failed: 12 }))).toEqual({ hl: '0', tone: 'pink', text: ' of 138 records are verified' });
    expect(evidenceInsight(c({ verified: 5, stale: 1 })).tone).toBe('pink');
    expect(evidenceInsight(c({ verified: 5 }))).toEqual({ hl: '5', tone: 'mint', text: ' of 5 records are verified' });
    expect(evidenceInsight(c({}))).toEqual({ hl: null, tone: 'plain', text: 'No evidence records.' });
    expect(evidenceAccent(c({ verified: 2 }))).toBe('mint');
    expect(evidenceAccent(c({ verified: 1, failed: 1 }))).toBe('pink');
  });
  it('missions: the in-progress part only while something is active; coral accent only with failures', () => {
    const m = { ...base().missions, total: 40, completed: 27, inProgress: 4, failed: 0 };
    expect(missionInsight(m).text).toBe(' of 40 completed · 4 in progress');
    expect(missionInsight({ ...m, inProgress: 0 }).text).toBe(' of 40 completed');
    expect(missionInsight({ ...m, total: 0, completed: 0, inProgress: 0 })).toEqual({ hl: null, tone: 'plain', text: 'No missions recorded.' });
    expect(missionAccent(m)).toBe('cyan');
    expect(missionAccent({ ...m, failed: 1 })).toBe('coral');
  });
  it('execution pill keeps the report words, shortening only "configured hook found"', () => {
    expect(executionPillLabel({ ...base().execution!, mode: 'managed', enforcement: 'configured-hook-found' })).toBe('managed · hook found');
    expect(executionPillLabel({ ...base().execution!, mode: 'managed', enforcement: 'configured-hook-not-found' })).toBe('managed · configured hook not found');
  });
  it('stale, listed and superseded have their own tones (no amber), every status keeps a legend row', () => {
    expect(evidenceSegments({ verified: 0, reported: 0, stale: 1, unknown: 0, failed: 0 }).find((s) => s.key === 'stale')?.tone).toBe('stale');
    expect(storySegments(base().progress).find((s) => s.key === 'listed')?.tone).toBe('listed');
    const a = { ...base().architecture, other: [{ status: 'superseded', count: 1 }, { status: 'deferred', count: 1 }] };
    expect(adrSegments(a).map((s) => s.key)).toEqual(['accepted', 'proposed', 'deferred', 'superseded']);
    expect(adrSegments(a).find((s) => s.key === 'superseded')?.tone).toBe('superseded');
  });
});

describe('Project state cards and Details rows render', () => {
  it('Handover no longer repeats the Project state cards', () => {
    const w = mountR(base());
    expect(w.find('[data-testid^="handover-state-"]').exists()).toBe(false);
    expect(w.text()).not.toContain('Project state');
  });
  it('evidence card: insight, ring centre, note; missions card: insight, checkpoints and execution pill', () => {
    const w = mountS(base());
    expect(w.get('[data-testid="handover-insight-evidence"]').text()).toBe('1 of 5 records are verified');
    expect(w.get('[data-testid="handover-state-evidence"] .hv-rb-n').text()).toBe('5');
    expect(w.get('[data-testid="handover-state-evidence"] .hv-rb-k').text()).toBe('RECORDS');
    expect(w.get('[data-testid="handover-state-evidence"] .hv-note').text()).toContain('REPORTED is a statement');
    expect(w.get('[data-testid="handover-state-missions"]').text()).toContain('checkpoints');
    expect(w.get('[data-testid="handover-state-execution"]').text()).toContain('off');
  });
  it('stories card: both rings show a share, the "not in the ring" note stays', () => {
    const r = base();
    r.architecture = { ...r.architecture, unrecognized: 2, missingMetadata: 1 };
    const w = mountS(r);
    const centres = w.findAll('[data-testid="handover-state-stories"] .hv-rb-n').map((n) => n.text());
    expect(centres).toEqual([`${r.progress.finalized}/${r.progress.stories.length}`, `${r.architecture.accepted}/${r.architecture.total}`]);
    expect(w.get('[data-testid="handover-state-stories"]').text()).toContain('Not in the ring');
  });
  it('legend keeps every status; zero rows are marked dimmed', () => {
    const r = base();
    r.verification.counts = { verified: 0, reported: 0, stale: 3, unknown: 0, failed: 1 };
    const w = mountS(r);
    const rows = w.findAll('[data-testid="handover-state-evidence"] [data-testid^="legend-"]');
    expect(rows).toHaveLength(5);
    expect(rows.filter((x) => x.classes().includes('hv-zero'))).toHaveLength(3);
  });
  it('every Details row has a category colour and icon; the last one is grey', () => {
    const w = mountR(base());
    const rows = w.findAll('.hv-block');
    expect(rows.length).toBeGreaterThanOrEqual(6);
    expect(rows.every((x) => x.find('.hv-bicon').exists() && x.classes().some((c) => c.startsWith('hv-k-')))).toBe(true);
    expect(w.get('[data-testid="handover-block-limits"]').classes()).toContain('hv-k-grey');
    expect(w.get('[data-testid="handover-toggle-issues"]').attributes('aria-expanded')).toBe('false');
  });
  it('empty project: no records and no missions say so instead of "0 of 0"', () => {
    const r = calm();
    r.verification.counts = { verified: 0, reported: 0, stale: 0, unknown: 0, failed: 0 };
    r.missions = { ...r.missions, total: 0, completed: 0, inProgress: 0, cancelled: 0, failed: 0 };
    const w = mountS(r);
    expect(w.get('[data-testid="handover-insight-evidence"]').text()).toBe('No evidence records.');
    expect(w.get('[data-testid="handover-insight-missions"]').text()).toBe('No missions recorded.');
  });
});

describe('stylesheet (Project state and Details)', () => {
  const css2 = readFileSync(join(__dirname, '../styles/handover-v2.css'), 'utf8');
  const main = readFileSync(join(__dirname, '../styles/main.css'), 'utf8');
  it('the Handover scope maps warn to pink, so no amber token is left in it', () => {
    expect(main).toMatch(/\.hv \{[^}]*--warn: var\(--hv-pink\)/);
    expect(main).not.toContain('--hv-warn');
    expect(css2).not.toContain('var(--warn)');
  });
});
