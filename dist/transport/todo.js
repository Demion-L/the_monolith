/**
 * TODO management over the existing Core MCP (create_todo / list_todos / get_todo).
 *
 * A TODO is an Idea-Store record with fixed-schema metadata (`src/ideas/`): there is no second registry and no path argument.
 * `create_todo` is the ONLY write here and is declared as a write tool. It registers a PROPOSAL: it approves nothing and starts
 * no Story or Mission. Evidence ids must exist. Idempotency is by `operationId` (cross-process safe, see `addIdea`).
 */
import { MAX_EVIDENCE_FILE_BYTES, parseEvidence } from '../handover/evidence.js';
import { readProjectFile } from '../root/index.js';
import { IdeaError, TODO_PRIORITIES, TODO_TYPES, addTodo, getTodo, ideaStore, listTodos } from '../ideas/index.js';
import { InspectError, MAX_CONTENT_CHARS, MAX_LIST_ITEMS, DEFAULT_LIST_ITEMS } from './inspect.js';
const IDEA_ID = /^IDEA-\d{3,9}$/;
const EVIDENCE_ID = /^EVD-\d{4,9}$/;
const CREATE_KEYS = new Set(['title', 'description', 'operationId', 'todoType', 'priority', 'source', 'project', 'evidence', 'context']);
const NOTE = 'Proposal record in the Idea Store, not an approved engineering decision. Registering it started no Story or Mission and authorizes no work.';
function only(args, allowed) {
    for (const k of Object.keys(args))
        if (!allowed.has(k))
            throw new InspectError('INVALID_INPUT', `unknown argument "${k.slice(0, 40)}".`);
}
/** IdeaError -> fixed codes. Only validation/conflict text (which carries no path) is passed through. */
function mapped(err) {
    if (err instanceof InspectError)
        throw err;
    if (err instanceof IdeaError) {
        if (err.code === 'IDEA_INVALID_INPUT')
            throw new InspectError('INVALID_INPUT', err.message);
        if (err.code === 'IDEA_CONFLICT')
            throw new InspectError('CONFLICT', err.message);
        if (err.code === 'IDEA_NOT_FOUND' || err.code === 'IDEA_INVALID_ID')
            throw new InspectError('NOT_FOUND', 'no such TODO.');
        throw new InspectError('SOURCE_UNAVAILABLE', 'the Idea Store is not available for this operation.');
    }
    throw err;
}
export class TodoTools {
    projectRoot;
    constructor(projectRoot) {
        this.projectRoot = projectRoot;
    }
    view(i, monolithRoot, full) {
        const t = i.todo;
        return {
            id: i.id,
            title: i.title,
            todoType: t.todoType,
            priority: t.priority,
            status: i.status,
            source: t.source,
            project: t.project ?? null,
            sourceNote: 'source is an unauthenticated label supplied by the caller',
            evidence: t.evidence,
            operationId: t.operationId,
            createdAt: i.createdAt,
            proposal: true,
            path: `${monolithRoot}/memory/long-term/ideas/${i.id}.md`,
            ...(full
                ? { description: i.description.slice(0, MAX_CONTENT_CHARS), descriptionTruncated: i.description.length > MAX_CONTENT_CHARS, context: i.context ?? null, note: NOTE }
                : { excerpt: i.description.slice(0, 300) }),
        };
    }
    create(args) {
        only(args, CREATE_KEYS);
        const evidence = args.evidence;
        try {
            const store = ideaStore(this.projectRoot);
            // A repeat of an already registered operationId is answered by the store (same content -> same record) without re-checking Evidence.
            const repeat = typeof args.operationId === 'string' && listTodos(store).some((t) => t.todo.operationId === args.operationId);
            if (!repeat && Array.isArray(evidence)) {
                // Existence by direct lookup of the one validated id (no listing ceiling); the id pattern keeps it a plain file name.
                const exists = (e) => {
                    if (typeof e !== 'string' || !EVIDENCE_ID.test(e))
                        return false;
                    const r = readProjectFile(this.projectRoot, `${store.monolithRoot}/memory/long-term/verification/${e}.json`, { maxBytes: MAX_EVIDENCE_FILE_BYTES, allowEmpty: false, strictUtf8: true });
                    return r.ok && parseEvidence(r.content, e) !== null; // a real, parseable record whose id matches, as get_evidence would read it
                };
                const missing = evidence.filter((e) => !exists(e));
                if (missing.length > 0)
                    throw new InspectError('INVALID_INPUT', `unknown Evidence id: ${missing.slice(0, 5).map((m) => String(m).slice(0, 20)).join(', ')}.`);
            }
            const r = addTodo(store, {
                title: args.title,
                description: args.description,
                ...(args.context !== undefined ? { context: args.context } : {}),
                todo: {
                    operationId: args.operationId,
                    todoType: args.todoType,
                    priority: args.priority,
                    source: (args.source ?? 'chatgpt'), // a label, not authentication (same as publisher/reviewer)
                    ...(args.project !== undefined ? { project: args.project } : {}),
                    ...(evidence !== undefined ? { evidence: evidence } : {}),
                },
            });
            return { saved: true, created: r.created, ...this.view(r.idea, store.monolithRoot, true) };
        }
        catch (err) {
            return mapped(err);
        }
    }
    list(args) {
        only(args, new Set(['status', 'todoType', 'priority', 'limit']));
        const { status, todoType, priority, limit } = args;
        if (todoType !== undefined && !TODO_TYPES.includes(todoType))
            throw new InspectError('INVALID_INPUT', `todoType must be one of ${TODO_TYPES.join(' | ')}.`);
        if (priority !== undefined && !TODO_PRIORITIES.includes(priority))
            throw new InspectError('INVALID_INPUT', `priority must be one of ${TODO_PRIORITIES.join(' | ')}.`);
        if (status !== undefined && typeof status !== 'string')
            throw new InspectError('INVALID_INPUT', 'status must be a string.');
        if (limit !== undefined && (typeof limit !== 'number' || !Number.isInteger(limit) || limit < 1))
            throw new InspectError('INVALID_INPUT', 'limit must be a positive integer.');
        const n = Math.min(limit ?? DEFAULT_LIST_ITEMS, MAX_LIST_ITEMS);
        try {
            const store = ideaStore(this.projectRoot);
            const all = listTodos(store)
                .filter((i) => (status === undefined || i.status === status) && (todoType === undefined || i.todo.todoType === todoType) && (priority === undefined || i.todo.priority === priority))
                .reverse(); // newest first
            return { items: all.slice(0, n).map((i) => this.view(i, store.monolithRoot, false)), total: all.length, truncated: all.length > n };
        }
        catch (err) {
            return mapped(err);
        }
    }
    get(args) {
        only(args, new Set(['id']));
        if (typeof args.id !== 'string' || !IDEA_ID.test(args.id))
            throw new InspectError('INVALID_INPUT', 'id is not a valid identifier.');
        try {
            const store = ideaStore(this.projectRoot);
            return this.view(getTodo(store, args.id), store.monolithRoot, true);
        }
        catch (err) {
            return mapped(err);
        }
    }
}
