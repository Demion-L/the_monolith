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

import { DurableError } from '../durable/errors.js';
import { TransportError, TransportService, assertTaskId } from './service.js';
import type { TransportStatus } from './service.js';

export const SUPPORTED_PROTOCOLS = ['2025-06-18', '2025-03-26', '2024-11-05'] as const;
export const SERVER_INFO = { name: 'monolith-core-agent-transport', version: '0.1.0' };

type Id = string | number | null;
interface Req { jsonrpc?: unknown; id?: unknown; method?: unknown; params?: unknown }
export interface RpcResponse {
  jsonrpc: '2.0';
  id: Id;
  result?: unknown;
  error?: { code: number; message: string };
}

const STATUSES: TransportStatus[] = ['published', 'approved', 'claimed', 'reported', 'failed', 'cancelled'];

export const TOOLS = [
  {
    name: 'publish_task',
    description:
      'Publish a development task for the local executor (Claude Code) through MONOLITH Core. Idempotent: the same clientRef with the same content returns the same task. Publishing does NOT authorize execution; the owner must approve the task locally first.',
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
    description: 'Get a task by id: status (published, approved, claimed, reported, failed, cancelled), approval, claim and report.',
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
    description: 'Get the executor\'s report for a task, or null while there is none. A report is a statement by the executor, not verified Evidence.',
    inputSchema: { type: 'object', properties: { taskId: { type: 'string' } }, required: ['taskId'], additionalProperties: false },
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
] as const;

const rpcError = (id: Id, code: number, message: string): RpcResponse => ({ jsonrpc: '2.0', id, error: { code, message } });

function toolText(value: unknown, isError = false): { content: Array<{ type: 'text'; text: string }>; isError?: boolean } {
  return { content: [{ type: 'text', text: JSON.stringify(value) }], ...(isError ? { isError: true } : {}) };
}

/** Fixed, privacy-safe error text: a code and a short message, never a path, stack or stored content. */
function toolError(err: unknown): ReturnType<typeof toolText> {
  if (err instanceof TransportError) return toolText({ error: err.code, message: err.message }, true);
  if (err instanceof DurableError) {
    const fixed: Record<string, string> = {
      TASK_NOT_FOUND: 'no such task.',
      TASK_EXISTS: 'the id is taken by different content.',
      VALIDATION: 'invalid input.',
    };
    return toolText({ error: err.code, message: fixed[err.code] ?? 'the store refused the operation.' }, true);
  }
  return toolText({ error: 'INTERNAL', message: 'unexpected error.' }, true);
}

function obj(v: unknown): Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
}

async function callTool(svc: TransportService, instanceId: string, name: string, args: Record<string, unknown>): Promise<ReturnType<typeof toolText>> {
  try {
    switch (name) {
      case 'publish_task': {
        const r = await svc.publish({
          title: args.title as string,
          instructions: args.instructions as string,
          ...(args.clientRef !== undefined ? { clientRef: args.clientRef as string } : {}),
          ...(args.executor !== undefined ? { executor: args.executor as string } : {}),
          publisher: 'chatgpt', // the MCP surface is the planning agent's; a label, not authentication
        });
        return toolText(r);
      }
      case 'get_task':
        return toolText(await svc.get(assertTaskId(args.taskId)));
      case 'list_tasks': {
        const status = args.status;
        if (status !== undefined && !STATUSES.includes(status as TransportStatus)) return toolText({ error: 'INVALID_INPUT', message: 'unknown status.' }, true);
        return toolText(await svc.list(status !== undefined ? { status: status as TransportStatus } : {}));
      }
      case 'instance_info':
        return toolText({ instanceId, server: SERVER_INFO.name });
      case 'get_report':
        return toolText(await svc.getReport(assertTaskId(args.taskId)));
      default:
        return toolText({ error: 'UNKNOWN_TOOL', message: 'unknown tool.' }, true);
    }
  } catch (err) {
    return toolError(err);
  }
}

/** One JSON-RPC message in, one response out; `null` for a notification (no response is sent). */
export async function handleMcpMessage(svc: TransportService, instanceId: string, msg: unknown): Promise<RpcResponse | null> {
  const m = obj(msg) as Req;
  const hasId = m.id !== undefined;
  const id: Id = typeof m.id === 'string' || typeof m.id === 'number' ? m.id : null;
  if (m.jsonrpc !== '2.0' || typeof m.method !== 'string') return hasId ? rpcError(id, -32600, 'Invalid Request') : null;
  if (!hasId) return null; // notification (e.g. notifications/initialized)
  const params = obj(m.params);
  switch (m.method) {
    case 'initialize': {
      const asked = params.protocolVersion;
      const protocolVersion = (SUPPORTED_PROTOCOLS as readonly unknown[]).includes(asked) ? (asked as string) : SUPPORTED_PROTOCOLS[0];
      return { jsonrpc: '2.0', id, result: { protocolVersion, capabilities: { tools: { listChanged: false } }, serverInfo: SERVER_INFO } };
    }
    case 'ping':
      return { jsonrpc: '2.0', id, result: {} };
    case 'tools/list':
      return { jsonrpc: '2.0', id, result: { tools: TOOLS } };
    case 'tools/call': {
      if (typeof params.name !== 'string') return rpcError(id, -32602, 'Invalid params');
      return { jsonrpc: '2.0', id, result: await callTool(svc, instanceId, params.name, obj(params.arguments)) };
    }
    default:
      return rpcError(id, -32601, 'Method not found');
  }
}
