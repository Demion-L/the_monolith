/**
 * Handover dashboard view model. Pure functions over the served `HandoverReport`: they only group, count and classify
 * what the report already says. Nothing here changes a status, invents a number or reads anything else.
 */
import type { EvidenceLevel, HandoverEvidenceGroup, HandoverEvidenceItem, HandoverFailures, HandoverIssue, HandoverReport, FailureState } from '../../src/handover/types';

export type Report = HandoverReport;
export type DetailId = 'issues' | 'evidence' | 'stories' | 'missions' | 'execution' | 'architecture' | 'limits';
export type ReasonTone = 'err' | 'warn' | 'meta' | 'info' | 'neutral';
export type EvidenceFilter = 'all' | 'failed' | 'stale' | 'verified' | 'reported' | 'unknown' | 'observed';
export type IssueFilter = { type: 'code'; value: string } | { type: 'kind'; value: HandoverIssue['kind'] } | { type: 'governance' } | null;

/** Where the colour of a reason chip comes from, so the report can say what is decided and what is not. */
export type ReasonBasis = 'code' | 'spec' | 'prefix' | 'data' | 'doc' | 'unclassified';
export interface ReasonMeta {
  tone: ReasonTone;
  target: DetailId;
  basis: ReasonBasis;
  evidenceFilter?: EvidenceFilter;
}

/**
 * Codes the handover report itself emits (src/handover/check.ts). `code`: tone follows from how the code is emitted;
 * `spec`: fixed by the owner's design brief; `doc`: from the contract in src/handover/types.ts.
 * Governance codes are not listed one by one: they are `data` (a conflict issue is red), `prefix` (ADR_*, LEGACY_*)
 * or `unclassified` (neutral, never guessed).
 */
export const REASON_TABLE: Record<string, ReasonMeta> = {
  EVIDENCE_FAILED: { tone: 'err', target: 'evidence', basis: 'code', evidenceFilter: 'failed' },
  MISSIONS_FAILED: { tone: 'err', target: 'missions', basis: 'code' },
  COMPLETION_UNVERIFIED: { tone: 'warn', target: 'evidence', basis: 'spec' },
  EVIDENCE_STALE: { tone: 'warn', target: 'evidence', basis: 'spec', evidenceFilter: 'stale' },
  EVIDENCE_FRESHNESS_UNKNOWN: { tone: 'warn', target: 'evidence', basis: 'code', evidenceFilter: 'unknown' },
  EVIDENCE_UNREADABLE: { tone: 'warn', target: 'evidence', basis: 'code' },
  GIT_UNAVAILABLE: { tone: 'warn', target: 'evidence', basis: 'code' },
  WORKING_TREE_DIRTY: { tone: 'warn', target: 'issues', basis: 'code' },
  UNTRACKED_IMPLEMENTATION: { tone: 'warn', target: 'execution', basis: 'code' },
  EXECUTION_ENFORCEMENT_UNCONFIRMED: { tone: 'warn', target: 'execution', basis: 'code' },
  MISSION_OWNER_ORPHANED: { tone: 'warn', target: 'execution', basis: 'code' },
  MISSIONS_IN_PROGRESS: { tone: 'info', target: 'missions', basis: 'spec' },
  MISSION_STORY_UNKNOWN: { tone: 'info', target: 'missions', basis: 'spec' },
  ADR_METADATA: { tone: 'meta', target: 'architecture', basis: 'code' },
  // The report is INCOMPLETE because a core source is missing or unreadable (types.ts: HandoverStatus).
  INSTANCE_NOT_ESTABLISHED: { tone: 'warn', target: 'issues', basis: 'doc' },
  STATE_UNAVAILABLE: { tone: 'warn', target: 'issues', basis: 'doc' },
  ROADMAP_UNAVAILABLE: { tone: 'warn', target: 'issues', basis: 'doc' },
  STORY_INDEX_UNAVAILABLE: { tone: 'warn', target: 'issues', basis: 'doc' },
  ACTIVE_STORY_UNAVAILABLE: { tone: 'warn', target: 'issues', basis: 'doc' },
  ADR_UNAVAILABLE: { tone: 'warn', target: 'architecture', basis: 'doc' },
  MISSIONS_UNAVAILABLE: { tone: 'warn', target: 'missions', basis: 'doc' },
};

