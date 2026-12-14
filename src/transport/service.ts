/**
 * Shared Agent Transport (PoC) — a narrow task exchange between a planning agent (e.g. ChatGPT) and a local
 * executor (e.g. Claude Code), built ENTIRELY on Durable State. It owns no storage, no lease logic and no
 * lifecycle of its own:
 *
 *   publish  = DurableTasks.createTask   (deterministic id -> idempotent; same id + other content -> TASK_EXISTS)
 *   approve  = DurableTasks.observe      (owner approval; an observation, never an authorization by itself)
 *   claim    = DurableTasks.claim        (lease + fencing epoch: concurrent claims have exactly one winner)
 *   report   = DurableTasks.complete/fail (fenced: only the current lease holder can report)
 *
 * It is not a Mission: it never starts, finishes or enrols one, and a report is a statement (`REPORTED`), not
 * verification Evidence. Publishing never authorizes implementation: `claim` is refused until the owner approved
 * the task through the local CLI (the MCP surface has no approve/claim/report operation).
 */

import { createHash } from 'crypto';
import { DurableError, ValidationError } from '../durable/errors.js';
import type { DurableTasks, Fence } from '../durable/runtime.js';
import type { TaskState } from '../durable/types.js';

export const TRANSPORT_KIND = 'agent-transport.task';
export const APPROVAL_KEY = 'owner.approval';
export const ACCEPT_CLOSER = 'transport-accept';

export const TITLE_MAX = 200;
export const INSTRUCTIONS_MAX = 20_000;
export const REPORT_SUMMARY_MAX = 3_000;
export const REPORT_DETAILS_MAX = 20_000;
const NAME_RE = /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/; // same alphabet as Durable State ids (no dots)
const TASK_ID_RE = /^TX-[A-Za-z0-9_-]{1,60}$/;

export type TransportErrorCode =
  | 'INVALID_INPUT'
  | 'NOT_A_TRANSPORT_TASK'
  | 'NOT_APPROVED'
  | 'WRONG_EXECUTOR'
  | 'NOT_CLAIM_OWNER'
  | 'ALREADY_CLOSED'
  | 'INVALID_REVIEW_STATE' // the operation does not fit the review state (e.g. a report while one awaits review)
  | 'STALE_REVISION' // feedback or acceptance names a revision that is not the latest report
  | 'REVISION_CONFLICT'; // a concurrent writer (or different content) already took this report/feedback slot

export class TransportError extends Error {
  readonly code: TransportErrorCode;
  constructor(code: TransportErrorCode, message: string) {
    super(message);
    this.name = 'TransportError';
    this.code = code;
  }
}

/** Observable transport status. Derived from the durable state, never stored separately. */
export type TransportStatus =
  | 'published' // exists, not yet approved by the owner: may be read, may not be claimed
  | 'approved' // owner approved, claimable (also: a lease that expired or was released)
  | 'claimed' // a live lease is held
  | 'reported' // executor reported "completed" (a statement, not Evidence); awaiting review. Legacy single-report tasks stay here
  | 'changes_requested' // the reviewer asked for corrections within the approved task; the executor may claim again
  | 'accepted' // the reviewer accepted the latest report revision: the task is finally closed
  | 'failed' // executor reported "failed"
  | 'cancelled';

export interface PublishInput {
  /** Client-chosen stable reference. Publishing the same ref with the same content again is a no-op. */
  clientRef?: string;
  title: string;
  instructions: string;
  /** Intended executor. Default `claude-code`. */
  executor?: string;
  /** Who published (free label, e.g. `chatgpt`). Informational: it is not authentication. */
  publisher?: string;
}

export interface TaskView {
  taskId: string;
  status: TransportStatus;
  title: string;
  instructions: string;
  executor: string;
  publisher: string;
  createdAt: string;
  updatedAt: string;
  approval: { approved: boolean; by: string | null; at: string | null };
  claim: { owner: string; epoch: number; leaseUntil: string; live: boolean } | null;
  /** The latest report revision (unchanged contract for existing clients). */
  report: ReportView | null;
  review: ReviewSummary;
}

