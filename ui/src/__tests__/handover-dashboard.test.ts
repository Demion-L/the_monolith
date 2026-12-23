// @vitest-environment jsdom
/** Handover dashboard: attention cards, reason chips, bars, grouping, filters, states and accessibility. */
import { flushPromises, mount } from '@vue/test-utils';
import { readViewState, viewStateToParams } from '../handoverUrl';
import { beforeEach, describe, expect, it } from 'vitest';
import ProjectStateCards from '../components/ProjectStateCards.vue';
import HandoverPanel from '../components/HandoverPanel.vue';
import { demoHandover } from '../fixtures/handover';
import {
  adrSegments, attentionCards, barText, classifyReason, evidenceSegments, evidenceStoryIds, groupEvidence, groupIssues, idRange, matchesEvidence, storyHasNoWork,
} from '../handoverView';
import type { HandoverEvidenceItem, HandoverReport } from '../../../src/handover/types';

// The view state lives in the URL, so every test starts from a plain one.
beforeEach(() => window.history.replaceState(null, '', '/'));

const base = (): HandoverReport => structuredClone(demoHandover);
const ev = (n: number, command: string, level: HandoverEvidenceItem['level'], over: Partial<HandoverEvidenceItem> = {}): HandoverEvidenceItem => ({
  id: `EVD-${String(n).padStart(4, '0')}`, storyId: null, command, result: level === 'FAILED' ? 'fail' : 'pass', provenance: level === 'REPORTED' ? 'REPORTED' : 'OBSERVED', level,
  freshness: 'REVISION_MATCH', freshnessReason: 'HEAD_MATCH_CLEAN', recordedAt: `2026-03-01T10:${String(n % 60).padStart(2, '0')}:00.000Z`, gitHead: null, dirty: false, source: `x/EVD-${n}.json`, ...over,
});
const clean = (): HandoverReport => {
  const r = base();
  r.status = 'READY_FOR_REVIEW';
  r.statusReasons = [];
  r.project.governance = { result: 'NO_ISSUES', errors: 0, warnings: 0 };
  r.missions = { ...r.missions, failed: 0, inProgress: 0, withoutStoryLink: 0, failedMissions: [], active: [], activeWithoutCheckpoint: [] };
  r.verification = { ...r.verification, counts: { verified: 1, reported: 0, stale: 0, unknown: 0, failed: 0 }, items: [ev(1, 'pnpm test', 'VERIFIED')], storiesWithoutVerifiedEvidence: [] };
  r.outstanding = { issues: [], ownerDecisions: [] };
  r.execution = { ...r.execution, untrackedImplementation: false };
  return r;
};
/** A verification block built from items only, like a report of an older version (no `groups`). */
const vOf = (items: HandoverEvidenceItem[]): HandoverReport['verification'] => ({ ...base().verification, items, groups: undefined as unknown as [] });
const mountR = (r: HandoverReport) => mount(HandoverPanel, { props: { demoReport: r } });

describe('reason classification', () => {
  it('colours by what is known and leaves the rest unclassified', () => {
    expect(classifyReason('EVIDENCE_FAILED', []).tone).toBe('err');
    expect(classifyReason('EVIDENCE_STALE', []).tone).toBe('warn');
    expect(classifyReason('COMPLETION_UNVERIFIED', []).tone).toBe('warn');
    expect(classifyReason('ADR_FRONTMATTER_MISSING', []).tone).toBe('meta');
    expect(classifyReason('LEGACY_ROADMAP_ACTIVE_STORY_DRIFT', []).tone).toBe('meta');
    expect(classifyReason('MISSIONS_IN_PROGRESS', []).tone).toBe('info');
    expect(classifyReason('MISSION_STORY_UNKNOWN', []).tone).toBe('info');
    expect(classifyReason('SOME_FUTURE_CODE', [])).toMatchObject({ tone: 'neutral', basis: 'unclassified' });
  });
  it('a conflict issue is red whatever its code looks like', () => {
    const issues = [{ code: 'ADR_ID_DUPLICATE', kind: 'conflict' as const, message: 'x', basis: null, origin: 'governance' as const, severity: 'ERROR' as const }];
    expect(classifyReason('ADR_ID_DUPLICATE', issues)).toMatchObject({ tone: 'err', basis: 'data' });
  });
});

