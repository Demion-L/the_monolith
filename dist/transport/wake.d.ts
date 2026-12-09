/**
 * Safe wake-up for an idle Claude Code session (AGENT-COMM-001B). Opt-in: it runs only if the owner installed the
 * `asyncRewake` hook (`monolith hook print-config --wake`).
 *
 * WAKE-UP IS NOTIFICATION ONLY. The waiter polls the durable task state (read-only; creates no store, claims, approves,
 * publishes or enrols nothing) and, when a task for this executor becomes owner-approved-and-unclaimed or receives
 * `changes_requested` feedback, exits with code 2 and a short factual message. Whatever happens next is governed by the
 * existing claim check (`NOT_APPROVED`, `WRONG_EXECUTOR`, lease), Managed Execution and the host's permission rules.
 *
 * Safety properties:
 *   - one waiter per (project, session): an exclusively created lock file holding the PID; a live holder makes a
 *     second waiter exit silently, a dead holder is taken over;
 *   - each (task, status, updatedAt) wakes at most once per session (persisted `notified` set), so an agent that
 *     ignores the notice is not woken again and a failing store cannot cause a wake loop;
 *   - bounded lifetime (`maxMs`) and it exits when its parent (Claude Code) is gone; Stop re-arms it after a wake;
 *   - errors never wake: a store that cannot be read is treated as "nothing new".
 * State lives in the OS temp directory (never in the repository) and holds only task ids, statuses and timestamps.
 */
export declare const WAKE_DISABLE_ENV = "MONOLITH_WAKE";
export declare const WAKE_EXIT_CODE = 2;
export interface WakeItem {
    key: string;
    taskId: string;
    status: 'approved' | 'changes_requested';
    title: string;
    approval?: {
        by: string | null;
        at: string | null;
    };
}
/** Tasks for `executor` that currently warrant a notification. Read-only; any failure yields []. */
export declare function collectWakeItems(projectDir: string, executor?: string): Promise<WakeItem[]>;
/** The notification. Facts and identifiers only: no instruction to claim or execute, titles are marked as data. */
export declare function renderWakeMessage(items: WakeItem[], executor?: string): string;
export declare function wakeStatePaths(projectDir: string, sessionId: string, base?: string): {
    lock: string;
    state: string;
};
/** Exclusive create; a live holder wins, a dead one is replaced once. Returns a release function, or null. */
export declare function acquireWaiterLock(lock: string, pid?: number): (() => void) | null;
export interface WaiterOptions {
    projectDir: string;
    sessionId: string;
    executor?: string;
    intervalMs?: number;
    /** Maximum lifetime of one waiter; Stop starts a new one. */
    maxMs?: number;
    parentPid?: number;
    stateBase?: string;
    env?: NodeJS.ProcessEnv;
    sleep?: (ms: number) => Promise<void>;
}
/** Exit 2 + message when something new needs the executor's attention; exit 0 silently otherwise. */
export declare function runWaiter(o: WaiterOptions): Promise<{
    exit: 0 | 2;
    message?: string;
}>;
//# sourceMappingURL=wake.d.ts.map