export interface FeedbackView {
  /** The report revision this feedback reviews. */
  revision: number;
  verdict: ReviewVerdict;
  reviewer: string;
  comments: string;
  createdAt: string;
  notice: string;
}

export interface ReviewSummary {
  state: ReviewState;
  latestRevision: number;
  /** The revision awaiting (or last given) a verdict; null while nothing was reported. */
  underReview: number | null;
  /** Feedback on the latest revision that the executor has not yet answered with a new revision. */
  outstandingFeedback: FeedbackView | null;
}

export interface ReportInput {
  owner: string;
  outcome: 'completed' | 'failed';
  summary: string;
  details?: string;
  gitRevisions?: string[];
  evidenceIds?: string[];
}

export const REPORT_PREFIX = 'report.';
export const FEEDBACK_PREFIX = 'feedback.';
export const FEEDBACK_COMMENTS_MAX = 20_000;
export const MAX_REVISIONS = 50;
const GIT_REV_RE = /^[0-9a-f]{7,40}$/;
const EVIDENCE_ID_RE = /^EVD-[0-9]{4,}$/;

export type ReviewState = 'none' | 'awaiting_review' | 'changes_requested' | 'accepted' | 'not_reviewable';
export type ReviewVerdict = 'changes_requested' | 'accepted';

/** What a review may and may not do. Shown to the executor with every feedback entry. */
export const FEEDBACK_NOTICE =
  'Review feedback is advisory and applies only within the original approved task. It grants no new scope: new objectives, architectural changes or destructive actions need separate owner authorization.';

export interface ReportView {
  /** 1-based revision. Revisions are immutable once published. */
  revision: number;
  /** When the revision was published (legacy single reports: the task's last update). */
  createdAt: string;
  outcome: 'completed' | 'failed';
  summary: string;
  details: string | null;
  reportedBy: string;
  gitRevisions: string[];
  evidenceIds: string[];
  /** The feedback revision this report answers (the previous revision's feedback), or null for the first report. */
  inResponseTo: number | null;
  /** Always `REPORTED`: a report is a statement. Verification is recorded separately (`monolith evidence run`). */
  evidence: 'REPORTED';
}

export interface TaskListItem {
  taskId: string;
  status: TransportStatus;
  title: string;
  executor: string;
  updatedAt: string;
}

interface TaskInput {
  title: string;
  instructions: string;
  executor: string;
  publisher: string;
}

function str(name: string, v: unknown, max: number, required = true): string {
  if (typeof v !== 'string') {
    if (!required && v === undefined) return '';
    throw new TransportError('INVALID_INPUT', `${name} must be a string.`);
  }
  if (required && v.trim() === '') throw new TransportError('INVALID_INPUT', `${name} must not be empty.`);
  if (v.length > max) throw new TransportError('INVALID_INPUT', `${name} is longer than ${max} characters.`);
  return v;
}

function name(label: string, v: unknown): string {
  if (typeof v !== 'string' || !NAME_RE.test(v)) throw new TransportError('INVALID_INPUT', `${label} must match ${NAME_RE.source}.`);
  return v;
}

export function assertTaskId(v: unknown): string {
  if (typeof v !== 'string' || !TASK_ID_RE.test(v)) throw new TransportError('INVALID_INPUT', 'taskId must look like TX-<id>.');
  return v;
}

/** Deterministic id: the same clientRef always addresses the same task; without one the content decides. */
export function transportTaskId(input: { clientRef?: string; title: string; instructions: string; executor: string }): string {
  const basis = input.clientRef !== undefined
    ? `ref\0${input.clientRef}`
    : `content\0${input.executor}\0${input.title}\0${input.instructions}`;
  return `TX-${createHash('sha256').update(basis).digest('hex').slice(0, 16)}`;
}

function inputOf(s: TaskState): TaskInput | null {
  const i = s.input as Partial<TaskInput> | null;
  if (s.kind !== TRANSPORT_KIND || i === null || typeof i !== 'object') return null;
  if (typeof i.title !== 'string' || typeof i.instructions !== 'string' || typeof i.executor !== 'string' || typeof i.publisher !== 'string') return null;
  return { title: i.title, instructions: i.instructions, executor: i.executor, publisher: i.publisher };
}