describe('attention cards', () => {
  it('lists only non-zero categories, most severe first, with sample ids and +N', () => {
    const r = base();
    const cards = attentionCards(r);
    expect(cards.map((c) => c.id)).toEqual(['failed-evidence', 'conflicts', 'failed-missions', 'unverified', 'decisions', 'stale-evidence', 'governance', 'no-checkpoint'].filter((id) => cards.some((c) => c.id === id)));
    for (const c of cards) expect(c.count).toBeGreaterThan(0);
    const failed = cards.find((c) => c.id === 'failed-evidence')!;
    expect([failed.count, failed.ids, failed.more]).toEqual([1, ['EVD-0005'], 0]);
  });
  it('+N counts what the report did not list (evidence list is cut at 100)', () => {
    const r = base();
    r.verification.counts = { verified: 0, reported: 0, stale: 0, unknown: 0, failed: 9 };
    r.verification.items = [ev(1, 'a', 'FAILED'), ev(2, 'a', 'FAILED'), ev(3, 'a', 'FAILED'), ev(4, 'a', 'FAILED')];
    const c = attentionCards(r).find((x) => x.id === 'failed-evidence')!;
    expect([c.count, c.ids.length, c.more]).toEqual([9, 3, 6]);
  });
  it('is empty for a clean report', () => {
    expect(attentionCards(clean())).toEqual([]);
  });
});

describe('evidence grouping', () => {
  const items = [ev(1, 'tsc', 'STALE'), ev(2, 'vitest', 'FAILED'), ev(3, 'tsc', 'STALE'), ev(4, 'vitest', 'STALE'), ev(5, 'tsc', 'FAILED')];
  it('groups by command, runs in time order, newest group first', () => {
    const g = groupEvidence(vOf(items));
    expect(g.map((x) => x.command)).toEqual(['tsc', 'vitest']);
    expect(g[0].items.map((i) => i.id)).toEqual(['EVD-0001', 'EVD-0003', 'EVD-0005']);
    expect(g[0].lastLevel).toBe('FAILED');
    expect(g[1]).toMatchObject({ failedRuns: 1 });
    expect(idRange(g[0])).toBe('EVD-0001…0005');
  });
  it('filters keep every group that has at least one matching run, and drop nothing otherwise', () => {
    expect(groupEvidence(vOf(items), 'failed').map((x) => x.command)).toEqual(['tsc', 'vitest']);
    expect(groupEvidence(vOf(items), 'verified')).toEqual([]);
    expect(groupEvidence(vOf(items), 'all').reduce((n, g) => n + g.items.length, 0)).toBe(items.length);
    expect(matchesEvidence(ev(1, 'a', 'REPORTED'), 'observed')).toBe(false);
  });
  it('groups issues by code with the most serious kind', () => {
    const g = groupIssues([
      { code: 'A', kind: 'attention', message: '1', basis: null, origin: 'handover', severity: null },
      { code: 'A', kind: 'conflict', message: '2', basis: null, origin: 'handover', severity: null },
      { code: 'B', kind: 'unverified', message: '3', basis: null, origin: 'handover', severity: null },
    ]);
    expect(g.map((x) => [x.code, x.kind, x.items.length])).toEqual([['A', 'conflict', 2], ['B', 'unverified', 1]]);
  });
});

describe('server groups, story filter, origin and URL state', () => {
  it('uses the server groups (all records) and says when fewer records are listed than ran', async () => {
    const r = base();
    r.verification.groups = [{ ...r.verification.groups[0], command: 'pnpm test', runs: 40, levels: { verified: 0, reported: 0, stale: 38, unknown: 0, failed: 2 }, sequence: Array(40).fill('STALE') }];
    r.verification.counts = { verified: 0, reported: 0, stale: 38, unknown: 0, failed: 2 };
    const w = mountR(r);
    await w.get('[data-testid="handover-toggle-evidence"]').trigger('click');
    const row = w.get('[data-testid="handover-evidence-group"]');
    expect(row.text()).toContain('40 run(s)');
    await row.get('.hv-grow').trigger('click');
    expect(w.get('.hv-cutnote').text()).toContain('of 40');
  });
  it('filters evidence groups by story', () => {
    const r = base();
    expect(groupEvidence(r.verification, 'all', 'S-3').map((g) => g.command).sort()).toEqual(['pnpm build', 'pnpm test']);
    expect(groupEvidence(r.verification, 'all', 'S-1').map((g) => g.command)).toEqual(['pnpm test']);
    expect(groupEvidence(r.verification, 'stale', 'S-1')).toEqual([]);
    expect(evidenceStoryIds(r.verification)).toEqual(['S-1', 'S-3', 'S-4']);
  });
  it("a governance issue is violet by the report's own origin, and red when its severity is ERROR", () => {
    const gov = [{ code: 'SOME_NEW_CODE', kind: 'attention' as const, message: 'x', basis: null, origin: 'governance' as const, severity: 'WARNING' as const }];
    expect(classifyReason('SOME_NEW_CODE', gov)).toMatchObject({ tone: 'meta', basis: 'data' });
    expect(classifyReason('SOME_NEW_CODE', [{ ...gov[0], severity: 'ERROR' as const }]).tone).toBe('err');
    const w = mountR(Object.assign(base(), {}));
    expect(w.exists()).toBe(true);
  });
  it('restores open blocks and filters from the query string and writes them back without touching the hash', async () => {
    window.history.replaceState(null, '', '/?mode=demo&hv=evidence,issues&ef=failed&if=code:EVIDENCE_STALE#handover');
    const w = mountR(base());
    expect(w.get('[data-testid="handover-toggle-evidence"]').attributes('aria-expanded')).toBe('true');
    expect(w.get('[data-testid="handover-toggle-missions"]').attributes('aria-expanded')).toBe('false');
    expect(w.get('[data-testid="handover-filter-failed"]').attributes('aria-pressed')).toBe('true');
    await w.get('[data-testid="handover-toggle-missions"]').trigger('click');
    await w.get('[data-testid="handover-filter-stale"]').trigger('click');
    expect(window.location.search).toContain('mode=demo');
    expect(window.location.search).toContain('hv=issues%2Cevidence%2Cmissions');
    expect(window.location.search).toContain('ef=stale');
    expect(window.location.hash).toBe('#handover');
    w.unmount();
    expect(window.location.search).toBe('?mode=demo');
  });
  it('drops anything it does not know from the URL', () => {
    const s = readViewState('?hv=evil,evidence&ef=<x>&es=a b&if=code:<script>');
    expect(s).toEqual({ open: ['evidence'], evidence: 'all', story: null, issues: null });
    expect(viewStateToParams(readViewState(''))).toEqual({});
  });
});

