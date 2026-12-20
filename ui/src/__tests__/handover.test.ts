// @vitest-environment jsdom
/** ACCOUNTABILITY-001: Handover section — states, visual semantics, read-only fetch. */
import { flushPromises, mount } from '@vue/test-utils';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import HandoverPanel from '../components/HandoverPanel.vue';
import { demoHandover } from '../fixtures/handover';
import { fetchHandover, isHandoverReport } from '../live/handover';
import { isKnownHash, sectionFromHash } from '../sections';
import type { HandoverReport } from '../../../src/handover/types';

const clone = (o: Partial<HandoverReport>): HandoverReport => ({ ...structuredClone(demoHandover), ...o });
const IDS = ['issues', 'evidence', 'stories', 'missions', 'execution', 'architecture', 'limits'];
/** Expand every block and every evidence group: the dashboard keeps all detail behind toggles. */
async function openAll(w: ReturnType<typeof mount>): Promise<void> {
  for (const id of IDS) {
    const t = w.find(`[data-testid="handover-toggle-${id}"]`);
    if (t.exists() && t.attributes('aria-expanded') === 'false') await t.trigger('click');
  }
  for (const g of w.findAll('[data-testid="handover-evidence-group"] .hv-grow')) await g.trigger('click');
}

beforeEach(() => window.history.replaceState(null, '', '/'));

