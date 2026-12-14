import { describe, it, expect } from 'vitest';
import { DurableTasks, MemoryEventStore } from '../durable/index.js';
import { TransportService } from './service.js';
import { handleMcpMessage, TOOLS } from './mcp.js';

const INSPECT = ['list_missions', 'get_mission', 'get_blockers', 'get_recent_activity', 'create_todo', 'list_todos', 'get_todo', 'get_project_status', 'list_stories', 'get_story', 'list_adrs', 'get_adr', 'list_evidence', 'get_evidence', 'get_git_state'];
const svc = (): TransportService => new TransportService(new DurableTasks({ store: new MemoryEventStore() }));
const call = async (s: TransportService, name: string, args: unknown): Promise<{ isError?: boolean; data: any }> => {
  const r = await handleMcpMessage(s, 'inst', { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } });
  const res = (r as { result: { content: Array<{ text: string }>; isError?: boolean } }).result;
  return { isError: res.isError, data: JSON.parse(res.content[0]!.text) };
};

describe('MCP surface (unit)', () => {
  it('initializes, pings and lists only the planner-side tools', async () => {
    const s = svc();
    const init: any = await handleMcpMessage(s, 'inst', { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-03-26' } });
    expect(init.result.protocolVersion).toBe('2025-03-26');
    expect(init.result.capabilities.tools).toBeDefined();
    expect(await handleMcpMessage(s, 'inst', { jsonrpc: '2.0', id: 2, method: 'ping' })).toMatchObject({ result: {} });
    expect(await handleMcpMessage(s, 'inst', { jsonrpc: '2.0', method: 'notifications/initialized' })).toBeNull();
    const names = TOOLS.map((t) => t.name).sort();
    expect(names.filter((n) => !INSPECT.includes(n))).toEqual(['accept_report', 'get_report', 'get_report_history', 'get_review_state', 'get_task', 'instance_info', 'list_tasks', 'publish_task', 'submit_review_feedback']);
    for (const forbidden of ['approve', 'claim', 'report_task', 'cancel', 'complete']) expect(names.some((n) => n.includes(forbidden))).toBe(false);
  });

  it('publishes, retrieves and lists; labels the publisher as chatgpt', async () => {
    const s = svc();
    const p = await call(s, 'publish_task', { title: 'T', instructions: 'I', clientRef: 'r1' });
    expect(p.isError).toBeUndefined();
    expect(p.data.task).toMatchObject({ status: 'published', publisher: 'chatgpt' });
    expect((await call(s, 'publish_task', { title: 'T', instructions: 'I', clientRef: 'r1' })).data.created).toBe(false);
    expect((await call(s, 'get_task', { taskId: p.data.task.taskId })).data.status).toBe('published');
    expect((await call(s, 'list_tasks', { status: 'published' })).data).toHaveLength(1);
    expect((await call(s, 'get_report', { taskId: p.data.task.taskId })).data.report).toBeNull();
    expect((await call(s, 'instance_info', {})).data.instanceId).toBe('inst');
  });

  it('returns fixed, safe errors for missing/invalid ids and bad input', async () => {
    const s = svc();
    expect(await call(s, 'get_task', { taskId: 'TX-missing' })).toMatchObject({ isError: true, data: { error: 'TASK_NOT_FOUND' } });
    expect(await call(s, 'get_task', { taskId: '../../x' })).toMatchObject({ isError: true, data: { error: 'INVALID_INPUT' } });
    expect(await call(s, 'publish_task', { title: 1 })).toMatchObject({ isError: true, data: { error: 'INVALID_INPUT' } });
    expect(await call(s, 'list_tasks', { status: 'nope' })).toMatchObject({ isError: true });
    expect(await call(s, 'claim_task', {})).toMatchObject({ isError: true, data: { error: 'UNKNOWN_TOOL' } });
  });

  it('answers malformed JSON-RPC with protocol errors', async () => {
    const s = svc();
    expect(await handleMcpMessage(s, 'inst', { jsonrpc: '2.0', id: 3, method: 'nope' })).toMatchObject({ error: { code: -32601 } });
    expect(await handleMcpMessage(s, 'inst', { id: 4 })).toMatchObject({ error: { code: -32600 } });
    expect(await handleMcpMessage(s, 'inst', { jsonrpc: '2.0', id: 5, method: 'tools/call', params: {} })).toMatchObject({ error: { code: -32602 } });
  });
});
