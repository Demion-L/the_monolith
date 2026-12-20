import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { mount } from '@vue/test-utils';
import type { VueWrapper } from '@vue/test-utils';
import { afterEach, describe, expect, it } from 'vitest';
import { nextTick } from 'vue';
import ExecutionGraphPanel from '../components/ExecutionGraphPanel.vue';
import {
  FADE_HI, FADE_LO, SP_X, SP_Y, allStoriesDone, columnsFor, dotOffsets, glyphScale, phaseShortLabel, phaseTone, rowDirection, segmentTone,
  snakePositions, spineBetween, strategicLayout, strategicMix,
} from '../graph/strategic';
import type { PhaseNode } from '../graph/projection';
import { parseRoadmapPhases } from '../../../src/readmodel/roadmap';
import { parseStoryIndex } from '../../../src/readmodel/story-index';
import type { Section, StructuredStoryIndexView } from '../../../src/readmodel/types';

// Strategic View (semantic zoom): pure geometry / status semantics, and the panel's behaviour around the threshold.

describe('Snake layout', () => {
  it('runs the first row left → right and the next right → left, one slot per phase, never overlapping', () => {
    const pts = snakePositions(12, 5);
    expect(pts).toHaveLength(12);
    expect(pts.slice(0, 5).map((p) => p.x)).toEqual([0, SP_X, 2 * SP_X, 3 * SP_X, 4 * SP_X]);
    expect(pts.slice(5, 10).map((p) => p.x)).toEqual([4 * SP_X, 3 * SP_X, 2 * SP_X, SP_X, 0]);
    expect(pts[10]).toEqual({ x: 0, y: 2 * SP_Y });
    expect(new Set(pts.map((p) => `${p.x},${p.y}`)).size).toBe(12);
    expect([rowDirection(0, 5), rowDirection(5, 5), rowDirection(10, 5)]).toEqual([1, -1, 1]);
  });

  it('adapts the phases per row to the viewport width and never exceeds the number of slots', () => {
    expect(columnsFor(0, 15)).toBe(5);
    expect(columnsFor(320, 15)).toBe(3);
    expect(columnsFor(900, 15)).toBeGreaterThanOrEqual(5);
    expect(columnsFor(3000, 15)).toBe(12);
    expect(columnsFor(3000, 2)).toBe(2);
    expect(columnsFor(900, 0)).toBe(1);
  });

  it('is deterministic and gives the not-linked marker its own slot after the last phase', () => {
    const phases = [0, 1, 2].map((i) => ({ key: `p${i}`, index: i }) as PhaseNode);
    const a = strategicLayout(phases, true, 1000);
    const b = strategicLayout(phases, true, 1000);
    expect([...a.pos]).toEqual([...b.pos]);
    expect(a.hub).not.toBeNull();
    expect(strategicLayout(phases, false, 1000).hub).toBeNull();
    const all = [...a.pos.values(), a.hub!];
    expect(new Set(all.map((p) => `${p.x},${p.y}`)).size).toBe(4);
  });
});

describe('Status semantics (recorded statuses, never position)', () => {
  const st = (value: string | null) => ({ value, recognized: true });
  it('colours a phase by the CURRENT pointer first, then by a recorded COMPLETED status', () => {
    expect(phaseTone({ current: true, status: st('COMPLETED') })).toBe('current');
    expect(phaseTone({ current: false, status: st('COMPLETED (finalized)') })).toBe('done');
    expect(phaseTone({ current: false, status: st('IN PROGRESS') })).toBe('progress');
    expect(phaseTone({ current: false, status: st('PLANNED') })).toBe('idle');
    expect(phaseTone({ current: false, status: st(null) })).toBe('idle');
  });
  it('marks a stretch done only when the recorded statuses say so', () => {
    expect(segmentTone('done', 'done')).toBe('done');
    expect(segmentTone('done', 'current')).toBe('done');
    expect(segmentTone('current', 'idle')).toBe('upcoming');
    expect(segmentTone('idle', 'done')).toBe('upcoming'); // a completed phase after an unfinished one proves nothing about the stretch before it
    expect(segmentTone('idle', 'idle')).toBe('upcoming');
  });
  it('shows the all-done tick only for a non-empty phase whose every story states a completed status', () => {
    const s = (v: string | null) => ({ status: { value: v, recognized: true } });
    expect(allStoriesDone([])).toBe(false);
    expect(allStoriesDone([s('COMPLETED'), s('COMPLETED')])).toBe(true);
    expect(allStoriesDone([s('COMPLETED'), s('IN PROGRESS')])).toBe(false);
    expect(allStoriesDone([s('COMPLETED'), s(null)])).toBe(false);
  });
});

