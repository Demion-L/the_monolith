/**
 * Approved-task inbox for the SessionStart hook: a bounded, READ-ONLY listing of transport tasks the owner approved and
 * nobody has claimed. It is a notification, not an executor: it never claims, approves, publishes or enrols anything,
 * creates no store, and has no state of its own (the list is derived from Durable State on every call).
 *
 * Only status `approved` is listed. `published` (no owner approval) is never shown as actionable, a live `claimed` lease
 * is not shown, and neither are closed tasks. "Approved" is the procedural `owner.approval` observation written by the
 * local CLI; it is not cryptographic authorization (see docs/reference/shared-agent-transport.md).
 */
export declare const INBOX_EXECUTOR = "claude-code";
export declare const INBOX_MAX = 5;
/** Lines for the session context; empty when there is nothing approved (no noise) or the store is absent/unreadable. */
export declare function buildInboxLines(projectDir: string, executor?: string): Promise<string[]>;
//# sourceMappingURL=inbox.d.ts.map