function approvalOf(s: TaskState): TaskView['approval'] {
  const v = s.observations[APPROVAL_KEY]?.value as { approved?: unknown; by?: unknown; at?: unknown } | undefined;
  if (v && v.approved === true) return { approved: true, by: typeof v.by === 'string' ? v.by : null, at: typeof v.at === 'string' ? v.at : null };
  return { approved: false, by: null, at: null };
}

interface StoredReport {
  revision: number; outcome: 'completed'; summary: string; details: string | null; reportedBy: string;
  gitRevisions: string[]; evidenceIds: string[]; inResponseTo: number | null; createdAt: string;
}
interface StoredFeedback { revision: number; verdict: ReviewVerdict; reviewer: string; comments: string; createdAt: string }

function revisionsOf(s: TaskState, prefix: string): Map<number, unknown> {
  const out = new Map<number, unknown>();
  for (const [key, o] of Object.entries(s.observations)) {
    if (!key.startsWith(prefix)) continue;
    const n = Number(key.slice(prefix.length));
    if (Number.isInteger(n) && n >= 1 && n <= MAX_REVISIONS && String(n) === key.slice(prefix.length)) out.set(n, o.value);
  }
  return out;
}

function strList(v: unknown): string[] { return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []; }

function storedReports(s: TaskState): ReportView[] {
  const out: ReportView[] = [];
  for (const [n, v] of [...revisionsOf(s, REPORT_PREFIX)].sort((x, y) => x[0] - y[0])) {
    const r = v as Partial<StoredReport> | null;
    if (!r || typeof r.summary !== 'string') continue;
    out.push({
      revision: n, createdAt: String(r.createdAt ?? ''), outcome: 'completed', summary: r.summary,
      details: typeof r.details === 'string' ? r.details : null, reportedBy: String(r.reportedBy ?? ''),
      gitRevisions: strList(r.gitRevisions), evidenceIds: strList(r.evidenceIds),
      inResponseTo: typeof r.inResponseTo === 'number' ? r.inResponseTo : null, evidence: 'REPORTED',
    });
  }
  return out;
}

function storedFeedback(s: TaskState): FeedbackView[] {
  const out: FeedbackView[] = [];
  for (const [n, v] of [...revisionsOf(s, FEEDBACK_PREFIX)].sort((x, y) => x[0] - y[0])) {
    const f = v as Partial<StoredFeedback> | null;
    if (!f || (f.verdict !== 'changes_requested' && f.verdict !== 'accepted')) continue;
    out.push({ revision: n, verdict: f.verdict, reviewer: String(f.reviewer ?? ''), comments: String(f.comments ?? ''), createdAt: String(f.createdAt ?? ''), notice: FEEDBACK_NOTICE });
  }
  return out;
}

/** All report revisions: the versioned ones, or the single legacy report of a task closed by the pre-review transport. */
function reportsOf(s: TaskState): ReportView[] {
  const versioned = storedReports(s);
  if (versioned.length > 0) return versioned;
  if (s.status === 'completed') {
    const r = s.result as { summary?: unknown; details?: unknown; reportedBy?: unknown } | null;
    if (r && typeof r.summary === 'string') {
      return [{ revision: 1, createdAt: s.updatedAt, outcome: 'completed', summary: r.summary, details: typeof r.details === 'string' ? r.details : null, reportedBy: String(r.reportedBy ?? ''), gitRevisions: [], evidenceIds: [], inResponseTo: null, evidence: 'REPORTED' }];
    }
  }
  if (s.status === 'failed') {
    return [{ revision: 1, createdAt: s.updatedAt, outcome: 'failed', summary: s.error ?? '', details: null, reportedBy: s.lease?.owner ?? '', gitRevisions: [], evidenceIds: [], inResponseTo: null, evidence: 'REPORTED' }];
  }
  return [];
}