export function classifyReason(code: string, issues: readonly HandoverIssue[]): ReasonMeta {
  if (issues.some((i) => i.code === code && (i.kind === 'conflict' || i.severity === 'ERROR'))) return { tone: 'err', target: 'issues', basis: 'data' };
  const known = REASON_TABLE[code];
  if (known !== undefined) return known;
  // The report says where an issue came from: a governance finding is about the project's documents and metadata.
  if (issues.some((i) => i.code === code && i.origin === 'governance')) return { tone: 'meta', target: 'issues', basis: 'data' };
  if (code.startsWith('ADR_') || code.startsWith('LEGACY_')) return { tone: 'meta', target: 'issues', basis: 'prefix' };
  return { tone: 'neutral', target: 'issues', basis: 'unclassified' };
}

// ---- Verdict v2: reasons by severity level ------------------------------------------------------------------------

/** The four levels shown in the verdict. They are the existing REASON_TABLE tones renamed; nothing is re-decided here. */
export type ReasonLevel = 'blocking' | 'check' | 'metadata' | 'info';
export const LEVEL_ORDER: readonly ReasonLevel[] = ['blocking', 'check', 'metadata', 'info'];
export const LEVEL_LABEL: Record<ReasonLevel, string> = { blocking: 'BLOCKING', check: 'NEEDS CHECK', metadata: 'METADATA', info: 'INFO' };
export const LEVEL_OF_TONE: Record<ReasonTone, ReasonLevel> = { err: 'blocking', warn: 'check', meta: 'metadata', info: 'info', neutral: 'info' };

export interface ReasonItem {
  code: string;
  level: ReasonLevel;
  meta: ReasonMeta;
  /** True when the code has no defined severity and was placed in INFO by default (never guessed upwards). */
  unclassified: boolean;
}
/** Every reason code once, ordered blocking, needs check, metadata, info; the report's order is kept inside a level. */
export function reasonItems(codes: readonly string[], issues: readonly HandoverIssue[], failures?: HandoverFailures): ReasonItem[] {
  const items = codes.map((code) => {
    const base = classifyReason(code, issues);
    // Recorded failures block only while their check still fails; unknown relevance asks for a check; verified since is history.
    const meta = code === 'EVIDENCE_FAILED' && failures !== undefined && failures.current === 0
      ? { ...base, tone: (failures.unknown > 0 ? 'warn' : 'info') as ReasonTone }
      : base;
    return { code, level: LEVEL_OF_TONE[meta.tone], meta, unclassified: meta.basis === 'unclassified' };
  });
  return LEVEL_ORDER.flatMap((l) => items.filter((i) => i.level === l));
}

export const TONE_LABEL: Record<ReasonTone, string> = {
  err: 'failure',
  warn: 'unverified / stale',
  meta: 'metadata / documents',
  info: 'informational',
  neutral: 'unclassified',
};

// ---- governance vs. handover-native issues ----------------------------------------------------------------------

/** Issue codes emitted by the handover report itself; every other issue code is a governance finding. */
export const NATIVE_ISSUE_CODES: ReadonlySet<string> = new Set([
  'MISSIONS_IN_PROGRESS', 'MISSIONS_FAILED', 'MISSION_LIST_TRUNCATED', 'EVIDENCE_FAILED', 'EVIDENCE_STALE',
  'EVIDENCE_FRESHNESS_UNKNOWN', 'EVIDENCE_UNREADABLE', 'GIT_UNAVAILABLE', 'WORKING_TREE_DIRTY',
  'EXECUTION_ENFORCEMENT_UNCONFIRMED', 'UNTRACKED_IMPLEMENTATION', 'MISSION_OWNER_ORPHANED', 'COMPLETION_UNVERIFIED',
  'ADR_METADATA', 'ISSUES_TRUNCATED',
]);
/** The report's own `origin` decides; the fixed code list is only the fallback for reports of older versions. */
export const isGovernanceIssue = (i: HandoverIssue): boolean => (i.origin !== undefined ? i.origin === 'governance' : !NATIVE_ISSUE_CODES.has(i.code));