describe('Story dots and spine geometry', () => {
  it('places exactly one dot per story, none on top of another, above the disc', () => {
    for (const n of [0, 1, 2, 7, 25, 60]) {
      const d = dotOffsets(n, 40);
      expect(d).toHaveLength(n);
      for (let i = 0; i < n; i++) {
        expect(d[i]!.y).toBeLessThan(0);
        for (let j = i + 1; j < n; j++) expect(Math.hypot(d[i]!.x - d[j]!.x, d[i]!.y - d[j]!.y)).toBeGreaterThan(5);
      }
    }
  });
  it('draws a straight stretch inside a row and a C-shaped turn on the outer side where the snake turns', () => {
    const row = spineBetween({ x: 0, y: 0 }, { x: 100, y: 0 }, 20, 20, 1);
    expect(row[0]!.x).toBeGreaterThan(20);
    expect(row[3]!.x).toBeLessThan(80);
    expect(row.every((p) => p.y === 0)).toBe(true);
    const turn = spineBetween({ x: 400, y: 0 }, { x: 400, y: 150 }, 20, 20, 1);
    expect(turn[0]!.x).toBeGreaterThan(400);
    expect(turn[3]!.x).toBeGreaterThan(400);
    expect(turn[1]!.x).toBeGreaterThan(turn[0]!.x);
    const back = spineBetween({ x: 0, y: 150 }, { x: 0, y: 300 }, 20, 20, -1);
    expect(back[0]!.x).toBeLessThan(0);
  });
  it('labels numeric ids as P<n> and keeps other ids as stated', () => {
    expect(phaseShortLabel('7', 6)).toBe('P7');
    expect(phaseShortLabel('A', 0)).toBe('A');
    expect(phaseShortLabel(null, 3)).toBe('#4');
    expect(phaseShortLabel('LONGERNAME', 0)).toBe('LONG…');
  });
});

describe('Semantic zoom thresholds', () => {
  it('cross-fades between the two views and never leaves a gap or a double image', () => {
    expect(strategicMix(0.1)).toBe(1);
    expect(strategicMix(FADE_LO)).toBe(1);
    expect(strategicMix(FADE_HI)).toBe(0);
    expect(strategicMix(1)).toBe(0);
    let prev = 1;
    for (let k = FADE_LO; k <= FADE_HI; k += 0.005) {
      const m = strategicMix(k);
      expect(m).toBeLessThanOrEqual(prev + 1e-12);
      prev = m;
    }
  });
  it('keeps glyphs at a readable size across the zoom range', () => {
    for (const k of [0.1, 0.15, 0.2, 0.5]) {
      const g = glyphScale(k);
      expect(g).toBeGreaterThanOrEqual(0.9);
      expect(g).toBeLessThanOrEqual(1.4);
    }
  });
});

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
const mode = (w: VueWrapper) => w.get('[data-testid="graph-mode"]').attributes('data-mode');
async function wheelTo(w: VueWrapper, target: number) {
  const dy = -Math.log(target / cam(w).k) / 0.0015;
  w.get('[data-testid="graph-viewport"]').element.dispatchEvent(new WheelEvent('wheel', { bubbles: true, cancelable: true, ctrlKey: true, deltaY: dy, clientX: 450, clientY: 300 }));
  await nextTick();
}
async function sizeViewport(w: VueWrapper, width: number, height: number) {
  await new Promise((r) => setTimeout(r, 0));
  const el = w.get('[data-testid="graph-viewport"]').element;
  Object.defineProperty(el, 'clientWidth', { value: width, configurable: true });
  Object.defineProperty(el, 'clientHeight', { value: height, configurable: true });
}
const nodePos = (w: VueWrapper) => w.findAll('.xg-node').map((n) => `${(n.element as HTMLElement).style.left},${(n.element as HTMLElement).style.top}`).join('|');