function reviewOf(s: TaskState): ReviewSummary {
  const versioned = storedReports(s);
  if (versioned.length === 0) {
    // A task closed by the pre-review transport keeps its single report but cannot be reviewed or reopened.
    return { state: s.status === 'completed' || s.status === 'failed' ? 'not_reviewable' : 'none', latestRevision: reportsOf(s).length, underReview: null, outstandingFeedback: null };
  }
  const latest = versioned[versioned.length - 1] as ReportView;
  const fb = storedFeedback(s).find((f) => f.revision === latest.revision) ?? null;
  const state: ReviewState = fb === null ? 'awaiting_review' : fb.verdict === 'accepted' ? 'accepted' : 'changes_requested';
  return { state, latestRevision: latest.revision, underReview: latest.revision, outstandingFeedback: fb && fb.verdict === 'changes_requested' ? fb : null };
}

function statusOf(s: TaskState, now: Date): TransportStatus {
  // A completed task is either a legacy single-report task (reported) or a reviewer-accepted one closed by `closeAccepted`.
  if (s.status === 'completed') return reviewOf(s).state === 'accepted' ? 'accepted' : 'reported';
  if (s.status === 'failed') return 'failed';
  if (s.status === 'cancelled') return 'cancelled';
  const review = reviewOf(s).state;
  if (review === 'accepted') return 'accepted';
  if (review === 'awaiting_review') return 'reported';
  if (s.lease && !s.lease.released && Date.parse(s.lease.leaseUntil) > now.getTime()) return 'claimed';
  if (review === 'changes_requested') return 'changes_requested';
  return approvalOf(s).approved ? 'approved' : 'published';
}

function reportOf(s: TaskState): ReportView | null {
  const all = reportsOf(s);
  return all.length > 0 ? (all[all.length - 1] as ReportView) : null;
}

function names(label: string, v: unknown, re: RegExp, max = 20): string[] {
  if (v === undefined) return [];
  if (!Array.isArray(v) || v.length > max) throw new TransportError('INVALID_INPUT', `${label} must be a list of at most ${max} entries.`);
  for (const x of v) if (typeof x !== 'string' || !re.test(x)) throw new TransportError('INVALID_INPUT', `${label} entry "${String(x).slice(0, 40)}" is not valid.`);
  return [...new Set(v as string[])];
}

export class TransportService {
  constructor(private readonly tasks: DurableTasks, private readonly now: () => Date = () => new Date()) {}

  private async load(taskId: string): Promise<{ state: TaskState; input: TaskInput }> {
    assertTaskId(taskId);
    const state = await this.tasks.getState(taskId); // TASK_NOT_FOUND for an unknown id
    const input = inputOf(state);
    if (!input) throw new TransportError('NOT_A_TRANSPORT_TASK', 'the id does not belong to a transport task.');
    return { state, input };
  }

  private view(state: TaskState, input: TaskInput): TaskView {
    const lease = state.lease;
    return {
      taskId: state.taskId,
      status: statusOf(state, this.now()),
      title: input.title,
      instructions: input.instructions,
      executor: input.executor,
      publisher: input.publisher,
      createdAt: state.createdAt,
      updatedAt: state.updatedAt,
      approval: approvalOf(state),
      claim: lease && !lease.released && !(state.status !== 'active' && lease.owner === ACCEPT_CLOSER)
        ? { owner: lease.owner, epoch: lease.epoch, leaseUntil: lease.leaseUntil, live: Date.parse(lease.leaseUntil) > this.now().getTime() }
        : null,
      report: reportOf(state),
      review: reviewOf(state),
    };
  }

