/**
 * Manual Idea Capture (IDEA-001A) — types.
 *
 * An idea is a deferred thought saved without leaving the current task. It is
 * NOT a task, a hypothesis or a Durable State record: it does not touch
 * `active.md`, `state.json` or any mission.
 */
export declare const IDEA_STATUSES: readonly ["inbox", "planned", "archived"];
export type IdeaStatus = (typeof IDEA_STATUSES)[number];
export interface Idea {
    /** `IDEA-NNN` (at least three digits; grows past 999). Never reused while its file exists. */
    id: string;
    /** Single line. */
    title: string;
    /** Free text, stored verbatim (newlines, markdown, CRLF preserved). */
    description: string;
    /** ISO-8601 UTC timestamp, set once at creation. */
    createdAt: string;
    status: IdeaStatus;
    context?: string;
    tags?: string[];
    /**
     * KA-001: project-relative files (or directories, ending in `/`) of the
     * independent knowledge artifact this idea registers. Optional; an idea
     * without `paths` attributes nothing in `monolith brief`.
     */
    paths?: string[];
    /**
     * Engineering TODO metadata. Present only on a TODO; an ordinary idea has none and is stored exactly as before.
     * A TODO is a PROPOSAL record: registering it approves nothing, and starts no Story or Mission.
     */
    todo?: TodoMeta;
}
export declare const TODO_TYPES: readonly ["bug", "feature", "tech-debt", "docs", "test", "security", "chore"];
export type TodoType = (typeof TODO_TYPES)[number];
export declare const TODO_PRIORITIES: readonly ["critical", "high", "medium", "low", "deferred"];
export type TodoPriority = (typeof TODO_PRIORITIES)[number];
export interface TodoMeta {
    /** Caller-chosen idempotency key: the same key with the same content never creates a second record. */
    operationId: string;
    todoType: TodoType;
    priority: TodoPriority;
    /** Who or what proposed it (a label, not authentication). */
    source: string;
    project?: string;
    /** `EVD-NNNN` references, as given. The store does not resolve them. */
    evidence: string[];
    /** Always true: the record is a proposal, not an approved engineering decision. */
    proposal: true;
}
/** What a caller supplies for a TODO (`proposal` is always set by the store). */
export interface NewTodo {
    operationId: string;
    todoType: TodoType;
    priority: TodoPriority;
    source: string;
    project?: string;
    evidence?: string[];
}
/** What a caller supplies; `id`, `createdAt` and `status` are assigned by the store. */
export interface NewIdea {
    title: string;
    description: string;
    context?: string;
    paths?: string[];
    todo?: NewTodo;
}
/** Limits are protective ceilings (a CLI argument, not a document store). */
export declare const IDEA_LIMITS: {
    readonly title: 300;
    readonly description: 100000;
    readonly context: 20000;
    /** KA-001: at most this many `paths` per idea, each at most `pathLength` characters. */
    readonly paths: 20;
    readonly pathLength: 300;
    /** TODO metadata ceilings. */
    readonly operationId: 128;
    readonly todoSource: 200;
    readonly todoProject: 100;
    readonly todoEvidence: 20;
    /** Upper bound of one idea file, in bytes (frontmatter + body). */
    readonly fileBytes: number;
};
export type IdeaErrorCode = 'IDEA_INVALID_INPUT' | 'IDEA_INVALID_ID' | 'IDEA_NOT_FOUND' | 'IDEA_CORRUPT' | 'IDEA_UNSAFE_PATH' | 'IDEA_NOT_INITIALIZED' | 'IDEA_ID_EXHAUSTED' | 'IDEA_CONFLICT';
export declare class IdeaError extends Error {
    readonly code: IdeaErrorCode;
    constructor(code: IdeaErrorCode, message: string, options?: {
        cause?: unknown;
    });
}
/** One directory entry of `list`: a readable idea, or a file that could not be read as one. */
export type IdeaEntry = {
    ok: true;
    idea: Idea;
} | {
    ok: false;
    id: string;
    code: 'IDEA_CORRUPT' | 'IDEA_UNSAFE_PATH';
    reason: string;
};
//# sourceMappingURL=types.d.ts.map