// ---- Needs your attention ---------------------------------------------------------------------------------------

export interface AttentionTarget {
  block: DetailId;
  evidence?: EvidenceFilter;
  issues?: IssueFilter;
}
export interface AttentionCard {
  id: string;
  /** Evidence levels this category counts, when it is made of evidence records (used for the per-day chart). */
  levels?: EvidenceLevel[];
  /** Narrows a FAILED category to records of checks in this state. */
  failureState?: FailureState;
  tone: 'err' | 'warn' | 'meta' | 'info';
  count: number;
  title: string;
  text: string;
  ids: string[];
  more: number;
  target: AttentionTarget;
}

const SAMPLE = 3;
const sample = (all: string[], total = all.length): { ids: string[]; more: number } => ({ ids: all.slice(0, SAMPLE), more: Math.max(0, total - Math.min(SAMPLE, all.length)) });
const uniq = (xs: string[]): string[] => [...new Set(xs)];

/** Only categories whose number is above zero, most important first. */
export function attentionCards(r: Report): AttentionCard[] {
  const out: AttentionCard[] = [];
  const add = (c: Omit<AttentionCard, 'ids' | 'more'>, ids: string[], total: number): void => {
    if (c.count > 0) out.push({ ...c, ...sample(ids, total) });
  };
  const ev = r.verification;
  const failed = ev.items.filter((i) => i.level === 'FAILED');
  if (ev.failures === undefined) {
    // A report of an older version does not say which failures still apply.
    add({ id: 'failed-evidence', tone: 'err', count: ev.counts.failed, levels: ['FAILED'], title: 'Failed evidence', text: 'Recorded checks that did not pass.', target: { block: 'evidence', evidence: 'failed' } },
      failed.map((i) => i.id), ev.counts.failed);
  } else {
    add({ id: 'failed-evidence', tone: 'err', count: ev.failures.current, levels: ['FAILED'], failureState: 'CURRENT', title: 'Failing checks', text: 'Failed runs of checks that still fail at this revision.', target: { block: 'evidence', evidence: 'failed' } },
      failed.filter((i) => i.failureState === 'CURRENT').map((i) => i.id), ev.failures.current);
  }
  const conflicts = r.outstanding.issues.filter((i) => i.kind === 'conflict');
  add({ id: 'conflicts', tone: 'err', count: conflicts.length, title: 'Document conflicts', text: 'Project documents contradict each other.', target: { block: 'issues', issues: { type: 'kind', value: 'conflict' } } },
    uniq(conflicts.map((i) => i.code)), uniq(conflicts.map((i) => i.code)).length);
  add({ id: 'failed-missions', tone: 'err', count: r.missions.failed, title: 'Failed missions', text: 'Missions that ended as failed.', target: { block: 'missions' } },
    r.missions.failedMissions.map((m) => m.id), r.missions.failed);
  add({ id: 'unverified', tone: 'warn', count: ev.storiesWithoutVerifiedEvidence.length, title: 'Unverified completions', text: 'Completed missions without VERIFIED evidence — a claim, not a fact.', target: { block: 'evidence', evidence: 'all' } },
    ev.storiesWithoutVerifiedEvidence, ev.storiesWithoutVerifiedEvidence.length);
  add({ id: 'untracked', tone: 'warn', count: r.execution?.untrackedImplementation === true ? 1 : 0, title: 'Untracked implementation', text: 'Uncommitted changes and no active mission owned by this worktree.', target: { block: 'execution' } }, [], 1);
  add({ id: 'decisions', tone: 'warn', count: r.outstanding.ownerDecisions.length, title: 'Owner decisions', text: 'Finalizations, proposed ADRs and conflicts that wait for you.', target: { block: 'issues', issues: null } },
    uniq(r.outstanding.ownerDecisions.map((d) => d.subject)), uniq(r.outstanding.ownerDecisions.map((d) => d.subject)).length);
  add({ id: 'unknown-failures', tone: 'warn', count: ev.failures?.unknown ?? 0, levels: ['FAILED'], failureState: 'UNKNOWN', title: 'Past failures, relevance unknown', text: 'Failed runs of checks not verified on this revision since. Not shown to be fixed.', target: { block: 'evidence', evidence: 'failed' } },
    failed.filter((i) => i.failureState === 'UNKNOWN').map((i) => i.id), ev.failures?.unknown ?? 0);
  add({ id: 'stale-evidence', tone: 'warn', count: ev.counts.stale + ev.counts.unknown, levels: ['STALE', 'UNKNOWN'], title: 'Stale or unknown evidence', text: 'Checks that predate later changes or cannot be tied to the current files.', target: { block: 'evidence', evidence: 'stale' } },
    ev.items.filter((i) => i.level === 'STALE' || i.level === 'UNKNOWN').map((i) => i.id), ev.counts.stale + ev.counts.unknown);
  const gov = r.project.governance.result === 'NOT_CHECKED' ? 0 : r.project.governance.errors + r.project.governance.warnings;
  const govCodes = uniq(r.outstanding.issues.filter(isGovernanceIssue).map((i) => i.code));
  add({ id: 'governance', tone: 'meta', count: gov, title: 'Governance findings', text: 'Metadata problems, e.g. an ADR without frontmatter.', target: { block: 'issues', issues: { type: 'governance' } } }, govCodes, govCodes.length);
  add({ id: 'no-story', tone: 'info', count: r.missions.withoutStoryLink, title: 'Missions without a story', text: 'Work recorded, but not linked to any story.', target: { block: 'missions' } }, [], 0);
  add({ id: 'no-checkpoint', tone: 'info', count: r.missions.activeWithoutCheckpoint.length, title: 'Active without checkpoint', text: 'In-progress missions that never recorded progress.', target: { block: 'missions' } },
    r.missions.activeWithoutCheckpoint.map((m) => m.id), r.missions.activeWithoutCheckpoint.length);
  return out;
}

