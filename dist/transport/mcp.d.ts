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
import { TransportService } from './service.js';
import type { TransportStatus } from './service.js';
import type { TodoTools } from './todo.js';
import type { ProjectInspector } from './inspect.js';
export declare const SUPPORTED_PROTOCOLS: readonly ["2025-06-18", "2025-03-26", "2024-11-05"];
export declare const SERVER_INFO: {
    name: string;
    version: string;
};
type Id = string | number | null;
export interface RpcResponse {
    jsonrpc: '2.0';
    id: Id;
    result?: unknown;
    error?: {
        code: number;
        message: string;
    };
}
export declare const TOOLS: readonly [{
    readonly name: "publish_task";
    readonly description: "Publish a development task for the local executor (Claude Code) through MONOLITH Core. Idempotent: the same clientRef with the same content returns the same task. Publishing does NOT authorize execution; the owner must approve the task locally first.";
    readonly inputSchema: {
        readonly type: "object";
        readonly properties: {
            readonly title: {
                readonly type: "string";
                readonly maxLength: 200;
            };
            readonly instructions: {
                readonly type: "string";
                readonly maxLength: 20000;
                readonly description: "The complete task description for the executor.";
            };
            readonly clientRef: {
                readonly type: "string";
                readonly maxLength: 200;
                readonly description: "Stable reference you choose; makes retries idempotent.";
            };
            readonly executor: {
                readonly type: "string";
                readonly description: "Intended executor. Default claude-code.";
            };
        };
        readonly required: readonly ["title", "instructions"];
        readonly additionalProperties: false;
    };
    readonly annotations: {
        readonly readOnlyHint: false;
        readonly destructiveHint: false;
        readonly idempotentHint: true;
        readonly openWorldHint: false;
    };
}, {
    readonly name: "get_task";
    readonly description: "Get a task by id: status (published, approved, claimed, reported = awaiting review, changes_requested, accepted, failed, cancelled), approval, claim, latest report and review state.";
    readonly inputSchema: {
        readonly type: "object";
        readonly properties: {
            readonly taskId: {
                readonly type: "string";
            };
        };
        readonly required: readonly ["taskId"];
        readonly additionalProperties: false;
    };
    readonly annotations: {
        readonly readOnlyHint: true;
        readonly openWorldHint: false;
    };
}, {
    readonly name: "list_tasks";
    readonly description: "List tasks, optionally filtered by status.";
    readonly inputSchema: {
        readonly type: "object";
        readonly properties: {
            readonly status: {
                readonly type: "string";
                readonly enum: TransportStatus[];
            };
        };
        readonly additionalProperties: false;
    };
    readonly annotations: {
        readonly readOnlyHint: true;
        readonly openWorldHint: false;
    };
}, {
    readonly name: "instance_info";
    readonly description: "Identify the MONOLITH Core instance this connection reaches (an opaque instance id, derived from the project path, never the path itself). Compare it with `monolith transport info` on the executor side.";
    readonly inputSchema: {
        readonly type: "object";
        readonly properties: {};
        readonly additionalProperties: false;
    };
    readonly annotations: {
        readonly readOnlyHint: true;
        readonly openWorldHint: false;
    };
}, {
    readonly name: "get_report";
    readonly description: "Get a report of a task: the latest revision, or the one given by `revision`; null while there is none. A report is a statement by the executor, not verified Evidence. Includes the current review state.";
    readonly inputSchema: {
        readonly type: "object";
        readonly properties: {
            readonly taskId: {
                readonly type: "string";
            };
            readonly revision: {
                readonly type: "integer";
                readonly minimum: 1;
            };
        };
        readonly required: readonly ["taskId"];
        readonly additionalProperties: false;
    };
    readonly annotations: {
        readonly readOnlyHint: true;
        readonly openWorldHint: false;
    };
}, {
    readonly name: "get_report_history";
    readonly description: "All report revisions of a task (oldest first, immutable) together with every review feedback entry and the review state.";
    readonly inputSchema: {
        readonly type: "object";
        readonly properties: {
            readonly taskId: {
                readonly type: "string";
            };
        };
        readonly required: readonly ["taskId"];
        readonly additionalProperties: false;
    };
    readonly annotations: {
        readonly readOnlyHint: true;
        readonly openWorldHint: false;
    };
}, {
    readonly name: "get_review_state";
    readonly description: "Current review state of a task (none, awaiting_review, changes_requested, accepted, not_reviewable), the revision under review and outstanding feedback.";
    readonly inputSchema: {
        readonly type: "object";
        readonly properties: {
            readonly taskId: {
                readonly type: "string";
            };
        };
        readonly required: readonly ["taskId"];
        readonly additionalProperties: false;
    };
    readonly annotations: {
        readonly readOnlyHint: true;
        readonly openWorldHint: false;
    };
}, {
    readonly name: "submit_review_feedback";
    readonly description: "Request changes on a report revision. Must name the LATEST revision (STALE_REVISION otherwise); write-once per revision. Feedback is advisory and applies only within the original owner-approved task: it grants no new scope, cannot reopen a cancelled or accepted task, and new objectives need separate owner authorization.";
    readonly inputSchema: {
        readonly type: "object";
        readonly properties: {
            readonly taskId: {
                readonly type: "string";
            };
            readonly revision: {
                readonly type: "integer";
                readonly minimum: 1;
                readonly description: "The report revision being reviewed.";
            };
            readonly comments: {
                readonly type: "string";
                readonly maxLength: 20000;
                readonly description: "Actionable corrections within the approved task.";
            };
        };
        readonly required: readonly ["taskId", "revision", "comments"];
        readonly additionalProperties: false;
    };
    readonly annotations: {
        readonly readOnlyHint: false;
        readonly destructiveHint: false;
        readonly idempotentHint: true;
        readonly openWorldHint: false;
    };
}, {
    readonly name: "accept_report";
    readonly description: "Accept a report revision (must be the latest). Acceptance finally closes the task; it cannot be undone through this interface.";
    readonly inputSchema: {
        readonly type: "object";
        readonly properties: {
            readonly taskId: {
                readonly type: "string";
            };
            readonly revision: {
                readonly type: "integer";
                readonly minimum: 1;
            };
            readonly comments: {
                readonly type: "string";
                readonly maxLength: 20000;
            };
        };
        readonly required: readonly ["taskId", "revision"];
        readonly additionalProperties: false;
    };
    readonly annotations: {
        readonly readOnlyHint: false;
        readonly destructiveHint: false;
        readonly idempotentHint: true;
        readonly openWorldHint: false;
    };
}, {
    readonly name: "get_project_status";
    readonly description: "Read-only project status of MONOLITH itself: name, current story excerpt, active Missions, counts, governance result and ERROR-level blockers, observation time.";
    readonly inputSchema: {
        readonly type: "object";
        readonly properties: {};
        readonly additionalProperties: false;
    };
    readonly annotations: {
        readonly readOnlyHint: true;
        readonly openWorldHint: false;
    };
}, {
    readonly name: "list_stories";
    readonly description: "List Stories declared in story-index.md (compact: id, title, REPORTED status, linked Missions, source path). Optional status substring filter and limit (default 50, max 100).";
    readonly inputSchema: {
        readonly type: "object";
        readonly properties: {
            readonly status: {
                readonly type: "string";
                readonly maxLength: 80;
            };
            readonly limit: {
                readonly type: "integer";
                readonly minimum: 1;
                readonly maximum: 100;
            };
        };
        readonly additionalProperties: false;
    };
    readonly annotations: {
        readonly readOnlyHint: true;
        readonly openWorldHint: false;
    };
}, {
    readonly name: "get_story";
    readonly description: "Get one Story by id: title, lifecycle state, description (the story-index section, bounded), explicitly labelled Acceptance Criteria / Dependencies / References (null when not recorded; never generated), source path and version.";
    readonly inputSchema: {
        readonly type: "object";
        readonly properties: {
            readonly id: {
                readonly type: "string";
                readonly maxLength: 64;
            };
        };
        readonly required: readonly ["id"];
        readonly additionalProperties: false;
    };
    readonly annotations: {
        readonly readOnlyHint: true;
        readonly openWorldHint: false;
    };
}, {
    readonly name: "list_adrs";
    readonly description: "List ADRs (id, title, status, path, supersedes). Does not load ADR content.";
    readonly inputSchema: {
        readonly type: "object";
        readonly properties: {
            readonly limit: {
                readonly type: "integer";
                readonly minimum: 1;
                readonly maximum: 100;
            };
        };
        readonly additionalProperties: false;
    };
    readonly annotations: {
        readonly readOnlyHint: true;
        readonly openWorldHint: false;
    };
}, {
    readonly name: "get_adr";
    readonly description: "Get one ADR by id (e.g. ADR-020): content (bounded; truncated flag and total size), source path and a content version hash.";
    readonly inputSchema: {
        readonly type: "object";
        readonly properties: {
            readonly id: {
                readonly type: "string";
                readonly maxLength: 16;
            };
        };
        readonly required: readonly ["id"];
        readonly additionalProperties: false;
    };
    readonly annotations: {
        readonly readOnlyHint: true;
        readonly openWorldHint: false;
    };
}, {
    readonly name: "list_evidence";
    readonly description: "List Evidence records, newest first (id, story, claim, result, provenance, path). provenance REPORTED is an agent statement, not independent verification. Optional filters: result, storyId.";
    readonly inputSchema: {
        readonly type: "object";
        readonly properties: {
            readonly result: {
                readonly type: "string";
                readonly maxLength: 16;
            };
            readonly storyId: {
                readonly type: "string";
                readonly maxLength: 64;
            };
            readonly limit: {
                readonly type: "integer";
                readonly minimum: 1;
                readonly maximum: 100;
            };
        };
        readonly additionalProperties: false;
    };
    readonly annotations: {
        readonly readOnlyHint: true;
        readonly openWorldHint: false;
    };
}, {
    readonly name: "get_evidence";
    readonly description: "Get one Evidence record by id (EVD-NNNN), including its note. Negative results are shown as recorded.";
    readonly inputSchema: {
        readonly type: "object";
        readonly properties: {
            readonly id: {
                readonly type: "string";
                readonly maxLength: 16;
            };
        };
        readonly required: readonly ["id"];
        readonly additionalProperties: false;
    };
    readonly annotations: {
        readonly readOnlyHint: true;
        readonly openWorldHint: false;
    };
}, {
    readonly name: "get_git_state";
    readonly description: "Fixed read-only Git summary: branch, HEAD sha, aggregate change counts (no file names), upstream ahead/behind, worktrees (names only), local branches.";
    readonly inputSchema: {
        readonly type: "object";
        readonly properties: {};
        readonly additionalProperties: false;
    };
    readonly annotations: {
        readonly readOnlyHint: true;
        readonly openWorldHint: false;
    };
}, {
    readonly name: "list_missions";
    readonly description: "List Missions recorded in the operational state, newest first (id, title, lifecycle state, linked Story only when recorded, timestamps, checkpoint count, owner agent/branch). Optional filters: status (in_progress|completed|failed|cancelled), storyId; limit (default 50, max 100).";
    readonly inputSchema: {
        readonly type: "object";
        readonly properties: {
            readonly status: {
                readonly type: "string";
                readonly enum: readonly ["in_progress", "completed", "failed", "cancelled"];
            };
            readonly storyId: {
                readonly type: "string";
                readonly maxLength: 64;
            };
            readonly limit: {
                readonly type: "integer";
                readonly minimum: 1;
                readonly maximum: 100;
            };
        };
        readonly additionalProperties: false;
    };
    readonly annotations: {
        readonly readOnlyHint: true;
        readonly openWorldHint: false;
    };
}, {
    readonly name: "get_mission";
    readonly description: "Get one Mission by id (MIS-NNNN): lifecycle state, recorded transitions and checkpoints, final summary, and the remaining steps of the latest checkpoint (marked historical). Texts are agent-written data.";
    readonly inputSchema: {
        readonly type: "object";
        readonly properties: {
            readonly id: {
                readonly type: "string";
                readonly maxLength: 16;
            };
        };
        readonly required: readonly ["id"];
        readonly additionalProperties: false;
    };
    readonly annotations: {
        readonly readOnlyHint: true;
        readonly openWorldHint: false;
    };
}, {
    readonly name: "get_blockers";
    readonly description: "Real obstacles: blockers (governance ERROR only), attention items (governance warnings, failed Evidence, conflicting in-progress Missions) and decisions awaiting the owner (proposed ADRs, Transport tasks awaiting approval or review). Unknown things are reported as unknown.";
    readonly inputSchema: {
        readonly type: "object";
        readonly properties: {};
        readonly additionalProperties: false;
    };
    readonly annotations: {
        readonly readOnlyHint: true;
        readonly openWorldHint: false;
    };
}, {
    readonly name: "get_recent_activity";
    readonly description: "Recent recorded events, newest first: Mission start/checkpoint/finish, Evidence registration, Agent Transport task status changes. The response lists what is NOT journaled (`incomplete`). Optional: since (ISO-8601), limit (default 50, max 100).";
    readonly inputSchema: {
        readonly type: "object";
        readonly properties: {
            readonly since: {
                readonly type: "string";
                readonly maxLength: 40;
            };
            readonly limit: {
                readonly type: "integer";
                readonly minimum: 1;
                readonly maximum: 100;
            };
        };
        readonly additionalProperties: false;
    };
    readonly annotations: {
        readonly readOnlyHint: true;
        readonly openWorldHint: false;
    };
}, {
    readonly name: "create_todo";
    readonly description: "WRITE: register an engineering TODO as a PROPOSAL in the Idea Store (not an approved decision; starts no Story or Mission). Idempotent: the same operationId with the same content returns the stored record (created:false); different content for a used operationId is a CONFLICT. Evidence ids must exist.";
    readonly inputSchema: {
        readonly type: "object";
        readonly properties: {
            readonly operationId: {
                readonly type: "string";
                readonly maxLength: 128;
                readonly pattern: "^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$";
            };
            readonly title: {
                readonly type: "string";
                readonly maxLength: 300;
            };
            readonly description: {
                readonly type: "string";
                readonly maxLength: 100000;
            };
            readonly todoType: {
                readonly type: "string";
                readonly enum: readonly ["bug", "feature", "tech-debt", "docs", "test", "security", "chore"];
            };
            readonly priority: {
                readonly type: "string";
                readonly enum: readonly ["critical", "high", "medium", "low", "deferred"];
            };
            readonly source: {
                readonly type: "string";
                readonly maxLength: 200;
            };
            readonly project: {
                readonly type: "string";
                readonly maxLength: 100;
            };
            readonly evidence: {
                readonly type: "array";
                readonly items: {
                    readonly type: "string";
                    readonly pattern: "^EVD-\\d{4,9}$";
                };
                readonly maxItems: 20;
            };
            readonly context: {
                readonly type: "string";
                readonly maxLength: 20000;
            };
        };
        readonly required: readonly ["operationId", "title", "description", "todoType", "priority"];
        readonly additionalProperties: false;
    };
    readonly annotations: {
        readonly readOnlyHint: false;
        readonly destructiveHint: false;
        readonly idempotentHint: true;
        readonly openWorldHint: false;
    };
}, {
    readonly name: "list_todos";
    readonly description: "List registered TODOs, newest first (compact: id, title, type, priority, status, source, Evidence refs, excerpt). Optional filters: status, todoType, priority; limit (default 50, max 100). Read-only.";
    readonly inputSchema: {
        readonly type: "object";
        readonly properties: {
            readonly status: {
                readonly type: "string";
                readonly maxLength: 20;
            };
            readonly todoType: {
                readonly type: "string";
            };
            readonly priority: {
                readonly type: "string";
            };
            readonly limit: {
                readonly type: "integer";
                readonly minimum: 1;
                readonly maximum: 100;
            };
        };
        readonly additionalProperties: false;
    };
    readonly annotations: {
        readonly readOnlyHint: true;
        readonly openWorldHint: false;
    };
}, {
    readonly name: "get_todo";
    readonly description: "Get one TODO by id (IDEA-NNN): all fields, full description (bounded) and the proposal note. Read-only.";
    readonly inputSchema: {
        readonly type: "object";
        readonly properties: {
            readonly id: {
                readonly type: "string";
                readonly maxLength: 16;
            };
        };
        readonly required: readonly ["id"];
        readonly additionalProperties: false;
    };
    readonly annotations: {
        readonly readOnlyHint: true;
        readonly openWorldHint: false;
    };
}];
/** One JSON-RPC message in, one response out; `null` for a notification (no response is sent). */
export declare function handleMcpMessage(svc: TransportService, instanceId: string, msg: unknown, inspector?: ProjectInspector, todos?: TodoTools): Promise<RpcResponse | null>;
export {};
//# sourceMappingURL=mcp.d.ts.map