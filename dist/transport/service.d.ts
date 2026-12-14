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
export declare const ACCEPT_CLOSER = "transport-accept";
export declare const TITLE_MAX = 200;
export declare const INSTRUCTIONS_MAX = 20000;
export declare const REPORT_SUMMARY_MAX = 3000;
export declare const REPORT_DETAILS_MAX = 20000;
export type TransportErrorCode = 'INVALID_INPUT' | 'NOT_A_TRANSPORT_TASK' | 'NOT_APPROVED' | 'WRONG_EXECUTOR' | 'NOT_CLAIM_OWNER' | 'ALREADY_CLOSED' | 'INVALID_REVIEW_STATE' | 'STALE_REVISION' | 'REVISION_CONFLICT';
export declare class TransportError extends Error {
    readonly code: TransportErrorCode;
    constructor(code: TransportErrorCode, message: string);
}
/** Observable transport status. Derived from the durable state, never stored separately. */
export type TransportStatus = 'published' | 'approved' | 'claimed' | 'reported' | 'changes_requested' | 'accepted' | 'failed' | 'cancelled';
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
export declare const REPORT_PREFIX = "report.";
export declare const FEEDBACK_PREFIX = "feedback.";
export declare const FEEDBACK_COMMENTS_MAX = 20000;
export declare const MAX_REVISIONS = 50;
export type ReviewState = 'none' | 'awaiting_review' | 'changes_requested' | 'accepted' | 'not_reviewable';
export type ReviewVerdict = 'changes_requested' | 'accepted';
/** What a review may and may not do. Shown to the executor with every feedback entry. */
export declare const FEEDBACK_NOTICE = "Review feedback is advisory and applies only within the original approved task. It grants no new scope: new objectives, architectural changes or destructive actions need separate owner authorization.";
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
     * Publishes the next report revision. Only the current claim holder can report; the first report and every report
     * after `changes_requested` creates a NEW immutable revision (earlier ones are never touched). The task stays open
     * for review: it is closed only by an accepted review. An identical retry of the latest revision is idempotent;
     * a concurrent different report for the same slot is a `REVISION_CONFLICT`. A `failed` outcome ends the task as before.
     * A report is a statement (`REPORTED`), not verification.
     */
    report(taskId: string, opts: ReportInput): Promise<TaskView>;
    private guarded;
    /** All report revisions, oldest first. Legacy single-report tasks yield one entry. */
    reportHistory(taskId: string): Promise<{
        taskId: string;
        status: TransportStatus;
        reports: ReportView[];
        feedback: FeedbackView[];
        review: ReviewSummary;
    }>;
    /** One revision (default: the latest). `report` is null if there is none. */
    getReportRevision(taskId: string, revision?: number): Promise<{
        taskId: string;
        status: TransportStatus;
        report: ReportView | null;
        review: ReviewSummary;
    }>;
    /** Feedback entries and the review state: what the executor reads before correcting. */
    getReview(taskId: string): Promise<{
        taskId: string;
        status: TransportStatus;
        review: ReviewSummary;
        feedback: FeedbackView[];
    }>;
    /**
     * Reviewer verdict on a report revision (planning agent via MCP, or the owner via CLI). Never authorizes anything:
     * it needs an owner-approved, open task, targets exactly the latest revision, and cannot reopen a closed task.
     * Identical retries are idempotent; a different verdict for an already reviewed revision is a `REVISION_CONFLICT`.
     */
    submitReview(taskId: string, input: {
        revision: number;
        verdict: ReviewVerdict;
        reviewer: string;
        comments?: string;
    }): Promise<{
        created: boolean;
        closePending: boolean;
        task: TaskView;
        feedback: FeedbackView;
    }>;
    /**
     * Closes the Durable Task after the reviewer accepted the latest revision (TRANSPORT-ACCEPT-001). This is a transport
     * lifecycle step only: it completes the transport's own Durable Task and touches no Mission, Story or Evidence.
     * It uses the normal fenced path: the transport takes a lease as `transport-accept` (a fresh epoch, which fences any
     * earlier holder) and completes with that fence. A concurrent duplicate takes over the lease and fences the first closer,
     * so exactly one `task.completed` is written. If a live lease of someone else blocks it, the acceptance stays recorded
     * and an identical `accepted` retry completes the close. A cancelled or failed task is never turned into a success.
     */
    private closeAccepted;
    cancel(taskId: string, reason: string, actor: string): Promise<TaskView>;
}
export { ValidationError };
//# sourceMappingURL=service.d.ts.map