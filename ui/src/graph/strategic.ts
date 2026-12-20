import { lifecycleTone } from '../statusTone';
import type { PhaseNode, StoryNode } from './projection';

/**
 * Strategic View (semantic zoom): a roadmap map for a zoomed-out graph.
 *
 * Pure and deterministic. It only re-arranges what the projection already decided (phase order = Roadmap document order,
 * story membership = confirmed links, statuses = the documents' own REPORTED text). It never moves a node of the
 * Tactical View, invents no relation and adds no execution-flow semantics: a Phase → Phase line is the Roadmap order,
 * not a dependency.
 *
 * Coordinates are "world" units like the Tactical View. Everything that must stay readable (labels, strokes, dots) is
 * sized in SCREEN pixels by the caller, so only the spacing between phases follows the zoom.
 */

/** Horizontal / vertical distance between neighbouring phases (world units). At 15 % that is 120 / 165 px. */
export const SP_X = 800;
export const SP_Y = 1100;
/** Zoom below which the Strategic View takes over (the cross-fade band is `FADE_LO`…`FADE_HI`). */
export const STRATEGIC_BELOW = 0.4;
export const FADE_LO = 0.36;
export const FADE_HI = 0.44;
/** Smallest zoom at which the strategic map still reads well; Fit never goes below it (it keeps the map navigable instead). */
export const READABLE_K = 0.12;
/** Screen margin around the map that Fit keeps free for labels and story dots (px). */
export const FIT_MARGIN = 84;

export interface Pt { x: number; y: number }

/** Phases per row for a viewport of this width: roughly one phase per 160 px at 20 %, between 3 and 12. */
export function columnsFor(viewportWidth: number, phaseCount: number): number {
  const fit = viewportWidth > 0 ? Math.floor(viewportWidth / (SP_X * 0.2)) : 5;
  return Math.max(1, Math.min(Math.max(3, Math.min(12, fit)), Math.max(1, phaseCount)));
}

/** Snake (boustrophedon) order: row 0 runs left → right, row 1 right → left, and so on. Centre coordinates. */
export function snakePositions(count: number, cols: number): Pt[] {
  const c = Math.max(1, cols);
  const out: Pt[] = [];
  for (let i = 0; i < count; i++) {
    const row = Math.floor(i / c);
    const col = i % c;
    out.push({ x: (row % 2 === 0 ? col : c - 1 - col) * SP_X, y: row * SP_Y });
  }
  return out;
}

export interface StrategicLayout {
  cols: number;
  /** Centre of every phase, by phase key. */
  pos: Map<string, Pt>;
  /** The not-linked stories' marker, placed after the last phase; `null` when every story is linked. */
  hub: Pt | null;
  /** Bounds of all centres (world). `null` = nothing to place. */
  bounds: { minX: number; minY: number; maxX: number; maxY: number } | null;
}

export function strategicLayout(phases: readonly PhaseNode[], hasHub: boolean, viewportWidth: number): StrategicLayout {
  const ordered = [...phases].sort((a, b) => a.index - b.index);
  const slots = ordered.length + (hasHub ? 1 : 0);
  const cols = columnsFor(viewportWidth, slots);
  const pts = snakePositions(slots, cols);
  const pos = new Map<string, Pt>();
  ordered.forEach((p, i) => pos.set(p.key, pts[i]!));
  const hub = hasHub ? pts[ordered.length]! : null;
  let bounds: StrategicLayout['bounds'] = null;
  for (const p of pts) {
    bounds = bounds === null ? { minX: p.x, minY: p.y, maxX: p.x, maxY: p.y } : { minX: Math.min(bounds.minX, p.x), minY: Math.min(bounds.minY, p.y), maxX: Math.max(bounds.maxX, p.x), maxY: Math.max(bounds.maxY, p.y) };
  }
  return { cols, pos, hub, bounds };
}

// ---- Status semantics (all REPORTED: the document's own words, never a verification) ----

export type PhaseTone = 'done' | 'current' | 'progress' | 'idle';
/** Colour class of a phase: the CURRENT pointer wins, then a recorded COMPLETED status. Position in the roadmap proves nothing. */
export function phaseTone(p: Pick<PhaseNode, 'current' | 'status'>): PhaseTone {
  if (p.current) return 'current';
  const t = lifecycleTone(p.status.value);
  return t === 'ok' ? 'done' : t === 'progress' ? 'progress' : 'idle';
}

export type DotTone = 'current' | 'ok' | 'progress' | 'planned' | 'idle';
export function storyTone(s: Pick<StoryNode, 'current' | 'status'>): DotTone {
  if (s.current) return 'current';
  const t = lifecycleTone(s.status.value);
  return t === 'ok' ? 'ok' : t === 'progress' ? 'progress' : t === 'planned' ? 'planned' : 'idle';
}

/** The "all done" tick: only when the phase has stories and every one of them states a completed status. */
export function allStoriesDone(stories: readonly Pick<StoryNode, 'status'>[]): boolean {
  return stories.length > 0 && stories.every((s) => lifecycleTone(s.status.value) === 'ok');
}

export type SegmentTone = 'done' | 'upcoming';
/**
 * A stretch of the roadmap line is "done" only when the recorded statuses say so: the phase it leaves is completed and
 * the phase it enters is completed or is the current one. Anything else is upcoming (dashed, muted).
 */
export function segmentTone(from: PhaseTone, to: PhaseTone): SegmentTone {
  return from === 'done' && (to === 'done' || to === 'current') ? 'done' : 'upcoming';
}

// ---- Screen-space geometry (px) ----

export interface Spine {
  key: string;
  from: string;
  to: string;
  d: string;
  /** Arrow at the middle of the stretch, pointing along the roadmap order. */
  arrow: { x: number; y: number; angle: number };
  tone: SegmentTone;
}