describe('passport', () => {
  it('names project, phase, story, governance counts and git in words', () => {
    const w = mountR(base());
    const p = w.get('[data-testid="handover-passport"]');
    expect(p.text()).toContain('KAIROS (demo)');
    expect(p.get('[data-testid="handover-governance"]').text()).toContain('0 errors');
    expect(p.get('[data-testid="handover-governance"]').text()).toContain('2 warnings');
    expect(p.get('[data-testid="handover-passport-git"]').text()).toContain('TREE CLEAN');
  });
});

describe('bars', () => {
  it('describe every segment in text, zeros included', () => {
    expect(barText('Evidence', evidenceSegments({ verified: 0, reported: 0, stale: 3, unknown: 0, failed: 1 }))).toBe('Evidence: Verified 0, Reported 0, Stale 3, Unknown 0, Failed 1');
  });
  it('ADR segments add up to the listed total', () => {
    const a = { ...base().architecture, total: 23, accepted: 14, proposed: 7, other: [{ status: 'deferred', count: 1 }, { status: 'Superseded', count: 1 }] };
    expect(adrSegments(a).reduce((n, s) => n + s.count, 0)).toBe(23);
    const odd = { ...a, total: 24, other: [...a.other, { status: 'draft', count: 1 }] };
    expect(adrSegments(odd).find((s) => s.key === 'other')?.count).toBe(1);
  });
  it('draws no segment of zero but keeps it in the legend', () => {
    const r = base();
    r.verification.counts = { verified: 0, reported: 0, stale: 3, unknown: 0, failed: 1 };
    const w = mount(ProjectStateCards, { props: { report: r } });
    const bar = w.get('[data-testid="handover-state-evidence"] [data-testid="handover-bar"]');
    expect(bar.findAll('.hv-seg')).toHaveLength(2);
    expect(bar.findAll('[data-testid^="legend-"]')).toHaveLength(5);
    expect(bar.get('[data-testid="legend-verified"]').text()).toContain('0');
    expect(bar.get('[role="img"]').attributes('aria-label')).toContain('Failed 1');
  });
});