// ---- Attention card <-> reason codes, and the records behind a card -------------------------------------------------

/**
 * Reason codes (ring segments) that belong to an attention category. The report carries no such link, so it is built
 * here from the same tables the ring and the cards already use. Precedence: codes a card claims by name first, then
 * conflict codes, then the remaining governance codes; only EVIDENCE_FAILED is shared (by both failure cards). Reasons without a card (for example
 * WORKING_TREE_DIRTY or ADR_METADATA) belong to no category and are never highlighted by a card.
 */
const CARD_CODES: Record<string, readonly string[]> = {
  'failed-evidence': ['EVIDENCE_FAILED'],
  'unknown-failures': ['EVIDENCE_FAILED'],
  'failed-missions': ['MISSIONS_FAILED'],
  unverified: ['COMPLETION_UNVERIFIED'],
  untracked: ['UNTRACKED_IMPLEMENTATION'],
  'stale-evidence': ['EVIDENCE_STALE', 'EVIDENCE_FRESHNESS_UNKNOWN'],
  'no-story': ['MISSION_STORY_UNKNOWN'],
  'no-checkpoint': ['MISSIONS_IN_PROGRESS'],
};
export function cardReasonCodes(cardId: string, r: Report): string[] {
  const reasons = new Set(r.statusReasons);
  const named = new Set(Object.values(CARD_CODES).flat());
  const conflictCodes = new Set(r.outstanding.issues.filter((i) => i.kind === 'conflict').map((i) => i.code));
  const pick = (codes: Iterable<string>): string[] => [...codes].filter((c) => reasons.has(c));
  if (cardId === 'conflicts') return pick(conflictCodes);
  // An owner decision to resolve a conflict points at the same conflict codes; other decisions have no reason code.
  if (cardId === 'decisions') return r.outstanding.ownerDecisions.some((d) => d.code === 'RESOLVE_CONFLICT') ? pick(conflictCodes) : [];
  if (cardId === 'governance') return pick(new Set(r.outstanding.issues.filter(isGovernanceIssue).map((i) => i.code))).filter((c) => !named.has(c) && !conflictCodes.has(c));
  return pick(CARD_CODES[cardId] ?? []);
}

