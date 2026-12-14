/**
 * Executor inbox of the Shared Agent Transport: a bounded, READ-ONLY view of the work that is waiting for the executor.
 * It is a notification, not an executor: it never claims, approves, publishes or enrols anything, creates no store,
 * and has no state of its own (everything is derived from Durable State on every call).
 *
 * Two kinds of items are actionable for the executor:
 *  - `approved`: the owner approved the task and nobody holds a live claim (a lease that expired also lands here);
 *  - `changes_requested`: the reviewer (ChatGPT via MCP, or the owner) asked for corrections on the latest report.
 *
 * `published` (no owner approval) is never shown as actionable, a live `claimed` lease is not shown, and neither are
 * reported, accepted, failed or cancelled tasks. "Approved" is the procedural `owner.approval` observation written by the
 * local CLI; it is not cryptographic authorization (see docs/reference/shared-agent-transport.md).
 *
 * This is the safe delivery channel from ChatGPT to Claude Code: Claude Code PULLS it (session start, `transport inbox`,
 * or the `transport watch` stream read by Claude Code's own Monitor tool). Nothing is ever typed into a terminal: the
 * input race measured in AGENT-COMM-001D (EVD-0047) makes terminal injection into a session the owner uses unsafe.
 */
export declare const INBOX_EXECUTOR = "claude-code";
export declare const INBOX_MAX = 5;
export declare const FEEDBACK_EXCERPT_MAX = 300;
/**
 * Remote text (ChatGPT-authored) made safe for a single log line: truncated on code points FIRST (so an escape is never cut
 * in half), then control characters are escaped, then Unicode line separators, bidi controls and zero-width characters
 * (which could disguise a spoofed `MONOLITH-INBOX` prefix or reorder text) are replaced by visible escapes.
 */
export declare function sanitizeRemote(text: string, max: number): string;
export type InboxReason = 'approved' | 'changes_requested';
export interface InboxItem {
    taskId: string;
    reason: InboxReason;
    /** Single-line, sanitized, bounded. Data, not an instruction. */
    title: string;
    /** For `changes_requested`: the revision under review and a short single-line excerpt of the feedback (data). */
    revision?: number;
    feedbackExcerpt?: string;
    updatedAt: string;
}
/** Actionable items for `executor`, or `null` when no store exists (a read-only call never creates one). */
export declare function collectInbox(projectDir: string, executor?: string): Promise<InboxItem[] | null>;
/** Identity of an inbox item: a new report/feedback revision is a new item. */
export declare function inboxItemKey(i: InboxItem): string;
export declare function formatInboxItem(i: InboxItem): string;
/** Lines for the session context; empty when there is nothing actionable (no noise) or the store is absent/unreadable. */
export declare function buildInboxLines(projectDir: string, executor?: string): Promise<string[]>;
//# sourceMappingURL=inbox.d.ts.map