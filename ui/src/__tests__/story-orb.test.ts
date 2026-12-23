import { describe, expect, it } from 'vitest';
import { PHASE_R, layoutGraph } from '../graph/layout';
import { ORB_REACH, idFontPx, orbEdgeDiameter } from '../graph/orb';
import { UNLINKED_LABELS, projectExecutionGraph } from '../graph/projection';
import { parseRoadmapPhases } from '../../../src/readmodel/roadmap';
import { parseStoryIndex } from '../../../src/readmodel/story-index';

describe('Story node', () => {
  it('swells on hover without reaching its phase', () => {
    const text = '## Phases\n\n### Phase 1 — One\n\n**Status:** COMPLETED\n';
    const idx = `## Phase 1 — N\n\n${[1, 2, 3, 4, 5].map((i) => `### S-${i} — s\n\n**Status:** COMPLETED\n`).join('\n')}`;
    const storyIndex = { data: parseStoryIndex(idx, ['1'], true), sources: [{ id: 'storyIndex' as const, path: 'x', status: 'available' as const, code: null }] };
    const g = projectExecutionGraph({ roadmapText: text, roadmap: parseRoadmapPhases(text), storyIndex, story: undefined });
    const l = layoutGraph(g, (r) => UNLINKED_LABELS[r]);
    const star = l.pos.get(g.phases[0]!.key)!;
    for (const s of g.stories) {
      const p = l.pos.get(s.key)!;
      expect(Math.hypot(p.x - star.x, p.y - star.y) - PHASE_R - ORB_REACH).toBeGreaterThanOrEqual(30);
    }
  });

  it.each([[1], [5], [7], [8], [30], [3, 0, 9, 14]])('never collides when swollen: phase, rim, neighbours (%j stories)', (...counts: number[]) => {
    const text = `## Phases\n\n${counts.map((_, i) => `### Phase ${i + 1} — P\n\n**Status:** COMPLETED\n`).join('\n')}`;
    const idx = counts.map((n, i) => `## Phase ${i + 1} — N\n\n${Array.from({ length: n }, (_, k) => `### S-${i}-${k} — s\n\n**Status:** COMPLETED\n`).join('\n')}`).join('\n');
    const storyIndex = { data: parseStoryIndex(idx, counts.map((_, i) => String(i + 1)), true), sources: [{ id: 'storyIndex' as const, path: 'x', status: 'available' as const, code: null }] };
    const g = projectExecutionGraph({ roadmapText: text, roadmap: parseRoadmapPhases(text), storyIndex, story: undefined });
    const l = layoutGraph(g, (r) => UNLINKED_LABELS[r]);
    for (const phase of g.phases) {
      const n = l.nebulae.get(phase.key)!;
      for (const key of phase.storyKeys) {
        const p = l.pos.get(key)!;
        const d = Math.hypot(p.x - n.x, p.y - n.y);
        expect(d - ORB_REACH).toBeGreaterThan(PHASE_R);
        expect(d + ORB_REACH).toBeLessThan(n.r);
        for (const other of phase.storyKeys) {
          if (other === key) continue;
          const q = l.pos.get(other)!;
          expect(Math.hypot(p.x - q.x, p.y - q.y)).toBeGreaterThan(ORB_REACH + orbEdgeDiameter(false) / 2);
        }
      }
    }
  });

  it('meets lines at its outer ring in both states, and shrinks long ids to fit', () => {
    expect(orbEdgeDiameter(false)).toBe(150);
    expect(orbEdgeDiameter(true)).toBe(243);
    expect(idFontPx(3)).toBeCloseTo(21.1, 1);
    expect(idFontPx(18)).toBeLessThan(10);
  });
});
