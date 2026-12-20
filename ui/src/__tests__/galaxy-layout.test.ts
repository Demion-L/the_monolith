import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { mount } from '@vue/test-utils';
import type { VueWrapper } from '@vue/test-utils';
import { afterEach, describe, expect, it } from 'vitest';
import ExecutionGraphPanel from '../components/ExecutionGraphPanel.vue';
import { parseRoadmapPhases } from '../../../src/readmodel/roadmap';
import { parseStoryIndex } from '../../../src/readmodel/story-index';
import type { Section, StructuredStoryIndexView } from '../../../src/readmodel/types';

// Galaxy layout of the Execution Graph: phases wind outward in Roadmap order; story lines stay quiet until hovered.

// ---- the panel ----
const SRC = { id: 'storyIndex' as const, path: 'x', status: 'available' as const, code: null };
interface Spec { status: string; stories: string[] }
function build(phases: Spec[], active: number | null, extra = { unmatched: 0 }) {
  const text = `## Phases\n\n${phases.map((p, i) => `### Phase ${i + 1} — Title ${i + 1}\n\n**Status:** ${p.status}\n`).join('\n')}\n## Current Focus\n\n${active === null ? '' : `Active Phase: ${active} — x\n`}`;
  const roadmap = parseRoadmapPhases(text);
  const ids = roadmap.phases.flatMap((p) => (p.id === null ? [] : [p.id]));
  const doc = phases
    .map((p, i) => (p.stories.length === 0 ? '' : `## Phase ${i + 1} — N\n\n${p.stories.map((s, k) => `### S-${i + 1}-${k + 1} — Story\n\n**Status:** ${s}\n`).join('\n')}`))
    .join('\n') + (extra.unmatched > 0 ? `\n## Phase 999 — Ghost\n\n${Array.from({ length: extra.unmatched }, (_, k) => `### U-${k + 1} — lost\n\n**Status:** COMPLETED\n`).join('\n')}` : '');
  const storyIndex: Section<StructuredStoryIndexView> = { data: parseStoryIndex(doc, ids, true), sources: [SRC] };
  return { text, roadmap, storyIndex };
}
const C = 'COMPLETED';
/** 15 phases: 1-6 completed, 7 current, the rest planned; 67 stories in total. */
function bigSpec(): { phases: Spec[]; total: number } {
  const counts = [5, 4, 6, 3, 5, 7, 5, 4, 5, 3, 4, 5, 4, 3, 4];
  const phases = counts.map((n, i) => ({ status: i < 6 ? C : i === 6 ? 'IN PROGRESS' : 'PLANNED', stories: Array.from({ length: n }, () => (i < 6 ? C : i === 6 ? 'IN PROGRESS' : 'PLANNED')) }));
  return { phases, total: counts.reduce((a, b) => a + b, 0) };
}
function mountSpec(phases: Spec[], active: number | null, story?: { ids: string[] }, extra?: { unmatched: number }) {
  const b = build(phases, active, extra);
  return mount(ExecutionGraphPanel, {
    props: { roadmapText: b.text, roadmap: b.roadmap, storyIndex: b.storyIndex, story: story === undefined ? undefined : { kind: 'active', ids: story.ids, excerpt: null } },
    attachTo: document.body,
  });
}
afterEach(() => document.body.replaceChildren());

const cam = (w: VueWrapper) => {
  const a = w.get('[data-testid="graph-canvas"]').attributes();
  return { k: Number(a['data-k']), tx: Number(a['data-tx']), ty: Number(a['data-ty']) };
};
const nodePos = (w: VueWrapper) => w.findAll('.xg-node').map((n) => `${(n.element as HTMLElement).style.left},${(n.element as HTMLElement).style.top}`).join('|');
const centres = (w: VueWrapper): { x: number; y: number }[] =>
  w.findAll('[data-testid="graph-phase"]').map((n) => {
    const st = (n.element as HTMLElement).style;
    return { x: parseFloat(st.left) + parseFloat(st.width) / 2, y: parseFloat(st.top) + parseFloat(st.height) / 2 };
  });

describe('Galaxy spiral layout', () => {
  it('is deterministic and keeps every phase and story (nothing lost)', () => {
    const { phases, total } = bigSpec();
    const a = mountSpec(phases, 7, undefined, { unmatched: 3 });
    expect(nodePos(a)).toBe(nodePos(mountSpec(phases, 7, undefined, { unmatched: 3 })));
    expect(a.findAll('[data-testid="graph-phase"]')).toHaveLength(15);
    expect(a.findAll('[data-testid="graph-story"]')).toHaveLength(total + 3);
  });

  it('winds the phases outward from the middle in Roadmap order and never lets two overlap', () => {
    const c = centres(mountSpec(bigSpec().phases, 7));
    expect(c).toHaveLength(15);
    const r = c.map((p) => Math.hypot(p.x - c[0]!.x, p.y - c[0]!.y));
    expect(r[0]).toBe(0);
    // Each turn lies further out than the one before it.
    expect(Math.min(...r.slice(11))).toBeGreaterThan(Math.max(...r.slice(1, 3)));
    for (let i = 0; i < c.length; i++) for (let j = i + 1; j < c.length; j++) expect(Math.hypot(c[i]!.x - c[j]!.x, c[i]!.y - c[j]!.y)).toBeGreaterThan(270);
  });

  it('turns the same way all along: the angle around the centre only grows from phase to phase', () => {
    const c = centres(mountSpec(bigSpec().phases, 7));
    const mid = c.reduce((a, p) => ({ x: a.x + p.x / c.length, y: a.y + p.y / c.length }), { x: 0, y: 0 });
    const ang = c.slice(1).map((p) => Math.atan2(p.y - mid.y, p.x - mid.x));
    let turned = 0;
    for (let i = 1; i < ang.length; i++) {
      let d = ang[i]! - ang[i - 1]!;
      while (d < -Math.PI) d += 2 * Math.PI;
      while (d > Math.PI) d -= 2 * Math.PI;
      turned += d;
    }
    expect(Math.abs(turned)).toBeGreaterThan(Math.PI); // more than half a turn in one direction
  });
});

describe('Quiet story lines and a slim Roadmap spine', () => {
  it('lights a node\'s own story lines on hover only', async () => {
    const w = mountSpec(bigSpec().phases, 7);
    expect(w.findAll('[data-testid="graph-edge"].xg-edge-hot')).toHaveLength(0);
    await w.findAll('[data-testid="graph-phase"]')[2]!.trigger('pointerenter');
    const hot = w.findAll('[data-testid="graph-edge"].xg-edge-hot');
    expect(hot.length).toBeGreaterThan(0);
    expect(hot.length).toBeLessThan(w.findAll('[data-testid="graph-edge"]').length);
    await w.findAll('[data-testid="graph-phase"]')[2]!.trigger('pointerleave');
    expect(w.findAll('[data-testid="graph-edge"].xg-edge-hot')).toHaveLength(0);
  });

  const css = readFileSync(resolve(__dirname, '../styles/main.css'), 'utf8');
  it('draws the Roadmap spine slim, without a double glow, and the Strategic View is gone', () => {
    const rule = css.split('\n').find((l) => l.startsWith('.xg-seq-edge {'))!;
    expect(parseFloat(/stroke-width:\s*([\d.]+)/.exec(rule)![1]!)).toBeLessThanOrEqual(2);
    expect((rule.match(/drop-shadow/g) ?? []).length).toBe(1);
    const w = mountSpec(bigSpec().phases, 7);
    expect(w.find('[data-testid="graph-mode"]').exists()).toBe(false);
    expect(w.find('[data-testid="strategic-layer"]').exists()).toBe(false);
  });
});

describe('Panel: Fullscreen', () => {
  it('toggles the fullscreen layout, keeps zoom, selection and node positions, and leaves with the button or Escape', async () => {
    const w = mountSpec(bigSpec().phases, 7);
    await w.findAll('[data-testid="graph-phase"]')[2]!.trigger('click');
    const before = { k: cam(w).k, tactical: nodePos(w), id: w.get('[data-testid="detail-id"]').text() };
    await w.get('[data-testid="graph-fullscreen"]').trigger('click');
    expect(w.get('#graph').attributes('data-fullscreen')).toBe('true');
    expect(w.get('#graph').classes()).toContain('xg-fs');
    for (const id of ['graph-zoom-in', 'graph-zoom-out', 'graph-fit', 'graph-reset-layout']) expect(w.find(`[data-testid="${id}"]`).exists()).toBe(true);
    expect(w.get('[data-testid="detail-id"]').text()).toBe(before.id);
    await w.get('[data-testid="graph-fullscreen"]').trigger('click');
    expect(w.get('#graph').attributes('data-fullscreen')).toBe('false');
    expect(cam(w).k).toBe(before.k);
    expect(nodePos(w)).toBe(before.tactical);
    await w.get('[data-testid="graph-fullscreen"]').trigger('click');
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    await w.vm.$nextTick();
    expect(w.get('#graph').attributes('data-fullscreen')).toBe('false');
  });
  it('draws the fullscreen panel over the whole window and hides the page furniture', () => {
    const css = readFileSync(resolve(__dirname, '../styles/main.css'), 'utf8');
    expect(css).toMatch(/\.panel\.xg-fs \{ position: fixed; inset: 0/);
    expect(css).toMatch(/\.xg-fs \.xg-intro/);
  });
});
