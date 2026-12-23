import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { mount } from '@vue/test-utils';
import type { VueWrapper } from '@vue/test-utils';
import { afterEach, describe, expect, it } from 'vitest';
import ExecutionGraphPanel from '../components/ExecutionGraphPanel.vue';
import { SKY_LIMIT, skyOffset } from '../graph/sky';
import { parseRoadmapPhases } from '../../../src/readmodel/roadmap';
import { parseStoryIndex } from '../../../src/readmodel/story-index';

const css = (p: string): string => readFileSync(resolve(__dirname, '../styles', p), 'utf8');
function mountPanel() {
  const text = '## Phases\n\n### Phase 1 — One\n\n**Status:** COMPLETED\n';
  const storyIndex = { data: parseStoryIndex('', ['1'], true), sources: [{ id: 'storyIndex' as const, path: 'x', status: 'available' as const, code: null }] };
  return mount(ExecutionGraphPanel, { props: { roadmapText: text, roadmap: parseRoadmapPhases(text), storyIndex }, attachTo: document.body });
}
const shift = (w: VueWrapper): string => (w.get('[data-testid="graph-sky"]').element as HTMLElement).style.getPropertyValue('--sky-x');
afterEach(() => document.body.replaceChildren());

describe('Deep space sky', () => {
  it('follows at about a tenth and never past the layer margin', () => {
    expect(skyOffset(0)).toBe(0);
    expect(skyOffset(100)).toBeCloseTo(10, 0);
    expect(skyOffset(1e9)).toBeLessThanOrEqual(SKY_LIMIT);
    expect(skyOffset(-1e9)).toBeGreaterThanOrEqual(-SKY_LIMIT);
    expect(css('main.css')).toContain(`.xg-sky { display: none; position: absolute; inset: -${SKY_LIMIT}px;`);
  });

  it('moves with panning, not with zooming', async () => {
    const w = mountPanel();
    await w.get('[data-testid="graph-zoom-out"]').trigger('click');
    expect(shift(w)).toBe('0px');
    await w.get('[data-testid="graph-viewport"]').trigger('keydown', { key: 'ArrowLeft' });
    expect(parseFloat(shift(w))).toBeCloseTo(6, 1);
  });

  it('is a local picture in Cosmic Glass only, and still for reduced motion', () => {
    expect(css('skins/cosmic-glass.css')).toMatch(/\.xg-sky \{\s*display: block;\s*background: url\('\.\.\/\.\.\/assets\/deep-space-sky\.webp'\) center \/ cover no-repeat;/);
    expect(css('main.css')).not.toContain('deep-space-sky');
    expect(css('main.css')).toMatch(/prefers-reduced-motion: reduce\) \{ \.xg-sky \{ transform: none; \}/);
  });
});
