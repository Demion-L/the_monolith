/**
 * Minimal MCP (JSON-RPC 2.0) surface of the Shared Agent Transport — the planning agent's side only.
 *
 * Exposes exactly five tools: publish a task, get a task, list tasks, get a report, identify the instance. There is deliberately NO tool
 * to approve, claim, report or cancel: those are the owner's and the executor's local CLI operations, so a
 * remote caller can propose work but cannot authorize or execute it.
 *
 * Transport-independent: `handleMcpMessage` maps one parsed JSON-RPC message to a response (or `null` for a
 * notification). Hand-written on purpose (initialize / ping / tools/list / tools/call only): no SDK dependency.
 */
import { TransportService } from './service.js';
import type { TransportStatus } from './service.js';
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
    readonly description: "Get a task by id: status (published, approved, claimed, reported, failed, cancelled), approval, claim and report.";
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
    readonly description: "Get the executor's report for a task, or null while there is none. A report is a statement by the executor, not verified Evidence.";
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
}];
/** One JSON-RPC message in, one response out; `null` for a notification (no response is sent). */
export declare function handleMcpMessage(svc: TransportService, instanceId: string, msg: unknown): Promise<RpcResponse | null>;
export {};
//# sourceMappingURL=mcp.d.ts.map