function cubicAt(p0: Pt, c1: Pt, c2: Pt, p1: Pt, t: number): { p: Pt; tan: Pt } {
  const u = 1 - t;
  const p = {
    x: u * u * u * p0.x + 3 * u * u * t * c1.x + 3 * u * t * t * c2.x + t * t * t * p1.x,
    y: u * u * u * p0.y + 3 * u * u * t * c1.y + 3 * u * t * t * c2.y + t * t * t * p1.y,
  };
  const tan = {
    x: 3 * u * u * (c1.x - p0.x) + 6 * u * t * (c2.x - c1.x) + 3 * t * t * (p1.x - c2.x),
    y: 3 * u * u * (c1.y - p0.y) + 6 * u * t * (c2.y - c1.y) + 3 * t * t * (p1.y - c2.y),
  };
  return { p, tan };
}

/**
 * One stretch of the roadmap line between two consecutive phases, in screen px.
 * Same row: a straight line between the two discs. Row change: a smooth C-shaped turn on the side where the snake turns.
 * `ra`/`rb` are the disc radii (the line stops at the border), `rowDirOfA` is +1 when a's row runs left → right.
 */
export function spineBetween(a: Pt, b: Pt, ra: number, rb: number, rowDirOfA: 1 | -1, gap = 5): Pt[] {
  const sameRow = Math.abs(a.y - b.y) < 1;
  let p0: Pt;
  let c1: Pt;
  let c2: Pt;
  let p1: Pt;
  if (sameRow) {
    const dir = Math.sign(b.x - a.x) || 1;
    p0 = { x: a.x + dir * (ra + gap), y: a.y };
    p1 = { x: b.x - dir * (rb + gap), y: b.y };
    c1 = { x: p0.x + (p1.x - p0.x) / 3, y: p0.y };
    c2 = { x: p0.x + (2 * (p1.x - p0.x)) / 3, y: p0.y };
  } else if (Math.abs(a.x - b.x) < 1 && Math.abs(a.y - b.y) > 0) {
    // The snake turns: leave on the outer side of `a`, come back on the outer side of `b`.
    const s = rowDirOfA;
    const bulge = Math.min(90, Math.max(26, Math.abs(b.y - a.y) * 0.3));
    p0 = { x: a.x + s * (ra + gap), y: a.y };
    p1 = { x: b.x + s * (rb + gap), y: b.y };
    c1 = { x: p0.x + s * bulge, y: p0.y };
    c2 = { x: p1.x + s * bulge, y: p1.y };
  } else {
    p0 = { x: a.x, y: a.y };
    p1 = { x: b.x, y: b.y };
    c1 = p0;
    c2 = p1;
  }
  return [p0, c1, c2, p1];
}

export function spineFor(key: string, from: string, to: string, pts: Pt[], tone: SegmentTone): Spine {
  const [p0, c1, c2, p1] = pts as [Pt, Pt, Pt, Pt];
  const mid = cubicAt(p0, c1, c2, p1, 0.5);
  return {
    key, from, to, tone,
    d: `M ${p0.x} ${p0.y} C ${c1.x} ${c1.y} ${c2.x} ${c2.y} ${p1.x} ${p1.y}`,
    arrow: { x: mid.p.x, y: mid.p.y, angle: (Math.atan2(mid.tan.y, mid.tan.x) * 180) / Math.PI },
  };
}

/** Direction of the row that phase slot `i` sits in: +1 = left → right. */
export function rowDirection(index: number, cols: number): 1 | -1 {
  return Math.floor(index / Math.max(1, cols)) % 2 === 0 ? 1 : -1;
}

/**
 * Offsets (px, relative to the disc centre) of `n` story dots: a fan above the disc, ring after ring. One dot per story,
 * none dropped; a busy phase simply grows more rings. Deterministic and independent of the zoom.
 */
export function dotOffsets(n: number, r0: number, step = 13): Pt[] {
  const out: Pt[] = [];
  const A0 = (-152 * Math.PI) / 180;
  const A1 = (-28 * Math.PI) / 180;
  let left = n;
  let ring = 0;
  while (left > 0) {
    const r = r0 + ring * step;
    const cap = Math.max(1, Math.floor(((A1 - A0) * r) / step) + 1);
    const m = Math.min(left, cap);
    for (let i = 0; i < m; i++) {
      // A single dot sits straight above; several are spread evenly over the fan.
      const a = m === 1 ? -Math.PI / 2 : A0 + ((A1 - A0) * i) / (m - 1);
      out.push({ x: r * Math.cos(a), y: r * Math.sin(a) });
    }
    left -= m;
    ring++;
  }
  return out;
}

/** The label inside a disc: numeric ids read "P7", anything else is shown as stated (shortened). */
export function phaseShortLabel(id: string | null, index: number): string {
  if (id === null) return `#${index + 1}`;
  const t = id.trim();
  if (/^\d+(\.\d+)?$/.test(t)) return `P${t}`;
  return t.length > 5 ? `${t.slice(0, 4)}…` : t;
}

export function smoothstep(lo: number, hi: number, v: number): number {
  const t = Math.min(1, Math.max(0, (v - lo) / (hi - lo)));
  return t * t * (3 - 2 * t);
}
/** 0 = fully tactical, 1 = fully strategic, with a cross-fade band in between. */
export function strategicMix(k: number): number {
  return 1 - smoothstep(FADE_LO, FADE_HI, k);
}
/** Visual size factor of strategic glyphs: grows slowly with the spacing, never below readable. */
export function glyphScale(k: number): number {
  return Math.min(1.4, Math.max(0.9, (SP_X * k) / 150));
}
