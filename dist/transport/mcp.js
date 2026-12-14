/**
 * Minimal MCP (JSON-RPC 2.0) surface of the Shared Agent Transport — the planning agent's side only.
 *
 * Also exposes read-only project self-inspection tools (see `inspect.ts`; MONOLITH-SELF-001).
 * Exposes the planning agent's tools only: publish a task, get a task, list tasks, identify the instance, read reports
 * (latest, one revision, history), read the review state, submit review feedback and accept a report. There is
 * deliberately NO tool to approve, claim, report or cancel: those are the owner's and the executor's local CLI
 * operations, so a remote caller can propose work and review results but cannot authorize or execute anything.
 * Feedback is advisory within the approved task and never widens it.
 *
 * Transport-independent: `handleMcpMessage` maps one parsed JSON-RPC message to a response (or `null` for a
 * notification). Hand-written on purpose (initialize / ping / tools/list / tools/call only): no SDK dependency.
 */
import { DurableError } from '../durable/errors.js';
import { TransportError, assertTaskId } from './service.js';
import { InspectError } from './inspect.js';
export const SUPPORTED_PROTOCOLS = ['2025-06-18', '2025-03-26', '2024-11-05'];
export const SERVER_INFO = { name: 'monolith-core-agent-transport', version: '0.1.0' };
const STATUSES = ['published', 'approved', 'claimed', 'reported', 'changes_requested', 'accepted', 'failed', 'cancelled'];
export const TOOLS = [
    {
        name: 'publish_task',
        description: 'Publish a development task for the local executor (Claude Code) through MONOLITH Core. Idempotent: the same clientRef with the same content returns the same task. Publishing does NOT authorize execution; the owner must approve the task locally first.',
        inputSchema: {
            type: 'object',
            properties: {
                title: { type: 'string', maxLength: 200 },
                instructions: { type: 'string', maxLength: 20000, description: 'The complete task description for the executor.' },
                clientRef: { type: 'string', maxLength: 200, description: 'Stable reference you choose; makes retries idempotent.' },
                executor: { type: 'string', description: 'Intended executor. Default claude-code.' },
            },
            required: ['title', 'instructions'],
            additionalProperties: false,
        },
        annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    {
        name: 'get_task',
        description: 'Get a task by id: status (published, approved, claimed, reported = awaiting review, changes_requested, accepted, failed, cancelled), approval, claim, latest report and review state.',
        inputSchema: { type: 'object', properties: { taskId: { type: 'string' } }, required: ['taskId'], additionalProperties: false },
        annotations: { readOnlyHint: true, openWorldHint: false },
    },
    {
        name: 'list_tasks',
        description: 'List tasks, optionally filtered by status.',
        inputSchema: { type: 'object', properties: { status: { type: 'string', enum: STATUSES } }, additionalProperties: false },
        annotations: { readOnlyHint: true, openWorldHint: false },
    },
    {
        name: 'instance_info',
        description: 'Identify the MONOLITH Core instance this connection reaches (an opaque instance id, derived from the project path, never the path itself). Compare it with `monolith transport info` on the executor side.',
        inputSchema: { type: 'object', properties: {}, additionalProperties: false },
        annotations: { readOnlyHint: true, openWorldHint: false },
    },
    {
        name: 'get_report',
        description: 'Get a report of a task: the latest revision, or the one given by `revision`; null while there is none. A report is a statement by the executor, not verified Evidence. Includes the current review state.',
        inputSchema: { type: 'object', properties: { taskId: { type: 'string' }, revision: { type: 'integer', minimum: 1 } }, required: ['taskId'], additionalProperties: false },
        annotations: { readOnlyHint: true, openWorldHint: false },
    },
    {
        name: 'get_report_history',
        description: 'All report revisions of a task (oldest first, immutable) together with every review feedback entry and the review state.',
        inputSchema: { type: 'object', properties: { taskId: { type: 'string' } }, required: ['taskId'], additionalProperties: false },
        annotations: { readOnlyHint: true, openWorldHint: false },
    },
    {
        name: 'get_review_state',
        description: 'Current review state of a task (none, awaiting_review, changes_requested, accepted, not_reviewable), the revision under review and outstanding feedback.',
        inputSchema: { type: 'object', properties: { taskId: { type: 'string' } }, required: ['taskId'], additionalProperties: false },
        annotations: { readOnlyHint: true, openWorldHint: false },
    },
    {
        name: 'submit_review_feedback',
        description: 'Request changes on a report revision. Must name the LATEST revision (STALE_REVISION otherwise); write-once per revision. Feedback is advisory and applies only within the original owner-approved task: it grants no new scope, cannot reopen a cancelled or accepted task, and new objectives need separate owner authorization.',
        inputSchema: {
            type: 'object',
            properties: {
                taskId: { type: 'string' },
                revision: { type: 'integer', minimum: 1, description: 'The report revision being reviewed.' },
                comments: { type: 'string', maxLength: 20000, description: 'Actionable corrections within the approved task.' },
            },
            required: ['taskId', 'revision', 'comments'],
            additionalProperties: false,
        },
        annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    {
        name: 'accept_report',
        description: 'Accept a report revision (must be the latest). Acceptance finally closes the task; it cannot be undone through this interface.',
        inputSchema: {
            type: 'object',
            properties: { taskId: { type: 'string' }, revision: { type: 'integer', minimum: 1 }, comments: { type: 'string', maxLength: 20000 } },
            required: ['taskId', 'revision'],
            additionalProperties: false,
        },
        annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    {
        name: 'get_project_status',
        description: 'Read-only project status of MONOLITH itself: name, current story excerpt, active Missions, counts, governance result and ERROR-level blockers, observation time.',
        inputSchema: { type: 'object', properties: {}, additionalProperties: false },
        annotations: { readOnlyHint: true, openWorldHint: false },
    },
    {
        name: 'list_stories',
        description: 'List Stories declared in story-index.md (compact: id, title, REPORTED status, linked Missions, source path). Optional status substring filter and limit (default 50, max 100).',
        inputSchema: { type: 'object', properties: { status: { type: 'string', maxLength: 80 }, limit: { type: 'integer', minimum: 1, maximum: 100 } }, additionalProperties: false },
        annotations: { readOnlyHint: true, openWorldHint: false },
    },
    {
        name: 'get_story',
        description: 'Get one Story by id: title, lifecycle state, description (the story-index section, bounded), explicitly labelled Acceptance Criteria / Dependencies / References (null when not recorded; never generated), source path and version.',
        inputSchema: { type: 'object', properties: { id: { type: 'string', maxLength: 64 } }, required: ['id'], additionalProperties: false },
        annotations: { readOnlyHint: true, openWorldHint: false },
    },
    {
        name: 'list_adrs',
        description: 'List ADRs (id, title, status, path, supersedes). Does not load ADR content.',
        inputSchema: { type: 'object', properties: { limit: { type: 'integer', minimum: 1, maximum: 100 } }, additionalProperties: false },
        annotations: { readOnlyHint: true, openWorldHint: false },
    },
    {
        name: 'get_adr',
        description: 'Get one ADR by id (e.g. ADR-020): content (bounded; truncated flag and total size), source path and a content version hash.',
        inputSchema: { type: 'object', properties: { id: { type: 'string', maxLength: 16 } }, required: ['id'], additionalProperties: false },
        annotations: { readOnlyHint: true, openWorldHint: false },
    },
    {
        name: 'list_evidence',
        description: 'List Evidence records, newest first (id, story, claim, result, provenance, path). provenance REPORTED is an agent statement, not independent verification. Optional filters: result, storyId.',
        inputSchema: { type: 'object', properties: { result: { type: 'string', maxLength: 16 }, storyId: { type: 'string', maxLength: 64 }, limit: { type: 'integer', minimum: 1, maximum: 100 } }, additionalProperties: false },
        annotations: { readOnlyHint: true, openWorldHint: false },
    },
    {
        name: 'get_evidence',
        description: 'Get one Evidence record by id (EVD-NNNN), including its note. Negative results are shown as recorded.',
        inputSchema: { type: 'object', properties: { id: { type: 'string', maxLength: 16 } }, required: ['id'], additionalProperties: false },
        annotations: { readOnlyHint: true, openWorldHint: false },
    },
    {
        name: 'get_git_state',
        description: 'Fixed read-only Git summary: branch, HEAD sha, aggregate change counts (no file names), upstream ahead/behind, worktrees (names only), local branches.',
        inputSchema: { type: 'object', properties: {}, additionalProperties: false },
        annotations: { readOnlyHint: true, openWorldHint: false },
    },
    {
        name: 'list_missions',
        description: 'List Missions recorded in the operational state, newest first (id, title, lifecycle state, linked Story only when recorded, timestamps, checkpoint count, owner agent/branch). Optional filters: status (in_progress|completed|failed|cancelled), storyId; limit (default 50, max 100).',
        inputSchema: { type: 'object', properties: { status: { type: 'string', enum: ['in_progress', 'completed', 'failed', 'cancelled'] }, storyId: { type: 'string', maxLength: 64 }, limit: { type: 'integer', minimum: 1, maximum: 100 } }, additionalProperties: false },
        annotations: { readOnlyHint: true, openWorldHint: false },
    },
    {
        name: 'get_mission',
        description: 'Get one Mission by id (MIS-NNNN): lifecycle state, recorded transitions and checkpoints, final summary, and the remaining steps of the latest checkpoint (marked historical). Texts are agent-written data.',
        inputSchema: { type: 'object', properties: { id: { type: 'string', maxLength: 16 } }, required: ['id'], additionalProperties: false },
        annotations: { readOnlyHint: true, openWorldHint: false },
    },
    {
        name: 'get_blockers',
        description: 'Real obstacles: blockers (governance ERROR only), attention items (governance warnings, failed Evidence, conflicting in-progress Missions) and decisions awaiting the owner (proposed ADRs, Transport tasks awaiting approval or review). Unknown things are reported as unknown.',
        inputSchema: { type: 'object', properties: {}, additionalProperties: false },
        annotations: { readOnlyHint: true, openWorldHint: false },
    },
    {
        name: 'get_recent_activity',
        description: 'Recent recorded events, newest first: Mission start/checkpoint/finish, Evidence registration, Agent Transport task status changes. The response lists what is NOT journaled (`incomplete`). Optional: since (ISO-8601), limit (default 50, max 100).',
        inputSchema: { type: 'object', properties: { since: { type: 'string', maxLength: 40 }, limit: { type: 'integer', minimum: 1, maximum: 100 } }, additionalProperties: false },
        annotations: { readOnlyHint: true, openWorldHint: false },
    },
    {
        name: 'create_todo',
        description: 'WRITE: register an engineering TODO as a PROPOSAL in the Idea Store (not an approved decision; starts no Story or Mission). Idempotent: the same operationId with the same content returns the stored record (created:false); different content for a used operationId is a CONFLICT. Evidence ids must exist.',
        inputSchema: {
            type: 'object',
            properties: {
                operationId: { type: 'string', maxLength: 128, pattern: '^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$' },
                title: { type: 'string', maxLength: 300 },
                description: { type: 'string', maxLength: 100000 },
                todoType: { type: 'string', enum: ['bug', 'feature', 'tech-debt', 'docs', 'test', 'security', 'chore'] },
                priority: { type: 'string', enum: ['critical', 'high', 'medium', 'low', 'deferred'] },
                source: { type: 'string', maxLength: 200 },
                project: { type: 'string', maxLength: 100 },
                evidence: { type: 'array', items: { type: 'string', pattern: '^EVD-\\d{4,9}$' }, maxItems: 20 },
                context: { type: 'string', maxLength: 20000 },
            },
            required: ['operationId', 'title', 'description', 'todoType', 'priority'],
            additionalProperties: false,
        },
        annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    {
        name: 'list_todos',
        description: 'List registered TODOs, newest first (compact: id, title, type, priority, status, source, Evidence refs, excerpt). Optional filters: status, todoType, priority; limit (default 50, max 100). Read-only.',
        inputSchema: { type: 'object', properties: { status: { type: 'string', maxLength: 20 }, todoType: { type: 'string' }, priority: { type: 'string' }, limit: { type: 'integer', minimum: 1, maximum: 100 } }, additionalProperties: false },
        annotations: { readOnlyHint: true, openWorldHint: false },
    },
    {
        name: 'get_todo',
        description: 'Get one TODO by id (IDEA-NNN): all fields, full description (bounded) and the proposal note. Read-only.',
        inputSchema: { type: 'object', properties: { id: { type: 'string', maxLength: 16 } }, required: ['id'], additionalProperties: false },
        annotations: { readOnlyHint: true, openWorldHint: false },
    },
];
const rpcError = (id, code, message) => ({ jsonrpc: '2.0', id, error: { code, message } });
function toolText(value, isError = false) {
    return { content: [{ type: 'text', text: JSON.stringify(value) }], ...(isError ? { isError: true } : {}) };
}
/** Fixed, privacy-safe error text: a code and a short message, never a path, stack or stored content. */
function toolError(err) {
    if (err instanceof TransportError)
        return toolText({ error: err.code, message: err.message }, true);
    if (err instanceof DurableError) {
        const fixed = {
            TASK_NOT_FOUND: 'no such task.',
            TASK_EXISTS: 'the id is taken by different content.',
            VALIDATION: 'invalid input.',
        };
        return toolText({ error: err.code, message: fixed[err.code] ?? 'the store refused the operation.' }, true);
    }
    return toolText({ error: 'INTERNAL', message: 'unexpected error.' }, true);
}
function obj(v) {
    return typeof v === 'object' && v !== null && !Array.isArray(v) ? v : {};
}
const INSPECT_TOOLS = new Set(['list_missions', 'get_mission', 'get_blockers', 'get_recent_activity', 'get_project_status', 'list_stories', 'get_story', 'list_adrs', 'get_adr', 'list_evidence', 'get_evidence', 'get_git_state']);
async function callInspect(ins, name, args) {
    if (!ins)
        return toolText({ error: 'INSPECTION_UNAVAILABLE', message: 'project inspection is not enabled on this server.' }, true);
    try {
        switch (name) {
            case 'get_project_status': return toolText(await ins.getProjectStatusFull());
            case 'list_missions': return toolText(ins.listMissions(args));
            case 'get_mission': return toolText(ins.getMission(args));
            case 'get_blockers': return toolText(await ins.getBlockers());
            case 'get_recent_activity': return toolText(await ins.getRecentActivity(args));
            case 'list_stories': return toolText(ins.listStories(args));
            case 'get_story': return toolText(ins.getStory(args));
            case 'list_adrs': return toolText(ins.listAdrs(args));
            case 'get_adr': return toolText(ins.getAdr(args));
            case 'list_evidence': return toolText(ins.listEvidence(args));
            case 'get_evidence': return toolText(ins.getEvidence(args));
            default: return toolText(ins.getGitState());
        }
    }
    catch (err) {
        // Fixed codes and fixed messages only: never a path, stack or document text.
        if (err instanceof InspectError)
            return toolText({ error: err.code, message: err.message }, true);
        return toolText({ error: 'INTERNAL', message: 'unexpected error.' }, true);
    }
}
const TODO_TOOLS = new Set(['create_todo', 'list_todos', 'get_todo']);
function callTodo(todos, name, args) {
    if (!todos)
        return toolText({ error: 'TODO_UNAVAILABLE', message: 'TODO management is not enabled on this server.' }, true);
    try {
        return toolText(name === 'create_todo' ? todos.create(args) : name === 'list_todos' ? todos.list(args) : todos.get(args));
    }
    catch (err) {
        if (err instanceof InspectError)
            return toolText({ error: err.code, message: err.message }, true);
        return toolText({ error: 'INTERNAL', message: 'unexpected error.' }, true);
    }
}
async function callTool(svc, instanceId, name, args, ins, todos) {
    if (INSPECT_TOOLS.has(name))
        return callInspect(ins, name, args);
    if (TODO_TOOLS.has(name))
        return callTodo(todos, name, args);
    try {
        switch (name) {
            case 'publish_task': {
                const r = await svc.publish({
                    title: args.title,
                    instructions: args.instructions,
                    ...(args.clientRef !== undefined ? { clientRef: args.clientRef } : {}),
                    ...(args.executor !== undefined ? { executor: args.executor } : {}),
                    publisher: 'chatgpt', // the MCP surface is the planning agent's; a label, not authentication
                });
                return toolText(r);
            }
            case 'get_task':
                return toolText(await svc.get(assertTaskId(args.taskId)));
            case 'list_tasks': {
                const status = args.status;
                if (status !== undefined && !STATUSES.includes(status))
                    return toolText({ error: 'INVALID_INPUT', message: 'unknown status.' }, true);
                return toolText(await svc.list(status !== undefined ? { status: status } : {}));
            }
            case 'instance_info':
                return toolText({ instanceId, server: SERVER_INFO.name });
            case 'get_report': {
                const rev = args.revision;
                if (rev !== undefined && typeof rev !== 'number')
                    return toolText({ error: 'INVALID_INPUT', message: 'revision must be an integer.' }, true);
                return toolText(await svc.getReportRevision(assertTaskId(args.taskId), rev));
            }
            case 'get_report_history':
                return toolText(await svc.reportHistory(assertTaskId(args.taskId)));
            case 'get_review_state':
                return toolText(await svc.getReview(assertTaskId(args.taskId)));
            case 'submit_review_feedback':
            case 'accept_report': {
                if (typeof args.revision !== 'number')
                    return toolText({ error: 'INVALID_INPUT', message: 'revision must be an integer.' }, true);
                return toolText(await svc.submitReview(assertTaskId(args.taskId), {
                    revision: args.revision,
                    verdict: name === 'accept_report' ? 'accepted' : 'changes_requested',
                    reviewer: 'chatgpt', // a label, not authentication (same as publisher)
                    ...(typeof args.comments === 'string' ? { comments: args.comments } : {}),
                }));
            }
            default:
                return toolText({ error: 'UNKNOWN_TOOL', message: 'unknown tool.' }, true);
        }
    }
    catch (err) {
        return toolError(err);
    }
}
/** One JSON-RPC message in, one response out; `null` for a notification (no response is sent). */
export async function handleMcpMessage(svc, instanceId, msg, inspector, todos) {
    const m = obj(msg);
    const hasId = m.id !== undefined;
    const id = typeof m.id === 'string' || typeof m.id === 'number' ? m.id : null;
    if (m.jsonrpc !== '2.0' || typeof m.method !== 'string')
        return hasId ? rpcError(id, -32600, 'Invalid Request') : null;
    if (!hasId)
        return null; // notification (e.g. notifications/initialized)
    const params = obj(m.params);
    switch (m.method) {
        case 'initialize': {
            const asked = params.protocolVersion;
            const protocolVersion = SUPPORTED_PROTOCOLS.includes(asked) ? asked : SUPPORTED_PROTOCOLS[0];
            return { jsonrpc: '2.0', id, result: { protocolVersion, capabilities: { tools: { listChanged: false } }, serverInfo: SERVER_INFO } };
        }
        case 'ping':
            return { jsonrpc: '2.0', id, result: {} };
        case 'tools/list':
            return { jsonrpc: '2.0', id, result: { tools: todos ? TOOLS : TOOLS.filter((t) => !TODO_TOOLS.has(t.name)) } };
        case 'tools/call': {
            if (typeof params.name !== 'string')
                return rpcError(id, -32602, 'Invalid params');
            return { jsonrpc: '2.0', id, result: await callTool(svc, instanceId, params.name, obj(params.arguments), inspector, todos) };
        }
        default:
            return rpcError(id, -32601, 'Method not found');
    }
}