describe('dashboard behaviour', () => {
  it('shows the calm card only when the report says READY FOR REVIEW and nothing is itemised', () => {
    const w = mountR(clean());
    expect(w.find('[data-testid="handover-attention"]').exists()).toBe(false);
    expect(w.get('[data-testid="handover-nothing"]').text()).toContain('Nothing needs your attention');
  });
  it('failed evidence present: card, red chip, filter and block expansion', async () => {
    const w = mountR(base());
    const toggle = w.get('[data-testid="handover-toggle-evidence"]');
    expect(toggle.attributes('aria-expanded')).toBe('false');
    expect(w.find('[data-testid="handover-block-evidence"] [data-testid="handover-evidence-counts"]').exists()).toBe(false);
    const card = w.findAll('[data-testid="handover-attention"]').find((c) => c.text().includes('Failed evidence'))!;
    await card.trigger('click');
    // A card opens its detail panel; "Show in details" then opens the block with the filter (the former click behaviour).
    expect(toggle.attributes('aria-expanded')).toBe('false');
    (document.querySelector('[data-testid="handover-detail-show"]') as HTMLElement).click();
    await flushPromises();
    expect(toggle.attributes('aria-expanded')).toBe('true');
    expect(w.get('[data-testid="handover-filter-failed"]').attributes('aria-pressed')).toBe('true');
    expect(w.findAll('[data-testid="handover-evidence-group"]')).toHaveLength(1);
  });
  it('a reason chip opens its block with the matching filter', async () => {
    const w = mountR(base());
    const chip = w.findAll('[data-testid="handover-reason"]').find((c) => c.text().includes('EVIDENCE_STALE'))!;
    await chip.trigger('click');
    expect(w.get('[data-testid="handover-toggle-evidence"]').attributes('aria-expanded')).toBe('true');
    expect(w.get('[data-testid="handover-filter-stale"]').attributes('aria-pressed')).toBe('true');
    const issueChip = w.findAll('[data-testid="handover-reason"]').find((c) => c.text().includes('MISSIONS_FAILED'))!;
    await issueChip.trigger('click');
    expect(w.get('[data-testid="handover-toggle-missions"]').attributes('aria-expanded')).toBe('true');
  });
  it('every block toggle is a real button with aria-expanded and aria-controls', async () => {
    const w = mountR(base());
    for (const t of w.findAll('.hv-toggle')) {
      expect(t.element.tagName).toBe('BUTTON');
      expect(t.attributes('aria-expanded')).toBe('false');
      await t.trigger('click');
      expect(t.attributes('aria-expanded')).toBe('true');
      expect(w.find(`#${t.attributes('aria-controls')}`).exists()).toBe(true);
    }
  });
  it('warnings only: no failed or conflict card, status still a review status', () => {
    const r = clean();
    r.status = 'REVIEW_WITH_ISSUES';
    r.statusReasons = ['ADR_FRONTMATTER_MISSING'];
    r.project.governance = { result: 'ISSUES_FOUND', errors: 0, warnings: 1 };
    r.outstanding.issues = [{ code: 'ADR_FRONTMATTER_MISSING', kind: 'attention', message: 'x', basis: 'docs/adr/A.md', origin: 'governance', severity: 'WARNING' }];
    const w = mountR(r);
    const titles = w.findAll('[data-testid="handover-attention"]').map((c) => c.find('.hv-atitle').text());
    expect(titles).toEqual(['Governance findings']);
    expect(w.get('[data-testid="handover-reason"]').classes()).toContain('hv-c-meta');
  });
  it('hundreds of evidence records render as groups; records appear only when a group opens', async () => {
    const r = base();
    r.verification.items = Array.from({ length: 100 }, (_, i) => ev(i + 1, `cmd ${i % 5}`, i % 7 === 0 ? 'FAILED' : 'STALE'));
    r.verification.groups = undefined as unknown as [];
    r.verification.counts = { verified: 0, reported: 0, stale: 250, unknown: 0, failed: 50 };
    const w = mountR(r);
    await w.get('[data-testid="handover-toggle-evidence"]').trigger('click');
    expect(w.findAll('[data-testid="handover-evidence-group"]')).toHaveLength(5);
    expect(w.findAll('[data-testid="handover-evidence"]')).toHaveLength(0);
    expect(w.get('[data-testid="handover-evidence-cut"]').text()).toContain('100 of 300');
    await w.get('[data-testid="handover-evidence-group"] .hv-grow').trigger('click');
    expect(w.findAll('[data-testid="handover-evidence"]')).toHaveLength(20);
  });
  it('stories without missions or evidence are folded into one line that can be opened', async () => {
    const r = base();
    r.progress.stories.push({ ...r.progress.stories[0], id: 'Q-1', missions: { total: 0, inProgress: 0, completed: 0, failed: 0, cancelled: 0 }, evidence: { verified: 0, reported: 0, stale: 0, unknown: 0, failed: 0 } });
    expect(storyHasNoWork(r.progress.stories[3])).toBe(true);
    const w = mountR(r);
    await w.get('[data-testid="handover-toggle-stories"]').trigger('click');
    expect(w.findAll('[data-testid="handover-story"]')).toHaveLength(3);
    await w.get('[data-testid="handover-quiet-toggle"]').trigger('click');
    expect(w.findAll('[data-testid="handover-story"]')).toHaveLength(4);
  });
  it('keeps the data in the blocks: counts in the cards equal the detail lists', async () => {
    const r = base();
    const w = mountR(r);
    for (const t of w.findAll('.hv-toggle')) await t.trigger('click');
    expect(w.findAll('[data-testid="handover-issue"]')).toHaveLength(r.outstanding.issues.length);
    expect(w.findAll('[data-testid="handover-decision"]')).toHaveLength(r.outstanding.ownerDecisions.length);
    const decisions = w.findAll('[data-testid="handover-attention"]').find((c) => c.text().includes('Owner decisions'));
    expect(decisions?.get('.hv-num').text()).toBe(String(r.outstanding.ownerDecisions.length));
  });
});