  /** Publishes a task. Idempotent: the same request returns the same task with `created: false`. */
  async publish(input: PublishInput): Promise<{ created: boolean; task: TaskView }> {
    const title = str('title', input.title, TITLE_MAX);
    const instructions = str('instructions', input.instructions, INSTRUCTIONS_MAX);
    const executor = name('executor', input.executor ?? 'claude-code');
    const publisher = name('publisher', input.publisher ?? 'unknown');
    const clientRef = input.clientRef === undefined ? undefined : str('clientRef', input.clientRef, 200);
    const taskId = transportTaskId({ ...(clientRef !== undefined ? { clientRef } : {}), title, instructions, executor });
    try {
      const r = await this.tasks.createTask({
        taskId,
        kind: TRANSPORT_KIND,
        goal: title,
        input: { title, instructions, executor, publisher } satisfies TaskInput,
        labels: { executor, publisher },
      });
      return { created: r.created, task: this.view(r.state, { title, instructions, executor, publisher }) };
    } catch (err) {
      if (err instanceof DurableError && err.code === 'TASK_EXISTS') {
        throw new TransportError('INVALID_INPUT', `clientRef "${clientRef ?? ''}" was already published with different content.`);
      }
      throw err;
    }
  }

  async get(taskId: string): Promise<TaskView> {
    const { state, input } = await this.load(taskId);
    return this.view(state, input);
  }

  async list(filter: { status?: TransportStatus; executor?: string } = {}): Promise<TaskListItem[]> {
    const summaries = await this.tasks.listTasks({ kind: TRANSPORT_KIND });
    const items: TaskListItem[] = [];
    for (const s of summaries) {
      const state = await this.tasks.getState(s.taskId);
      const input = inputOf(state);
      if (!input) continue;
      const status = statusOf(state, this.now());
      if (filter.status && filter.status !== status) continue;
      if (filter.executor && filter.executor !== input.executor) continue;
      items.push({ taskId: s.taskId, status, title: input.title, executor: input.executor, updatedAt: state.updatedAt });
    }
    return items.sort((a, b) => (a.taskId < b.taskId ? -1 : 1));
  }

  /** The report of a task, or `null` while there is none. */
  async getReport(taskId: string): Promise<{ taskId: string; status: TransportStatus; report: ReportView | null }> {
    const v = await this.get(taskId);
    return { taskId, status: v.status, report: v.report };
  }

  /** Owner decision, local CLI only. Records that the owner allows this task to be claimed for execution. */
  async approve(taskId: string, by: string): Promise<TaskView> {
    const { state, input } = await this.load(taskId);
    if (state.status !== 'active') throw new TransportError('ALREADY_CLOSED', `the task is ${state.status}.`);
    await this.tasks.observe(taskId, { key: APPROVAL_KEY, value: { approved: true, by: name('approver', by), at: this.now().toISOString() }, source: 'owner-cli' });
    return this.view(await this.tasks.getState(taskId), input);
  }

  /**
   * Acknowledge and take the task. Needs the owner's approval and the right executor. Exactly one live claim
   * can exist (`LEASE_HELD` for the loser); an expired or released lease can be taken over, which fences the old holder.
   */
  async claim(taskId: string, opts: { executor: string; owner: string; leaseMs?: number }): Promise<{ fence: Fence; task: TaskView }> {
    const { state, input } = await this.load(taskId);
    const executor = name('executor', opts.executor);
    const owner = name('owner', opts.owner);
    if (executor !== input.executor) throw new TransportError('WRONG_EXECUTOR', `the task is addressed to "${input.executor}".`);
    if (!owner.startsWith(`${executor}-`) && owner !== executor) throw new TransportError('INVALID_INPUT', `owner must be "${executor}" or start with "${executor}-".`);
    if (owner === ACCEPT_CLOSER) throw new TransportError('INVALID_INPUT', `owner "${ACCEPT_CLOSER}" is reserved for closing accepted tasks.`);
    if (state.status !== 'active') throw new TransportError('ALREADY_CLOSED', `the task is ${state.status}.`);
    if (!approvalOf(state).approved) throw new TransportError('NOT_APPROVED', 'the owner has not approved this task for execution.');
    const review = reviewOf(state).state;
    if (review === 'awaiting_review') throw new TransportError('INVALID_REVIEW_STATE', 'the latest report awaits review; nothing to claim until changes are requested.');
    if (review === 'accepted') throw new TransportError('ALREADY_CLOSED', 'the task was accepted.');
    const fence = await this.tasks.claim(taskId, { owner, ...(opts.leaseMs !== undefined ? { leaseMs: opts.leaseMs } : {}) });
    return { fence, task: this.view(await this.tasks.getState(taskId), input) };
  }