describe('Handover panel', () => {
  it('is a navigable section', () => {
    expect(isKnownHash('handover')).toBe(true);
    expect(sectionFromHash('#handover')).toBe('handover');
  });

  it('keeps VERIFIED, REPORTED, STALE, UNKNOWN and FAILED apart, and never shows the status as green', async () => {
    const w = mount(HandoverPanel, { props: { demoReport: demoHandover } });
    await openAll(w);
    const items = w.findAll('[data-testid="handover-evidence"]');
    const tone = (i: number): string => items[i].find('[data-testid="pill"]').classes().join(' ');
    expect(items).toHaveLength(5);
    // `pnpm test` runs in time order, then `pnpm build`
    expect(tone(0)).toContain('pill-ok'); // VERIFIED
    expect(tone(1)).toContain('pill-info'); // REPORTED: not green
    expect(tone(2)).toContain('pill-neutral'); // UNKNOWN (dirty)
    expect(tone(3)).toContain('pill-err'); // FAILED
    expect(tone(4)).toContain('pill-warn'); // STALE
    expect(items.filter((_, i) => tone(i).includes('pill-ok'))).toHaveLength(1);
    expect(w.get('[data-testid="handover-status"]').classes().join(' ')).not.toContain('hv-t-ok');
    expect(w.text()).toContain('does not say the project is correct');
  });

  it.each(['READY_FOR_REVIEW', 'REVIEW_WITH_ISSUES', 'INCOMPLETE', 'UNKNOWN'] as const)('status %s is never green', (status) => {
    const w = mount(HandoverPanel, { props: { demoReport: clone({ status }) } });
    const v = w.get('[data-testid="handover-status"]');
    expect(v.classes().join(' ')).not.toMatch(/hv-t-ok/);
    expect(w.get('[data-testid="handover-verdict"]').text()).toBe(status.replace(/_/g, ' '));
  });

  it('shows missing data as missing, with no invented COMPLETE', async () => {
    const empty = clone({
      status: 'INCOMPLETE',
      statusReasons: ['STATE_UNAVAILABLE'],
      progress: { planned: 0, active: 0, finalized: 0, listedNotFinal: 0, awaitingReview: [], unknown: 0, stories: [], storiesTruncated: false },
      architecture: { available: false, total: 0, accepted: 0, proposed: 0, other: [], unrecognized: 0, missingMetadata: 0, complete: false },
      verification: { git: { available: false, head: null, dirty: null }, counts: { verified: 0, reported: 0, stale: 0, unknown: 0, failed: 0 }, items: [], groups: [], unreadableRecords: 0, recordsTruncated: false, storiesWithoutVerifiedEvidence: [] },
      missions: { ...structuredClone(demoHandover.missions), failed: 0, failedMissions: [], withoutStoryLink: 0 },
      project: { ...structuredClone(demoHandover.project), governance: { result: 'NO_ISSUES', errors: 0, warnings: 0 } },
      outstanding: { issues: [], ownerDecisions: [] },
    });
    const w = mount(HandoverPanel, { props: { demoReport: empty } });
    await openAll(w);
    expect(w.find('[data-testid="handover-no-stories"]').exists()).toBe(true);
    expect(w.get('[data-testid="handover-adr"]').text()).toContain('UNKNOWN');
    expect(w.get('[data-testid="handover-git"]').text()).toContain('unavailable');
    expect(w.find('[data-testid="handover-no-evidence"]').exists()).toBe(true);
    expect(w.get('[data-testid="handover-no-issues"]').text()).toContain('does not mean the project is correct');
    expect(w.text()).not.toMatch(/\bCOMPLETE\b/);
    // an INCOMPLETE report never claims that nothing needs attention
    expect(w.get('[data-testid="handover-nothing"]').text()).not.toContain('Nothing needs your attention');
  });

  it('shows the status reasons as separate chips, each with a text for its kind', () => {
    const w = mount(HandoverPanel, { props: { demoReport: demoHandover } });
    const chips = w.findAll('[data-testid="handover-reason"]');
    expect(chips.map((c) => c.get('code').text())).toEqual(['COMPLETION_UNVERIFIED', 'EVIDENCE_STALE', 'MISSIONS_FAILED']);
    expect(chips.map((c) => c.classes().find((x) => x.startsWith('hv-c-')))).toEqual(['hv-c-warn', 'hv-c-warn', 'hv-c-err']);
    expect(chips[0].text()).toContain('unverified / stale');
    expect(chips[2].text()).toContain('failure');
  });

  it('lists unverified completions, owner decisions and the story awaiting review', async () => {
    const w = mount(HandoverPanel, { props: { demoReport: demoHandover } });
    await openAll(w);
    expect(w.get('[data-testid="handover-unverified"]').text()).toContain('S-3');
    expect(w.get('[data-testid="handover-decision"]').text()).toContain('FINALIZE_STORY');
    expect(w.get('[data-testid="handover-awaiting"]').text()).toContain('S-3');
    expect(w.findAll('[data-testid="handover-issue"]').map((i) => i.find('[data-testid="pill"]').text())).toEqual(['CONFLICT', 'UNVERIFIED', 'ATTENTION']);
  });

  it('renders untrusted text as text, not markup', async () => {
    const r = clone({});
    r.outstanding.issues[0].message = '<img src=x onerror=alert(1)>';
    const w = mount(HandoverPanel, { props: { demoReport: r } });
    await openAll(w);
    expect(w.find('img').exists()).toBe(false);
    expect(w.text()).toContain('<img src=x');
  });

  it('live mode loads once on open and again only on Refresh; failures leave no stale data', async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify(demoHandover), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    const w = mount(HandoverPanel);
    await flushPromises();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect([url, init.method, init.credentials]).toEqual(['/api/handover', 'GET', 'omit']);
    expect(w.find('[data-testid="handover-status"]').exists()).toBe(true);
    fetchMock.mockImplementationOnce(async () => new Response('{}', { status: 500 }));
    await w.get('[data-testid="handover-refresh"]').trigger('click');
    await flushPromises();
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(w.find('[data-testid="handover-status"]').exists()).toBe(false);
    expect(w.get('[data-testid="handover-error"]').text()).toContain('HTTP 500');
    vi.unstubAllGlobals();
  });
});

describe('handover client', () => {
  it('accepts only a structurally valid report', async () => {
    expect(isHandoverReport(demoHandover)).toBe(true);
    expect(isHandoverReport({ ...demoHandover, status: 'PRODUCTION_READY' })).toBe(false);
    expect(isHandoverReport({ ...demoHandover, schema: 2 })).toBe(false);
    expect(isHandoverReport(null)).toBe(false);
    const bad = vi.fn(async () => new Response('{"schema":1}', { status: 200 }));
    await expect(fetchHandover(bad as unknown as typeof fetch)).rejects.toThrow('unexpected data shape');
    const unreachable = vi.fn(async () => {
      throw new Error('x');
    });
    await expect(fetchHandover(unreachable as unknown as typeof fetch)).rejects.toThrow('unreachable');
  });
});