export interface CardEntry { id: string; text: string; status: string }
export interface CardEntries {
  entries: CardEntry[];
  /** True when the report carries no individual records for this category (only a count). */
  countOnly: boolean;
}
/** The records of a category exactly as the report lists them; nothing is added and nothing is derived. */
export function cardEntries(cardId: string, r: Report): CardEntries {
  const some = (entries: CardEntry[]): CardEntries => ({ entries, countOnly: false });
  switch (cardId) {
    case 'unknown-failures': return some(r.verification.items.filter((i) => i.failureState === 'UNKNOWN').map((i) => ({ id: i.id, text: i.command, status: 'UNKNOWN' })));
    case 'failed-evidence': return some(r.verification.items.filter((i) => i.level === 'FAILED' && (r.verification.failures === undefined || i.failureState === 'CURRENT')).map((i) => ({ id: i.id, text: i.command, status: i.level })));
    case 'stale-evidence': return some(r.verification.items.filter((i) => i.level === 'STALE' || i.level === 'UNKNOWN').map((i) => ({ id: i.id, text: i.command, status: i.level })));
    case 'conflicts': return some(r.outstanding.issues.filter((i) => i.kind === 'conflict').map((i) => ({ id: i.code, text: i.message, status: 'CONFLICT' })));
    case 'failed-missions': return some(r.missions.failedMissions.map((m) => ({ id: m.id, text: m.title, status: 'FAILED' })));
    case 'unverified': return some(r.verification.storiesWithoutVerifiedEvidence.map((id) => ({ id, text: 'Completed mission without VERIFIED evidence', status: 'UNVERIFIED' })));
    case 'untracked': return some(r.execution?.untrackedImplementation === true ? [{ id: 'WORKTREE', text: 'Uncommitted changes and no active mission owned by this worktree', status: 'UNTRACKED' }] : []);
    case 'decisions': return some(r.outstanding.ownerDecisions.map((d) => ({ id: d.subject, text: d.message, status: d.code })));
    case 'governance': return some(r.outstanding.issues.filter(isGovernanceIssue).map((i) => ({ id: i.code, text: i.message, status: i.kind.toUpperCase() })));
    case 'no-checkpoint': return some(r.missions.activeWithoutCheckpoint.map((m) => ({ id: m.id, text: m.title, status: 'ACTIVE' })));
    default: return { entries: [], countOnly: true };
  }
}

// ---- Per-day chart for an evidence category -----------------------------------------------------------------------

export interface DayBar { date: string; count: number }
export interface DayChart {
  bars: DayBar[];
  /** Records of the category that carry a date and are listed in the report (the report lists the newest records only). */
  counted: number;
  /** Days that have at least one record. */
  activeDays: number;
  /** Last day of the window (the newest dated record of the category). */
  to: string;
}
export const CHART_DAYS = 14;
export const CHART_MIN_DAYS = 3;
const DAY_MS = 86_400_000;
const dayKey = (t: number): string => new Date(t).toISOString().slice(0, 10);