describe('Tactical layout: a galaxy spiral in Roadmap order, quiet story lines', () => {
  const centres = (w: ReturnType<typeof mountSpec>): { x: number; y: number }[] =>
    w.findAll('[data-testid="graph-phase"]').map((n) => {
      const st = (n.element as HTMLElement).style;
      return { x: parseFloat(st.left) + parseFloat(st.width) / 2, y: parseFloat(st.top) + parseFloat(st.height) / 2 };
    });

  it('winds the phases outward from the centre in Roadmap order, without overlapping, deterministically', () => {
    const a = centres(mountSpec(bigSpec().phases, 7));
    const b = centres(mountSpec(bigSpec().phases, 7));
    expect(a).toEqual(b);
    expect(a).toHaveLength(15);
    const r = a.map((p) => Math.hypot(p.x - a[0]!.x, p.y - a[0]!.y));
    expect(r[0]).toBe(0);
    expect(r[14]!).toBeGreaterThan(r[3]!);
    for (let i = 0; i < a.length; i++) for (let j = i + 1; j < a.length; j++) expect(Math.hypot(a[i]!.x - a[j]!.x, a[i]!.y - a[j]!.y)).toBeGreaterThan(270);
  });

  it('keeps story → phase lines quiet until a node is hovered, and lights only its own lines', async () => {
    const w = mountSpec(bigSpec().phases, 7);
    expect(w.findAll('[data-testid="graph-edge"].xg-edge-hot')).toHaveLength(0);
    await w.findAll('[data-testid="graph-phase"]')[2]!.trigger('pointerenter');
    const hot = w.findAll('[data-testid="graph-edge"].xg-edge-hot');
    expect(hot.length).toBeGreaterThan(0);
    expect(hot.length).toBeLessThan(w.findAll('[data-testid="graph-edge"]').length);
    await w.findAll('[data-testid="graph-phase"]')[2]!.trigger('pointerleave');
    expect(w.findAll('[data-testid="graph-edge"].xg-edge-hot')).toHaveLength(0);
  });

  it('draws the Roadmap spine thinner than the old 3.4 px and without a double glow', () => {
    const css = readFileSync(resolve(__dirname, '../styles/main.css'), 'utf8');
    const rule = css.split('\n').find((l) => l.startsWith('.xg-seq-edge {'))!;
    expect(parseFloat(/stroke-width:\s*([\d.]+)/.exec(rule)![1]!)).toBeLessThanOrEqual(2);
    expect((rule.match(/drop-shadow/g) ?? []).length).toBe(1);
  });
});

