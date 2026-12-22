import type { DevelopmentHistory, HistoryEventView, HistoryMissionView, Mission, Section, StructuredRoadmapView } from './types/dashboard';
import { leadingStatus, lifecycleTone } from './statusTone';

/**
 * Presentation helpers for the Project Overview. Pure and deterministic: every value comes from a record Core
 * already returned. Nothing is parsed from free text, no status is derived, nothing is invented. Where a source
 * is silent the helper returns `null` / an explicit "not reported" so the page can say so.
 */

// ---- Relative time (computed in the browser from a recorded timestamp; the ISO value stays the source) ----

const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

/** `2 h ago`, `yesterday`, … ; `null` when the timestamp is not a valid date (the caller then shows only the ISO text). */
export function relativeTime(iso: string | null, now: number): string | null {
  if (iso === null) return null;
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return null;
  const d = now - t;
  if (d < -MIN) return 'in the future'; // clock skew: say so instead of "-3 min ago"
  if (d < MIN) return 'just now';
  if (d < HOUR) return `${Math.floor(d / MIN)} min ago`;
  if (d < DAY) return `${Math.floor(d / HOUR)} h ago`;
  // Calendar days in the viewer's zone, so "yesterday" means the previous local date.
  const days = Math.round((startOfDay(now) - startOfDay(t)) / DAY);
  if (days <= 1) return 'yesterday';
  if (days < 30) return `${days} days ago`;
  return `${Math.floor(days / 30)} mo ago`;
}
function startOfDay(ms: number): number {
  const d = new Date(ms);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

// ---- Active mission ----

export interface ActiveMissionView {
  id: string;
  /** The full recorded title. Mission records carry no short-title field, so nothing shorter is invented. */
  title: string | null;
  /** `Mission.system` verbatim (e.g. `implementation`), when the history carries it. */
  system: string | null;
  updatedAt: string | null;
  worktree: string | null;
  branch: string | null;
  /** The recorded owner agent (`cli`, `claude-code`, …). */
  via: string | null;
  storyId: string | null;
  checkpoint: LatestCheckpoint | null;
}
export interface LatestCheckpoint {
  id: string;
  at: string;
  summary: string;
  /** Pointed at by `recent` events or the mission's list; never guessed. */
  source: 'recent' | 'mission';
}

/**
 * The last checkpoint of one mission. `recent` (newest first) is authoritative; the mission's own list (oldest first,
 * bounded) is used only when it is complete, because a truncated list does not say which end was kept.
 */
export function latestCheckpoint(missionId: string, hm: HistoryMissionView | undefined, recent: HistoryEventView[]): LatestCheckpoint | null {
  const ev = recent.find((e) => e.kind === 'checkpoint' && e.missionId === missionId && e.checkpointId !== null);
  if (ev !== undefined && ev.checkpointId !== null) {
    return { id: ev.checkpointId, at: ev.at, summary: ev.summary ?? '', source: 'recent' };
  }
  if (hm !== undefined && !hm.checkpointsTruncated && hm.checkpoints.length > 0) {
    const c = hm.checkpoints[hm.checkpoints.length - 1]!;
    return { id: c.id, at: c.createdAt, summary: c.summary, source: 'mission' };
  }
  return null;
}

export function activeMissionViews(missions: Mission[] | null | undefined, history: Section<DevelopmentHistory> | undefined): ActiveMissionView[] {
  const recent = history?.data?.recent ?? [];
  const byId = new Map((history?.data?.missions ?? []).map((m) => [m.id, m]));
  const active = (missions ?? []).filter((m) => m.status === 'in_progress');
  // Missions the live list does not carry but the history marks in progress are still active records.
  const known = new Set(active.map((m) => m.id));
  const fromHistory = (history?.data?.missions ?? []).filter((m) => m.status === 'in_progress' && !known.has(m.id));
  const rows: Array<{ id: string; title: string | null; updatedAt: string | null }> = [
    ...active.map((m) => ({ id: m.id, title: m.title, updatedAt: m.updatedAt })),
    ...fromHistory.map((m) => ({ id: m.id, title: m.title, updatedAt: m.updatedAt })),
  ];
  return rows.map((r) => {
    const hm = byId.get(r.id);
    return {
      id: r.id,
      title: r.title,
      system: hm?.system ?? null,
      updatedAt: r.updatedAt ?? hm?.updatedAt ?? null,
      worktree: hm?.owner?.worktree ?? null,
      branch: hm?.owner?.branch ?? null,
      via: hm?.owner?.agent ?? null,
      storyId: hm?.storyId ?? null,
      checkpoint: latestCheckpoint(r.id, hm, recent),
    };
  });
}

// ---- Phase strip ----

export type PhaseTone = 'done' | 'current' | 'next' | 'other';
export interface PhaseNode {
  key: string;
  id: string;
  title: string | null;
  tone: PhaseTone;
  /** The status text exactly as the roadmap states it (REPORTED), or null. */
  status: string | null;
  statusWord: string;
  /** Roadmap phases carry no date field; the caption says so rather than leaving a gap. */
  date: string | null;
}
export interface PhaseStrip {
  nodes: PhaseNode[];
  before: number;
  after: number;
  total: number;
}

const WINDOW_BEFORE = 1;
const WINDOW_AFTER = 2;

/** Only phases the roadmap lists; a window around the current (or last completed) one. Nothing is built that is not there. */
export function phaseStrip(r: StructuredRoadmapView | undefined): PhaseStrip | null {
  if (r === undefined || r.state === 'error' || r.state === 'unrecognized' || r.phases.length === 0) return null;
  const activeId = r.activePhase.kind === 'phase' ? r.activePhase.id : null;
  const all = r.phases.map((p, i): PhaseNode => {
    const tone = lifecycleTone(p.status.value);
    const isCurrent = activeId !== null && p.id === activeId;
    return {
      key: `${p.id ?? 'noid'}-${i}`,
      id: p.id === null ? 'Phase' : p.id,
      title: p.title,
      tone: isCurrent ? 'current' : tone === 'ok' ? 'done' : tone === 'planned' || tone === 'progress' ? 'next' : 'other',
      status: p.status.value,
      statusWord: leadingStatus(p.status.value) ?? 'status not stated',
      date: null,
    };
  });
  let anchor = all.findIndex((n) => n.tone === 'current');
  if (anchor < 0) {
    for (let i = all.length - 1; i >= 0; i--) if (all[i]!.tone === 'done') { anchor = i; break; }
  }
  if (anchor < 0) anchor = 0;
  const from = Math.max(0, anchor - WINDOW_BEFORE);
  const to = Math.min(all.length, anchor + WINDOW_AFTER + 1);
  return { nodes: all.slice(from, to), before: from, after: all.length - to, total: all.length };
}

// ---- Recent activity grouped by mission ----

export interface ActivityGroup {
  missionId: string;
  description: string;
  events: HistoryEventView[];
}

/** Groups in order of first appearance (newest event first); each group keeps its events newest first. */
export function groupByMission(events: HistoryEventView[], history: Section<DevelopmentHistory> | undefined): ActivityGroup[] {
  const byId = new Map((history?.data?.missions ?? []).map((m) => [m.id, m]));
  const groups: ActivityGroup[] = [];
  for (const e of events) {
    let g = groups.find((x) => x.missionId === e.missionId);
    if (g === undefined) {
      const hm = byId.get(e.missionId);
      g = { missionId: e.missionId, description: hm?.title ?? e.missionTitle, events: [] };
      groups.push(g);
    }
    g.events.push(e);
  }
  return groups;
}