/**
 * Records of the given levels by UTC day of `recordedAt`, over the 14 calendar days ending at the newest such record.
 * Built only from dates the report carries; returns null (no chart) when fewer than 3 distinct days have a record or
 * a date cannot be read. Zero days inside the window stay in the chart as empty bars.
 */
export function evidenceDayChart(items: readonly HandoverEvidenceItem[], levels: readonly EvidenceLevel[]): DayChart | null {
  const times: number[] = [];
  for (const i of items) {
    if (!levels.includes(i.level)) continue;
    const t = Date.parse(i.recordedAt);
    if (Number.isNaN(t)) return null;
    times.push(Math.floor(t / DAY_MS) * DAY_MS);
  }
  if (times.length === 0) return null;
  const last = Math.max(...times);
  const first = last - (CHART_DAYS - 1) * DAY_MS;
  const inWindow = times.filter((t) => t >= first);
  const byDay = new Map<string, number>();
  for (const t of inWindow) byDay.set(dayKey(t), (byDay.get(dayKey(t)) ?? 0) + 1);
  if (byDay.size < CHART_MIN_DAYS) return null;
  const bars: DayBar[] = [];
  for (let k = 0; k < CHART_DAYS; k += 1) {
    const date = dayKey(first + k * DAY_MS);
    bars.push({ date, count: byDay.get(date) ?? 0 });
  }
  return { bars, counted: inWindow.length, activeDays: byDay.size, to: dayKey(last) };
}

// ---- Segmented bars ---------------------------------------------------------------------------------------------

export type SegTone = 'ok' | 'info' | 'warn' | 'neutral' | 'err' | 'meta' | 'active' | 'stale' | 'listed' | 'superseded';
export interface Segment {
  key: string;
  label: string;
  count: number;
  tone: SegTone;
}
export const barTotal = (s: readonly Segment[]): number => s.reduce((a, x) => a + x.count, 0);
/** Text alternative of a bar: every segment, zeros included. */
export const barText = (title: string, s: readonly Segment[]): string => `${title}: ${s.map((x) => `${x.label} ${x.count}`).join(', ')}`;

export function evidenceSegments(c: Report['verification']['counts']): Segment[] {
  return [
    { key: 'verified', label: 'Verified', count: c.verified, tone: 'ok' },
    { key: 'reported', label: 'Reported', count: c.reported, tone: 'info' },
    { key: 'stale', label: 'Stale', count: c.stale, tone: 'stale' },
    { key: 'unknown', label: 'Unknown', count: c.unknown, tone: 'neutral' },
    { key: 'failed', label: 'Failed', count: c.failed, tone: 'err' },
  ];
}
export function missionSegments(m: Report['missions']): Segment[] {
  return [
    { key: 'completed', label: 'Completed', count: m.completed, tone: 'ok' },
    { key: 'active', label: 'Active', count: m.inProgress, tone: 'active' },
    { key: 'cancelled', label: 'Cancelled', count: m.cancelled, tone: 'neutral' },
    { key: 'failed', label: 'Failed', count: m.failed, tone: 'err' },
  ];
}
export function storySegments(p: Report['progress']): Segment[] {
  return [
    { key: 'finalized', label: 'Finalized', count: p.finalized, tone: 'ok' },
    { key: 'active', label: 'Active', count: p.active, tone: 'active' },
    { key: 'unclassified', label: 'Unclassified', count: p.unknown, tone: 'neutral' },
    { key: 'planned', label: 'Planned', count: p.planned, tone: 'meta' },
    { key: 'listed', label: 'Listed, not final', count: p.listedNotFinal, tone: 'listed' },
  ];
}
export function adrSegments(a: Report['architecture']): Segment[] {
  const other = (s: string): number => a.other.filter((o) => o.status.trim().toLowerCase() === s).reduce((x, o) => x + o.count, 0);
  const named = other('deferred') + other('superseded');
  const rest = a.other.reduce((x, o) => x + o.count, 0) - named;
  const segs: Segment[] = [
    { key: 'accepted', label: 'Accepted', count: a.accepted, tone: 'ok' },
    { key: 'proposed', label: 'Proposed', count: a.proposed, tone: 'meta' },
    { key: 'deferred', label: 'Deferred', count: other('deferred'), tone: 'neutral' },
    { key: 'superseded', label: 'Superseded', count: other('superseded'), tone: 'superseded' },
  ];
  if (rest > 0) segs.push({ key: 'other', label: 'Other status', count: rest, tone: 'neutral' });
  return segs;
}

