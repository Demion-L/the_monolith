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
  | 'ALREADY_CLOSED';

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
  | 'reported' // executor reported "completed" (a statement, not Evidence)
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
  report: ReportView | null;
}

export interface ReportView {
  outcome: 'completed' | 'failed';
  summary: string;
  details: string | null;
  reportedBy: string;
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

function statusOf(s: TaskState, now: Date): TransportStatus {
  if (s.status === 'completed') return 'reported';
  if (s.status === 'failed') return 'failed';
  if (s.status === 'cancelled') return 'cancelled';
  if (s.lease && !s.lease.released && Date.parse(s.lease.leaseUntil) > now.getTime()) return 'claimed';
  return approvalOf(s).approved ? 'approved' : 'published';
}

function reportOf(s: TaskState): ReportView | null {
  if (s.status === 'completed') {
    const r = s.result as { outcome?: unknown; summary?: unknown; details?: unknown; reportedBy?: unknown } | null;
    if (r && typeof r.summary === 'string') {
      return { outcome: 'completed', summary: r.summary, details: typeof r.details === 'string' ? r.details : null, reportedBy: String(r.reportedBy ?? ''), evidence: 'REPORTED' };
    }
  }
  if (s.status === 'failed') {
    const last = s.lease?.owner ?? '';
    return { outcome: 'failed', summary: s.error ?? '', details: null, reportedBy: last, evidence: 'REPORTED' };
  }
  return null;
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
      claim: lease && !lease.released
        ? { owner: lease.owner, epoch: lease.epoch, leaseUntil: lease.leaseUntil, live: Date.parse(lease.leaseUntil) > this.now().getTime() }
        : null,
      report: reportOf(state),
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
    if (state.status !== 'active') throw new TransportError('ALREADY_CLOSED', `the task is ${state.status}.`);
    if (!approvalOf(state).approved) throw new TransportError('NOT_APPROVED', 'the owner has not approved this task for execution.');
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
   * Final report by the current claim holder. It records a statement (`REPORTED`) and closes only the transport
   * task: no Mission is touched and nothing is verified.
   */
  async report(taskId: string, opts: { owner: string; outcome: 'completed' | 'failed'; summary: string; details?: string }): Promise<TaskView> {
    const summary = str('summary', opts.summary, REPORT_SUMMARY_MAX);
    const details = opts.details === undefined || opts.details === '' ? null : str('details', opts.details, REPORT_DETAILS_MAX);
    if (opts.outcome !== 'completed' && opts.outcome !== 'failed') throw new TransportError('INVALID_INPUT', 'outcome must be completed or failed.');
    const fence = await this.fenceFor(taskId, name('owner', opts.owner));
    try {
      if (opts.outcome === 'completed') await this.tasks.complete(fence, { outcome: 'completed', summary, details, reportedBy: fence.owner });
      else await this.tasks.fail(fence, summary, { details });
    } catch (err) {
      if (err instanceof DurableError && err.code === 'TASK_CLOSED') throw new TransportError('ALREADY_CLOSED', 'the task already has a report.');
      throw err;
    }
    return this.get(taskId);
  }

  async cancel(taskId: string, reason: string, actor: string): Promise<TaskView> {
    await this.load(taskId);
    await this.tasks.cancel(taskId, str('reason', reason, 1000), name('actor', actor));
    return this.get(taskId);
  }
}

export { ValidationError };
