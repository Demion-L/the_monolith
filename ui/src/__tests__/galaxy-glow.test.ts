import { mount } from '@vue/test-utils';
import { afterEach, describe, expect, it } from 'vitest';
import { nextTick } from 'vue';
import ExecutionGraphPanel from '../components/ExecutionGraphPanel.vue';
import { GALAXY_FULL, GALAXY_START, galaxyLevel } from '../graph/galaxy';
import { parseRoadmapPhases } from '../../../src/readmodel/roadmap';
import { parseStoryIndex } from '../../../src/readmodel/story-index';

function mountPanel(active: number) {
  const text = `## Phases\n\n${[1, 2, 3].map((i) => `### Phase ${i} — Title ${i}\n\n**Status:** ${i === 1 ? 'COMPLETED' : 'PLANNED'}\n`).join('\n')}\n## Current Focus\n\nActive Phase: ${active} — x\n`;
  const storyIndex = { data: parseStoryIndex('', ['1', '2', '3'], true), sources: [{ id: 'storyIndex' as const, path: 'x', status: 'available' as const, code: null }] };
  return mount(ExecutionGraphPanel, { props: { roadmapText: text, roadmap: parseRoadmapPhases(text), storyIndex }, attachTo: document.body });
}
afterEach(() => document.body.replaceChildren());

describe('Galaxy glow', () => {
  it('rises from nothing at the start threshold to full', () => {
    expect(galaxyLevel(1)).toBe(0);
    expect(galaxyLevel(GALAXY_START)).toBe(0);
    expect(galaxyLevel(0.25)).toBeCloseTo(0.5, 6);
    expect(galaxyLevel(GALAXY_FULL)).toBe(1);
    expect(galaxyLevel(0.1)).toBe(1);
  });

  it('shows halos only when zoomed out, with the first phase as the largest and the current phase marked', async () => {
    const w = mountPanel(2);
    expect(w.findAll('[data-testid="graph-halo"]')).toHaveLength(0);
    for (let i = 0; i < 10; i++) await w.get('[data-testid="graph-zoom-out"]').trigger('click');
    await nextTick();
    const halos = w.findAll('[data-testid="graph-halo"]');
    expect(halos).toHaveLength(3);
    const size = halos.map((h) => parseFloat((h.element as HTMLElement).style.width));
    expect(size[0]!).toBeGreaterThan(size[1]!);
    expect(size[1]!).toBeGreaterThan(size[2]!);
    expect(halos[0]!.classes()).toContain('xg-halo-core');
    expect(halos[1]!.classes()).toContain('xg-halo-current');
    expect(w.findAll('[data-testid="graph-halo-label"]').map((l) => l.text())).toEqual(['P1', 'P2 · CURRENT', 'P3']);
  });

  it('keeps the current colour and the core size when the first phase is the current one', async () => {
    const w = mountPanel(1);
    for (let i = 0; i < 10; i++) await w.get('[data-testid="graph-zoom-out"]').trigger('click');
    const first = w.findAll('[data-testid="graph-halo"]')[0]!;
    expect(first.classes()).toEqual(expect.arrayContaining(['xg-halo-current', 'xg-halo-first']));
  });
});