// ---- Issues -----------------------------------------------------------------------------------------------------

export interface IssueGroup {
  code: string;
  kind: HandoverIssue['kind'];
  items: HandoverIssue[];
}
const KIND_RANK: Record<HandoverIssue['kind'], number> = { conflict: 0, unverified: 1, attention: 2 };

export function matchesIssue(i: HandoverIssue, f: IssueFilter): boolean {
  if (f === null) return true;
  if (f.type === 'code') return i.code === f.value;
  if (f.type === 'kind') return i.kind === f.value;
  return isGovernanceIssue(i);
}

/** One group per code, in report order of first appearance; the group's kind is the most serious of its issues. */
export function groupIssues(issues: readonly HandoverIssue[], f: IssueFilter = null): IssueGroup[] {
  const map = new Map<string, IssueGroup>();
  for (const i of issues) {
    if (!matchesIssue(i, f)) continue;
    const g = map.get(i.code);
    if (g === undefined) map.set(i.code, { code: i.code, kind: i.kind, items: [i] });
    else {
      g.items.push(i);
      if (KIND_RANK[i.kind] < KIND_RANK[g.kind]) g.kind = i.kind;
    }
  }
  return [...map.values()];
}

// ---- Evidence ---------------------------------------------------------------------------------------------------

export interface EvidenceGroup {
  command: string;
  runs: number;
  /** Records of this command that the report lists in full (the newest ones); may be fewer than `runs`. */
  items: HandoverEvidenceItem[];
  levels: HandoverEvidenceGroup['levels'];
  observed: number;
  firstId: string;
  lastId: string;
  lastLevel: EvidenceLevel;
  lastFreshness: HandoverEvidenceItem['freshness'];
  lastRecordedAt: string;
  sequence: EvidenceLevel[];
  storyIds: string[];
  failedRuns: number;
}