describe('Panel: Tactical ↔ Strategic', () => {
  it('opens Tactical, switches to Strategic below 55 % and back, with the cross-fade opacities', async () => {
    const w = mountSpec(bigSpec().phases, 7);
    expect(mode(w)).toBe('tactical');
    await wheelTo(w, 0.7);
    expect(mode(w)).toBe('tactical');
    await wheelTo(w, 0.52);
    expect(mode(w)).toBe('strategic');
    await wheelTo(w, 0.15);
    expect(mode(w)).toBe('strategic');
    const world = (w.get('.xg-world').element as HTMLElement).style;
    const layer = (w.get('[data-testid="strategic-layer"]').element as HTMLElement).style;
    expect([world.visibility, layer.visibility, layer.opacity]).toEqual(['hidden', 'visible', '1']);
    await wheelTo(w, 1);
    expect(mode(w)).toBe('tactical');
    expect((w.get('[data-testid="strategic-layer"]').element as HTMLElement).style.visibility).toBe('hidden');
  });

  it('shows every phase and one dot per story (67+), with the real counts, on a 15-phase project', async () => {
    const { phases, total } = bigSpec();
    expect(total).toBeGreaterThanOrEqual(60);
    const w = mountSpec(phases, 7, { ids: ['CUR-1'] }, { unmatched: 3 });
    await wheelTo(w, 0.15);
    expect(w.findAll('[data-testid="strategic-phase"]')).toHaveLength(15);
    // 67 linked + 3 unmatched + the current story outside the index: nothing is lost.
    expect(w.findAll('[data-testid="strategic-dot"]')).toHaveLength(total + 3 + 1);
    expect(w.findAll('[data-testid="strategic-count"]').map((c) => c.attributes('data-count'))).toEqual(phases.map((p) => String(p.stories.length)));
    expect(w.get('[data-testid="strategic-hub-count"]').text()).toBe('4 not linked');
    expect(w.findAll('[data-testid="strategic-phase"]').map((p) => p.attributes('data-tone')).slice(5, 9)).toEqual(['done', 'current', 'idle', 'idle']);
  });

  it('marks the tick only on phases whose stories are all completed, and CURRENT exactly once', async () => {
    const w = mountSpec([{ status: C, stories: [C, C] }, { status: C, stories: [C, 'IN PROGRESS'] }, { status: 'IN PROGRESS', stories: ['PLANNED'] }, { status: 'PLANNED', stories: [] }], 3);
    await wheelTo(w, 0.2);
    const done = w.findAll('[data-testid="strategic-phase"]').map((p) => p.find('[data-testid="strategic-done"]').exists());
    expect(done).toEqual([true, false, false, false]);
    expect(w.findAll('[data-testid="strategic-current"]')).toHaveLength(1);
    expect(w.findAll('[data-testid="strategic-phase"]')[2]!.find('[data-testid="strategic-current"]').exists()).toBe(true);
  });

  it('draws the roadmap line from recorded statuses only: solid for completed stretches, dashed for the rest, in document order', async () => {
    // Phase 3 is completed but phase 2 is not: the stretch 2→3 must not look done just because it lies before the current phase.
    const w = mountSpec([{ status: C, stories: [] }, { status: 'PLANNED', stories: [] }, { status: C, stories: [] }, { status: 'IN PROGRESS', stories: [] }], 4);
    await wheelTo(w, 0.2);
    const segs = w.findAll('[data-testid="strategic-segment"]');
    expect(segs.map((s) => s.attributes('data-tone'))).toEqual(['upcoming', 'upcoming', 'done']);
    expect(new Set(segs.map((s) => s.attributes('data-from'))).size).toBe(3);
    const keys = w.findAll('[data-testid="strategic-phase"]').map((p) => p.attributes('data-key'));
    expect(segs.map((s) => [keys.indexOf(s.attributes('data-from')!), keys.indexOf(s.attributes('data-to')!)])).toEqual([[0, 1], [1, 2], [2, 3]]);
    // The legend keeps the semantics: Roadmap order, not a dependency; statuses are REPORTED.
    const legend = w.get('[data-testid="graph-legend"]').text();
    expect(legend).toContain('not a dependency');
    expect(legend).toContain('REPORTED');
    // No execution-flow effect in the strategic layer.
    const layer = w.get('[data-testid="strategic-layer"]').element;
    for (const tag of ['animateMotion', 'animate', 'animateTransform', 'set']) expect(layer.getElementsByTagName(tag).length).toBe(0);
    const css = readFileSync(resolve(__dirname, '../styles/main.css'), 'utf8');
    expect(css).not.toMatch(/\.sg-line[^{]*\{[^}]*animation/);
  });

  it('draws no roadmap line when the roadmap was not read completely, but still shows the phases', async () => {
    const b = build([{ status: C, stories: [C] }, { status: 'PLANNED', stories: [] }], 2);
    const w = mount(ExecutionGraphPanel, { props: { roadmapText: b.text, roadmap: { ...b.roadmap, state: 'partial' }, storyIndex: b.storyIndex }, attachTo: document.body });
    await wheelTo(w, 0.2);
    expect(w.findAll('[data-testid="strategic-phase"]')).toHaveLength(2);
    expect(w.findAll('[data-testid="strategic-segment"]')).toHaveLength(0);
  });

  it('leaves the user\'s Tactical layout untouched through a round trip', async () => {
    const w = mountSpec(bigSpec().phases, 7);
    const untouched = nodePos(w);
    const n = w.findAll('[data-testid="graph-story"]')[0]!;
    await n.trigger('pointerdown', { clientX: 300, clientY: 300, button: 0, pointerId: 1 });
    await n.trigger('pointermove', { clientX: 380, clientY: 340, pointerId: 1 });
    await n.trigger('pointerup', { clientX: 380, clientY: 340, pointerId: 1 });
    const before = nodePos(w);
    expect(before).not.toBe(untouched); // the drag really moved the node
    await wheelTo(w, 0.12);
    await w.get('[data-testid="graph-fit"]').trigger('click');
    await wheelTo(w, 1);
    expect(nodePos(w)).toBe(before);
  });

  it('selects a phase or a story from the strategic map and shows the existing details', async () => {
    const w = mountSpec(bigSpec().phases, 7);
    await wheelTo(w, 0.2);
    await w.findAll('[data-testid="strategic-phase"] .sg-hit')[0]!.trigger('click');
    expect(w.get('[data-testid="detail-id"]').text()).toBe('1');
    const dot = w.findAll('[data-testid="strategic-dot"]')[0]!;
    await dot.element.parentElement!.querySelector('.sg-hit')!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    await w.vm.$nextTick();
    expect(w.get('[data-testid="detail-provenance"]').text()).toContain('REPORTED');
    expect(w.get('[data-testid="detail-phase"]').text()).toContain('Phase 1');
  });

  it('tells the mode apart in the toolbar and allows 10 %', async () => {
    const w = mountSpec(bigSpec().phases, 7);
    await wheelTo(w, 0.01);
    expect(cam(w).k).toBeCloseTo(0.1, 6);
    expect(w.get('[data-testid="graph-zoom"]').text()).toBe('10%');
    expect(w.get('[data-testid="graph-mode"]').text()).toBe('Strategic');
  });
});

describe('Panel: Fit to view', () => {
  it('fits a small project in full detail (Tactical)', async () => {
    const w = mountSpec([{ status: C, stories: [C] }, { status: 'IN PROGRESS', stories: [] }], 2);
    await sizeViewport(w, 900, 600);
    await wheelTo(w, 0.2);
    await w.get('[data-testid="graph-fit"]').trigger('click');
    expect(mode(w)).toBe('tactical');
  });

  it('gives a large project the readable roadmap map instead of a shrunken detailed graph, within the viewport', async () => {
    const w = mountSpec(bigSpec().phases, 7);
    await sizeViewport(w, 1000, 600);
    await w.get('[data-testid="graph-fit"]').trigger('click');
    expect(mode(w)).toBe('strategic');
    const { k } = cam(w);
    expect(k).toBeGreaterThanOrEqual(0.12);
    expect(k).toBeLessThan(0.5);
    expect(w.findAll('[data-testid="strategic-phase"]')).toHaveLength(15);
  });

  it('with a map too large for one readable screen, keeps a readable zoom instead of shrinking further', async () => {
    const many = Array.from({ length: 60 }, (_, i) => ({ status: i < 20 ? C : 'PLANNED', stories: [C] }));
    const w = mountSpec(many, 21);
    await sizeViewport(w, 700, 400);
    await w.get('[data-testid="graph-fit"]').trigger('click');
    expect(mode(w)).toBe('strategic');
    expect(cam(w).k).toBeGreaterThanOrEqual(0.12 - 1e-9);
  });
});

describe('Panel: Fullscreen', () => {
  it('toggles the fullscreen layout, keeps zoom, selection and node positions, and leaves with the button or Escape', async () => {
    const w = mountSpec(bigSpec().phases, 7);
    await wheelTo(w, 0.2);
    await w.findAll('[data-testid="strategic-phase"] .sg-hit')[2]!.trigger('click');
    const before = { k: cam(w).k, tactical: nodePos(w), id: w.get('[data-testid="detail-id"]').text() };
    await w.get('[data-testid="graph-fullscreen"]').trigger('click');
    expect(w.get('#graph').attributes('data-fullscreen')).toBe('true');
    expect(w.get('#graph').classes()).toContain('xg-fs');
    expect(w.get('[data-testid="graph-fullscreen"]').text()).toBe('Exit fullscreen');
    // the graph controls stay available inside fullscreen
    for (const id of ['graph-zoom-in', 'graph-zoom-out', 'graph-fit', 'graph-reset-layout']) expect(w.find(`[data-testid="${id}"]`).exists()).toBe(true);
    expect(w.get('[data-testid="detail-id"]').text()).toBe(before.id);
    await w.get('[data-testid="graph-fullscreen"]').trigger('click');
    expect(w.get('#graph').attributes('data-fullscreen')).toBe('false');
    expect(cam(w).k).toBe(before.k);
    expect(nodePos(w)).toBe(before.tactical);
    // Escape leaves the overlay form too
    await w.get('[data-testid="graph-fullscreen"]').trigger('click');
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    await w.vm.$nextTick();
    expect(w.get('#graph').attributes('data-fullscreen')).toBe('false');
  });
});

describe('Styles', () => {
  const css = readFileSync(resolve(__dirname, '../styles/main.css'), 'utf8');
  it('stops the beacon pulse and the cross-fade under prefers-reduced-motion', () => {
    const block = css.slice(css.indexOf('/* Strategic View'));
    const rm = block.slice(block.indexOf('@media (prefers-reduced-motion: reduce)'));
    expect(rm).toMatch(/\.sg-beacon-glow, \.sg-ring \{ animation: none/);
    expect(rm).toMatch(/\.xg-strategic \{ transition: none/);
  });
  it('keeps the strategic layer out of the pointer path unless it is the active view', () => {
    expect(css).toMatch(/\.xg-strategic \{[^}]*pointer-events: none/);
    expect(css).toMatch(/\.sg-active \.sg-hit \{ pointer-events: all/);
  });
  it('draws the fullscreen panel over the whole window and hides the page furniture', () => {
    expect(css).toMatch(/\.panel\.xg-fs \{ position: fixed; inset: 0/);
    expect(css).toMatch(/\.xg-fs \.xg-intro/);
  });
});