  /** Extends the lease of the current holder. */
  async heartbeat(taskId: string, owner: string, leaseMs?: number): Promise<void> {
    await this.tasks.heartbeat(await this.fenceFor(taskId, owner), leaseMs);
  }

  private async fenceFor(taskId: string, owner: string): Promise<Fence> {
    const { state } = await this.load(taskId);
    if (state.status !== 'active') throw new TransportError('ALREADY_CLOSED', `the task is ${state.status}.`);
    if (!state.lease || state.lease.released || state.lease.owner !== owner) {
      throw new TransportError('NOT_CLAIM_OWNER', 'the task is not currently claimed by this owner.');
    }
    return { taskId, owner, epoch: state.lease.epoch };
  }

  /**
   * Publishes the next report revision. Only the current claim holder can report; the first report and every report
   * after `changes_requested` creates a NEW immutable revision (earlier ones are never touched). The task stays open
   * for review: it is closed only by an accepted review. An identical retry of the latest revision is idempotent;
   * a concurrent different report for the same slot is a `REVISION_CONFLICT`. A `failed` outcome ends the task as before.
   * A report is a statement (`REPORTED`), not verification.
   */
  async report(taskId: string, opts: ReportInput): Promise<TaskView> {
    const summary = str('summary', opts.summary, REPORT_SUMMARY_MAX);
    const details = opts.details === undefined || opts.details === '' ? null : str('details', opts.details, REPORT_DETAILS_MAX);
    if (opts.outcome !== 'completed' && opts.outcome !== 'failed') throw new TransportError('INVALID_INPUT', 'outcome must be completed or failed.');
    const gitRevisions = names('gitRevisions', opts.gitRevisions, GIT_REV_RE);
    const evidenceIds = names('evidenceIds', opts.evidenceIds, EVIDENCE_ID_RE);
    const owner = name('owner', opts.owner);
    const { state } = await this.load(taskId);
    if (state.status !== 'active') throw new TransportError('ALREADY_CLOSED', `the task is ${state.status}.`);
    const review = reviewOf(state);
    if (review.state === 'accepted') throw new TransportError('ALREADY_CLOSED', 'the task was accepted.');
    if (review.state === 'awaiting_review') {
      // Retry after a lost response (the claim was released with the first publication): the identical latest report is returned as is.
      const last = reportOf(state) as ReportView;
      if (opts.outcome === 'completed' && last.summary === summary && last.details === details && last.reportedBy === owner
        && JSON.stringify(last.gitRevisions) === JSON.stringify(gitRevisions) && JSON.stringify(last.evidenceIds) === JSON.stringify(evidenceIds)) return this.get(taskId);
      throw new TransportError('INVALID_REVIEW_STATE', `revision ${review.latestRevision} awaits review; a new revision needs requested changes.`);
    }
    const fence = await this.fenceFor(taskId, owner);
    if (opts.outcome === 'failed') {
      try { await this.tasks.fail(fence, summary, { details }); } catch (err) {
        if (err instanceof DurableError && err.code === 'TASK_CLOSED') throw new TransportError('ALREADY_CLOSED', 'the task is closed.');
        throw err;
      }
      return this.get(taskId);
    }
    const revision = review.latestRevision + 1;
    if (revision > MAX_REVISIONS) throw new TransportError('INVALID_REVIEW_STATE', `a task holds at most ${MAX_REVISIONS} report revisions.`);
    const value: StoredReport = {
      revision, outcome: 'completed', summary, details, reportedBy: fence.owner, gitRevisions, evidenceIds,
      inResponseTo: review.state === 'changes_requested' ? review.latestRevision : null, createdAt: this.now().toISOString(),
    };
    const result = await this.guarded(taskId, REPORT_PREFIX + revision, value, 'executor-cli', (s) => {
      // Re-checked on the fresh state inside the append: lease still ours, review state unchanged.
      if (!s.lease || s.lease.released || s.lease.owner !== fence.owner || s.lease.epoch !== fence.epoch) throw new TransportError('NOT_CLAIM_OWNER', 'the claim was lost.');
      const now = reviewOf(s);
      if (now.latestRevision !== review.latestRevision || (now.state !== 'none' && now.state !== 'changes_requested')) {
        throw new TransportError('REVISION_CONFLICT', 'the review state changed concurrently.');
      }
    });
    if (result === 'different') throw new TransportError('REVISION_CONFLICT', `report revision ${revision} was already published with different content.`);
    if (result === 'created') await this.tasks.release(fence); // the next revision needs a fresh claim (a new fencing epoch)
    return this.get(taskId);
  }