const byTime = (a: HandoverEvidenceItem, b: HandoverEvidenceItem): number => (a.recordedAt < b.recordedAt ? -1 : a.recordedAt > b.recordedAt ? 1 : a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

export function matchesEvidence(i: HandoverEvidenceItem, f: EvidenceFilter): boolean {
  switch (f) {
    case 'all': return true;
    case 'observed': return i.provenance === 'OBSERVED';
    default: return i.level === f.toUpperCase();
  }
}

/** Per-command aggregates for one report: the server's `groups` (all records) when present, else derived from `items`. */
export function reportGroups(v: Report['verification']): HandoverEvidenceGroup[] {
  if (Array.isArray(v.groups)) return v.groups;
  const map = new Map<string, HandoverEvidenceItem[]>();
  for (const i of v.items) map.set(i.command, [...(map.get(i.command) ?? []), i]);
  return [...map].map(([command, raw]) => {
    const list = [...raw].sort(byTime);
    const levels = { verified: 0, reported: 0, stale: 0, unknown: 0, failed: 0 };
    for (const i of list) levels[i.level.toLowerCase() as keyof typeof levels]++;
    const last = list[list.length - 1];
    return {
      command, runs: list.length, observed: list.filter((i) => i.provenance === 'OBSERVED').length, levels, firstId: list[0].id, lastId: last.id,
      lastLevel: last.level, lastFreshness: last.freshness, lastRecordedAt: last.recordedAt, sequence: list.map((i) => i.level),
      storyIds: [...new Set(list.map((i) => i.storyId).filter((x): x is string => x !== null))].sort(),
    };
  });
}

const levelCount = (g: HandoverEvidenceGroup, f: EvidenceFilter): number => (f === 'all' ? g.runs : f === 'observed' ? g.observed : g.levels[f]);

/** One row per command, newest first. A filter keeps every command with at least one matching run; `story` likewise. */
export function groupEvidence(v: Report['verification'], f: EvidenceFilter = 'all', story: string | null = null): EvidenceGroup[] {
  const listed = new Map<string, HandoverEvidenceItem[]>();
  for (const i of v.items) listed.set(i.command, [...(listed.get(i.command) ?? []), i]);
  const rows: EvidenceGroup[] = [];
  for (const g of reportGroups(v)) {
    if (levelCount(g, f) === 0) continue;
    if (story !== null && !g.storyIds.includes(story)) continue;
    rows.push({ ...g, items: (listed.get(g.command) ?? []).sort(byTime), failedRuns: g.levels.failed });
  }
  return rows.sort((a, b) => (a.lastRecordedAt < b.lastRecordedAt ? 1 : a.lastRecordedAt > b.lastRecordedAt ? -1 : 0));
}

export const evidenceStoryIds = (v: Report['verification']): string[] => [...new Set(reportGroups(v).flatMap((g) => g.storyIds))].sort();

/** `EVD-0049…0051`, a single id, or both ends of a range. */
export function idRange(g: Pick<EvidenceGroup, 'firstId' | 'lastId' | 'runs'>): string {
  if (g.runs === 1 || g.firstId === g.lastId) return g.firstId;
  const m = /^(.*?)(\d+)$/.exec(g.lastId);
  return m !== null && g.firstId.startsWith(m[1]) ? `${g.firstId}…${m[2]}` : `${g.firstId}…${g.lastId}`;
}

export function evidenceTotal(c: Report['verification']['counts']): number {
  return c.verified + c.reported + c.stale + c.unknown + c.failed;
}

// ---- Stories ----------------------------------------------------------------------------------------------------

export const storyHasNoWork = (s: Report['progress']['stories'][number]): boolean =>
  s.missions.total === 0 && s.evidence.verified + s.evidence.reported + s.evidence.stale + s.evidence.unknown + s.evidence.failed === 0;

// ---- Project state: one-line insights, computed from the same counts -----------------------------------------------

export interface Insight {
  /** The number that is highlighted, or null when there is nothing to highlight. */
  hl: string | null;
  tone: 'pink' | 'mint' | 'cyan' | 'plain';
  text: string;
}
/** "<verified> of <total> records are verified". Pink while some record is not verified, mint when all are. */
export function evidenceInsight(c: Report['verification']['counts']): Insight {
  const total = c.verified + c.reported + c.stale + c.unknown + c.failed;
  if (total === 0) return { hl: null, tone: 'plain', text: 'No evidence records.' };
  return { hl: String(c.verified), tone: c.verified < total ? 'pink' : 'mint', text: ` of ${total} records are verified` };
}
/** "<completed> of <total> completed", plus "· <active> in progress" only while something is active. */
export function missionInsight(m: Report['missions']): Insight {
  if (m.total === 0) return { hl: null, tone: 'plain', text: 'No missions recorded.' };
  return { hl: String(m.completed), tone: 'mint', text: ` of ${m.total} completed${m.inProgress > 0 ? ` · ${m.inProgress} in progress` : ''}` };
}
/** Accent colour of a Project state card, by its main signal. */
export const evidenceAccent = (c: Report['verification']['counts']): 'pink' | 'mint' => (c.verified < evidenceTotal(c) ? 'pink' : 'mint');
export const missionAccent = (m: Report['missions']): 'coral' | 'cyan' => (m.failed > 0 ? 'coral' : 'cyan');
export const executionPillLabel = (e: NonNullable<Report['execution']>): string =>
  `${e.mode} · ${e.enforcement === 'configured-hook-found' ? 'hook found' : e.enforcement.replace(/-/g, ' ')}`;
