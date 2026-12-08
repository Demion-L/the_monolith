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
import { ValidationError } from '../durable/errors.js';
import type { DurableTasks, Fence } from '../durable/runtime.js';
export declare const TRANSPORT_KIND = "agent-transport.task";
export declare const APPROVAL_KEY = "owner.approval";
export declare const TITLE_MAX = 200;
export declare const INSTRUCTIONS_MAX = 20000;
export declare const REPORT_SUMMARY_MAX = 3000;
export declare const REPORT_DETAILS_MAX = 20000;
export type TransportErrorCode = 'INVALID_INPUT' | 'NOT_A_TRANSPORT_TASK' | 'NOT_APPROVED' | 'WRONG_EXECUTOR' | 'NOT_CLAIM_OWNER' | 'ALREADY_CLOSED';
export declare class TransportError extends Error {
    readonly code: TransportErrorCode;
    constructor(code: TransportErrorCode, message: string);
}
/** Observable transport status. Derived from the durable state, never stored separately. */
export type TransportStatus = 'published' | 'approved' | 'claimed' | 'reported' | 'failed' | 'cancelled';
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
    approval: {
        approved: boolean;
        by: string | null;
        at: string | null;
    };
    claim: {
        owner: string;
        epoch: number;
        leaseUntil: string;
        live: boolean;
    } | null;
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
export declare function assertTaskId(v: unknown): string;
/** Deterministic id: the same clientRef always addresses the same task; without one the content decides. */
export declare function transportTaskId(input: {
    clientRef?: string;
    title: string;
    instructions: string;
    executor: string;
}): string;
export declare class TransportService {
    private readonly tasks;
    private readonly now;
    constructor(tasks: DurableTasks, now?: () => Date);
    private load;
    private view;
    /** Publishes a task. Idempotent: the same request returns the same task with `created: false`. */
    publish(input: PublishInput): Promise<{
        created: boolean;
        task: TaskView;
    }>;
    get(taskId: string): Promise<TaskView>;
    list(filter?: {
        status?: TransportStatus;
        executor?: string;
    }): Promise<TaskListItem[]>;
    /** The report of a task, or `null` while there is none. */
    getReport(taskId: string): Promise<{
        taskId: string;
        status: TransportStatus;
        report: ReportView | null;
    }>;
    /** Owner decision, local CLI only. Records that the owner allows this task to be claimed for execution. */
    approve(taskId: string, by: string): Promise<TaskView>;
    /**
     * Acknowledge and take the task. Needs the owner's approval and the right executor. Exactly one live claim
     * can exist (`LEASE_HELD` for the loser); an expired or released lease can be taken over, which fences the old holder.
     */
    claim(taskId: string, opts: {
        executor: string;
        owner: string;
        leaseMs?: number;
    }): Promise<{
        fence: Fence;
        task: TaskView;
    }>;
    /** Extends the lease of the current holder. */
    heartbeat(taskId: string, owner: string, leaseMs?: number): Promise<void>;
    private fenceFor;
    /**
     * Final report by the current claim holder. It records a statement (`REPORTED`) and closes only the transport
     * task: no Mission is touched and nothing is verified.
     */
    report(taskId: string, opts: {
        owner: string;
        outcome: 'completed' | 'failed';
        summary: string;
        details?: string;
    }): Promise<TaskView>;
    cancel(taskId: string, reason: string, actor: string): Promise<TaskView>;
}
export { ValidationError };
//# sourceMappingURL=service.d.ts.map