  private async guarded(taskId: string, key: string, value: unknown, source: string, guard: (s: TaskState) => void): Promise<'created' | 'same' | 'different'> {
    try {
      return await this.tasks.observeOnce(taskId, { key, value, source }, guard);
    } catch (err) {
      if (err instanceof DurableError && err.code === 'TASK_CLOSED') throw new TransportError('ALREADY_CLOSED', 'the task is closed.');
      throw err;
    }
  }

  /** All report revisions, oldest first. Legacy single-report tasks yield one entry. */
  async reportHistory(taskId: string): Promise<{ taskId: string; status: TransportStatus; reports: ReportView[]; feedback: FeedbackView[]; review: ReviewSummary }> {
    const { state } = await this.load(taskId);
    return { taskId, status: statusOf(state, this.now()), reports: reportsOf(state), feedback: storedFeedback(state), review: reviewOf(state) };
  }

  /** One revision (default: the latest). `report` is null if there is none. */
  async getReportRevision(taskId: string, revision?: number): Promise<{ taskId: string; status: TransportStatus; report: ReportView | null; review: ReviewSummary }> {
    const h = await this.reportHistory(taskId);
    if (revision !== undefined && (!Number.isInteger(revision) || revision < 1)) throw new TransportError('INVALID_INPUT', 'revision must be a positive integer.');
    const report = revision === undefined ? (h.reports[h.reports.length - 1] ?? null) : (h.reports.find((r) => r.revision === revision) ?? null);
    return { taskId, status: h.status, report, review: h.review };
  }

  /** Feedback entries and the review state: what the executor reads before correcting. */
  async getReview(taskId: string): Promise<{ taskId: string; status: TransportStatus; review: ReviewSummary; feedback: FeedbackView[] }> {
    const h = await this.reportHistory(taskId);
    return { taskId, status: h.status, review: h.review, feedback: h.feedback };
  }

