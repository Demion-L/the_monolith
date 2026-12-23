/** BETA-020 final pass: overview command bridge, current vs historical failures, graph click targets. */
import { describe, expect, it } from 'vitest';
import { mount } from '@vue/test-utils';
import { readFileSync } from 'node:fs';
import ProjectOverview from '../components/ProjectOverview.vue';
import { demoHandover } from '../fixtures/handover';
import { attentionCards, reasonItems } from '../handoverView';
import { scenarios } from '../fixtures/dashboard';
import type { HandoverReport } from '../../../src/handover/types';

const overview = scenarios.normal.overview;
const failedItem = demoHandover.verification.items[0];
const withFailures = (current: number, unknown: number, resolved: number): HandoverReport => {
  const states = [...Array<'CURRENT'>(current).fill('CURRENT'), ...Array<'UNKNOWN'>(unknown).fill('UNKNOWN'), ...Array<'RESOLVED'>(resolved).fill('RESOLVED')];
  return {
    ...demoHandover,
    statusReasons: ['EVIDENCE_FAILED'],
    outstanding: { issues: [], ownerDecisions: [] },
    verification: {
      ...demoHandover.verification,
      counts: { ...demoHandover.verification.counts, failed: states.length },
      items: states.map((s, i) => ({ ...failedItem, id: `EVD-${i}`, level: 'FAILED' as const, result: 'fail' as const, failureState: s })),
      failures: { current, unknown, resolved, checks: [] },
    },
  };
};

describe('historical failures are not current blockers', () => {
  const level = (r: HandoverReport): string => reasonItems(r.statusReasons, r.outstanding.issues, r.verification.failures)[0].level;
  it('blocks only while a check still fails, asks for a check when unknown, and is history when verified since', () => {
    expect(level(withFailures(1, 2, 3))).toBe('blocking');
    expect(level(withFailures(0, 2, 3))).toBe('check');
    expect(level(withFailures(0, 0, 3))).toBe('info');
    const ids = (r: HandoverReport): [string, number][] => attentionCards(r).filter((c) => c.id === 'failed-evidence' || c.id === 'unknown-failures').map((c) => [c.id, c.count]);
    expect(ids(withFailures(1, 2, 3))).toEqual([['failed-evidence', 1], ['unknown-failures', 2]]);
    expect(ids(withFailures(0, 0, 3))).toEqual([]);
  });
  it('a report without the field keeps the old, stricter reading', () => {
    const old = withFailures(0, 0, 3);
    delete old.verification.failures;
    expect(level(old)).toBe('blocking');
    expect(attentionCards(old)[0]).toMatchObject({ id: 'failed-evidence', count: 3 });
  });
});

describe('Project Overview as the command bridge', () => {
  it('orders the blocks, shows the handover rings and points to Handover without any completion percentage', async () => {
    const w = mount(ProjectOverview, { props: { overview, handover: { status: 'ready', data: demoHandover } } });
    const html = w.html();
    const at = ['ov-identity', 'ov-objective', 'ov-state', 'ov-focus', 'ov-phases', 'ov-attention'].map((t) => html.indexOf(`data-testid="${t}"`));
    expect(at.every((i) => i >= 0)).toBe(true);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
    expect(w.find('[data-testid="handover-state-evidence"]').exists()).toBe(true);
    expect(w.get('[data-testid="ov-attention"]').findAll('[data-testid="ov-attention-item"]').length).toBeLessThanOrEqual(4);
    expect(w.text()).not.toMatch(/\d\s?% complete|completion:/i);
    await w.get('[data-testid="go-handover"]').trigger('click');
    expect(w.emitted('navigate')).toEqual([['handover']]);
  });
  it('says NOT AVAILABLE when the report failed, and hides both blocks when the source has none', () => {
    const failed = mount(ProjectOverview, { props: { overview, handover: { status: 'error', message: 'boom' } } });
    expect(failed.get('[data-testid="ov-state-error"]').text()).toContain('NOT AVAILABLE');
    const none = mount(ProjectOverview, { props: { overview } });
    expect(none.find('[data-testid="ov-state"]').exists()).toBe(false);
    expect(none.find('[data-testid="ov-attention"]').exists()).toBe(false);
  });
});

describe('Project Overview on an incomplete report', () => {
  it('never reads an incomplete report as nothing waiting', () => {
    const report: HandoverReport = { ...demoHandover, status: 'INCOMPLETE', statusReasons: [], outstanding: { issues: [], ownerDecisions: [] } };
    const w = mount(ProjectOverview, { props: { overview, handover: { status: 'ready', data: report } } });
    expect(w.find('[data-testid="ov-attention-incomplete"]').exists()).toBe(true);
    expect(w.find('[data-testid="ov-attention-none"]').exists()).toBe(false);
  });
});

describe('graph click targets', () => {
  const css = readFileSync('ui/src/styles/main.css', 'utf8');
  const panel = readFileSync('ui/src/components/ExecutionGraphPanel.vue', 'utf8');
  it('keeps story nodes clickable at every zoom and tolerates pointer jitter', () => {
    expect(css).not.toContain('.xg-far .xg-story { pointer-events: none');
    expect(panel).toContain('NODE_DRAG_THRESHOLD');
  });
});