  /**
   * Reviewer verdict on a report revision (planning agent via MCP, or the owner via CLI). Never authorizes anything:
   * it needs an owner-approved, open task, targets exactly the latest revision, and cannot reopen a closed task.
   * Identical retries are idempotent; a different verdict for an already reviewed revision is a `REVISION_CONFLICT`.
   */
  async submitReview(taskId: string, input: { revision: number; verdict: ReviewVerdict; reviewer: string; comments?: string }): Promise<{ created: boolean; closePending: boolean; task: TaskView; feedback: FeedbackView }> {
    if (!Number.isInteger(input.revision) || input.revision < 1) throw new TransportError('INVALID_INPUT', 'revision must be a positive integer.');
    if (input.verdict !== 'changes_requested' && input.verdict !== 'accepted') throw new TransportError('INVALID_INPUT', 'verdict must be changes_requested or accepted.');
    const reviewer = name('reviewer', input.reviewer);
    const comments = input.verdict === 'changes_requested' ? str('comments', input.comments, FEEDBACK_COMMENTS_MAX) : str('comments', input.comments, FEEDBACK_COMMENTS_MAX, false);
    const { state } = await this.load(taskId);
    if (state.status === 'completed') {
      // Closed by an earlier acceptance: an identical `accepted` retry is idempotent; anything else cannot reopen it.
      const done = storedFeedback(state).find((f) => f.revision === input.revision);
      if (input.verdict === 'accepted' && reviewOf(state).state === 'accepted' && done?.verdict === 'accepted'
        && done.reviewer === reviewer && done.comments === (comments ?? '')) {
        return { created: false, closePending: false, task: await this.get(taskId), feedback: done };
      }
      if (reviewOf(state).state === 'accepted' && done) {
        throw new TransportError('REVISION_CONFLICT', `revision ${input.revision} already has different feedback; feedback is write-once.`);
      }
    }
    if (state.status !== 'active') throw new TransportError('ALREADY_CLOSED', `the task is ${state.status}.`);
    if (!approvalOf(state).approved) throw new TransportError('NOT_APPROVED', 'the owner has not approved this task.');
    const check = (s: TaskState): void => {
      const r = reviewOf(s);
      if (r.state === 'none' || r.state === 'not_reviewable') throw new TransportError('INVALID_REVIEW_STATE', 'the task has no reviewable report.');
      if (input.revision !== r.latestRevision) throw new TransportError('STALE_REVISION', `revision ${input.revision} is not the latest (${r.latestRevision}).`);
    };
    check(state);
    const value: StoredFeedback = { revision: input.revision, verdict: input.verdict, reviewer, comments, createdAt: this.now().toISOString() };
    // An identical retry at a later time must stay idempotent: compare the content, not the timestamp that the fingerprint covers.
    const prior = storedFeedback(state).find((f) => f.revision === input.revision);
    const result = prior && prior.verdict === value.verdict && prior.reviewer === value.reviewer && prior.comments === (value.comments ?? '')
      ? 'same' as const
      : await this.guarded(taskId, FEEDBACK_PREFIX + input.revision, value, 'reviewer', check);
    if (result === 'different') throw new TransportError('REVISION_CONFLICT', `revision ${input.revision} already has different feedback; feedback is write-once.`);
    // closePending: the acceptance is recorded but the Durable Task is still open (a live foreign lease or a transient failure); an identical accepted retry completes it.
    const closePending = input.verdict === 'accepted' ? !(await this.closeAccepted(taskId, input.revision, reviewer)) : false;
    const task = await this.get(taskId);
    const feedback = storedFeedback((await this.load(taskId)).state).find((f) => f.revision === input.revision) as FeedbackView;
    return { created: result === 'created', closePending, task, feedback };
  }

  /**
   * Closes the Durable Task after the reviewer accepted the latest revision (TRANSPORT-ACCEPT-001). This is a transport
   * lifecycle step only: it completes the transport's own Durable Task and touches no Mission, Story or Evidence.
   * It uses the normal fenced path: the transport takes a lease as `transport-accept` (a fresh epoch, which fences any
   * earlier holder) and completes with that fence. A concurrent duplicate takes over the lease and fences the first closer,
   * so exactly one `task.completed` is written. If a live lease of someone else blocks it, the acceptance stays recorded
   * and an identical `accepted` retry completes the close. A cancelled or failed task is never turned into a success.
   */
  private async closeAccepted(taskId: string, revision: number, reviewer: string): Promise<boolean> {
    let fence: Fence;
    try {
      fence = await this.tasks.claim(taskId, { owner: ACCEPT_CLOSER });
    } catch (err) {
      if (err instanceof DurableError) return (await this.tasks.getState(taskId)).status === 'completed'; // lease held, orphaned/pending requirement, closed: deferred, acceptance stays recorded
      throw err;
    }
    try {
      await this.tasks.complete(fence, { acceptedRevision: revision, reviewer, closedBy: ACCEPT_CLOSER });
    } catch (err) {
      // Lost the race (fenced out by a duplicate closer) or the task was closed meanwhile: the other writer decides.
      if (err instanceof DurableError && (err.code === 'STALE_FENCE' || err.code === 'TASK_CLOSED')) return (await this.tasks.getState(taskId)).status === 'completed';
      throw err;
    }
    return true;
  }

  async cancel(taskId: string, reason: string, actor: string): Promise<TaskView> {
    await this.load(taskId);
    await this.tasks.cancel(taskId, str('reason', reason, 1000), name('actor', actor));
    return this.get(taskId);
  }
}

export { ValidationError };
