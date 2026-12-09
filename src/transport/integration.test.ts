/**
 * LOCAL INTEGRATION: the MCP/HTTP interface (ChatGPT's side) and the CLI (Claude Code's side) address the same
 * durable store on disk. This is NOT live ChatGPT connectivity: the "ChatGPT" here is a local HTTP client.
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtempSync, mkdirSync, rmSync, readdirSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { request } from 'http';
import { runTransport } from './cli.js';
import { classifyBashCommand } from '../hooks/classify.js';
import { initializeDurable, openDurable } from '../durable/cli.js';
import { TransportService } from './service.js';

const TOKEN = 'test-token-0123456789-abcdefghij';
let proj: string;
beforeEach(() => {
  proj = mkdtempSync(join(tmpdir(), 'transport-'));
  mkdirSync(join(proj, '.monolith'));
});
afterEach(() => rmSync(proj, { recursive: true, force: true }));

async function cli(...args: string[]): Promise<{ code: number; out: any; err: string }> {
  let out = '';
  let err = '';
  const code = await runTransport([...args, '--project', proj], { cwd: proj, out: (s) => (out += s), err: (s) => (err += `${s}\n`), readStdin: () => 'from stdin' });
  let parsed: unknown = out;
  try { parsed = JSON.parse(out); } catch { /* not JSON */ }
  return { code, out: parsed, err };
}

/** Runs `fn` while the MCP server is up; `rpc` is a minimal client. */
async function withServer<T>(fn: (rpc: Rpc, url: string, port: number) => Promise<T>, extraArgs: string[] = []): Promise<T> {
  let result!: T;
  let started: (v: { port: number }) => void;
  const up = new Promise<{ port: number }>((r) => (started = r));
  let release!: () => void;
  const released = new Promise<void>((r) => (release = r));
  const done = runTransport(['serve', '--port', '0', '--project', proj, ...extraArgs], {
    cwd: proj, out: () => undefined, err: () => undefined, env: { MONOLITH_TRANSPORT_TOKEN: TOKEN },
    onServing: async ({ port }) => {
      started({ port });
      await released;
    },
  });
  const { port } = await up;
  const url = `http://127.0.0.1:${port}/mcp`;
  let n = 0;
  const rpc: Rpc = async (method, params, headers = {}) => {
    const res = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${TOKEN}`, ...headers }, body: JSON.stringify({ jsonrpc: '2.0', id: ++n, method, params }) });
    return { status: res.status, body: res.status === 202 ? null : await res.json() };
  };
  try {
    result = await fn(rpc, url, port);
  } finally {
    release();
    await done;
  }
  return result;
}
type Rpc = (method: string, params?: unknown, headers?: Record<string, string>) => Promise<{ status: number; body: any }>;
const tool = async (rpc: Rpc, name: string, args: unknown): Promise<any> => {
  const r = await rpc('tools/call', { name, arguments: args });
  return JSON.parse(r.body.result.content[0].text);
};

function hostStatus(port: number, host: string): Promise<number> {
  return new Promise((resolve, reject) => {
    const req = request({ host: '127.0.0.1', port, method: 'POST', path: '/mcp', headers: { host, 'content-type': 'application/json', authorization: `Bearer ${TOKEN}` } }, (res) => {
      res.resume();
      resolve(res.statusCode ?? 0);
    });
    req.on('error', reject);
    req.end(JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'ping' }));
  });
}

describe('local integration: MCP over HTTP + CLI share one store', () => {
  it('ChatGPT publishes -> owner approves -> Claude retrieves, claims, reports -> ChatGPT reads', async () => {
    expect((await cli('init')).code).toBe(0);
    await withServer(async (rpc) => {
      const pub = await tool(rpc, 'publish_task', { title: 'Synthetic task', instructions: 'Write hello.txt', clientRef: 'demo-1' });
      const id: string = pub.task.taskId;
      expect(pub.created).toBe(true);

      // Claude Code side (CLI): sees the same task without any copy/paste
      const got = await cli('get', id);
      expect(got.out).toMatchObject({ taskId: id, status: 'published', instructions: 'Write hello.txt', publisher: 'chatgpt' });
      // unauthorized implementation attempt
      const early = await cli('claim', id);
      expect(early.code).toBe(1);
      expect(early.err).toContain('NOT_APPROVED');

      expect((await cli('approve', id, '--by', 'owner')).code).toBe(0);
      const claim = await cli('claim', id, '--owner', 'claude-code-s1');
      expect(claim.out).toMatchObject({ owner: 'claude-code-s1', epoch: 1 });

      // ChatGPT observes the claim
      expect((await tool(rpc, 'get_task', { taskId: id })).claim).toMatchObject({ owner: 'claude-code-s1', live: true });
      expect((await tool(rpc, 'get_task', { taskId: id })).status).toBe('claimed');

      const rep = await cli('report', id, '--owner', 'claude-code-s1', '--outcome', 'completed', '--summary', 'Wrote hello.txt', '--details-stdin');
      expect(rep.code).toBe(0);
      const r = await tool(rpc, 'get_report', { taskId: id });
      expect(r).toMatchObject({ taskId: id, status: 'reported', report: { outcome: 'completed', summary: 'Wrote hello.txt', details: 'from stdin', evidence: 'REPORTED' } });
    });
  });

  it('persists across process-level restarts (new runtimes on the same directory)', async () => {
    await cli('init');
    const a = await cli('publish', '--title', 'T', '--instructions', 'I', '--client-ref', 'r');
    await cli('approve', a.out.task.taskId);
    await cli('claim', a.out.task.taskId, '--owner', 'claude-code-x');
    // a fresh server (fresh runtime, empty cache) still sees everything
    await withServer(async (rpc) => {
      expect((await tool(rpc, 'get_task', { taskId: a.out.task.taskId })).claim.owner).toBe('claude-code-x');
    });
    await cli('report', a.out.task.taskId, '--owner', 'claude-code-x', '--outcome', 'failed', '--summary', 'nope');
    await withServer(async (rpc) => {
      expect((await tool(rpc, 'get_report', { taskId: a.out.task.taskId })).report).toMatchObject({ outcome: 'failed', summary: 'nope' });
    });
    expect((await cli('info')).out.tasks).toBe(1);
  });

  it('concurrent claims from independent runtimes on one store yield one owner', async () => {
    initializeDurable(proj);
    const a = await new TransportService(openDurable(proj)).publish({ title: 'T', instructions: 'I' });
    await new TransportService(openDurable(proj)).approve(a.task.taskId, 'owner');
    const runtimes = Array.from({ length: 6 }, () => new TransportService(openDurable(proj))); // separate caches = separate "processes"
    const results = await Promise.allSettled(runtimes.map((s, i) => s.claim(a.task.taskId, { executor: 'claude-code', owner: `claude-code-p${i}` })));
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect((await new TransportService(openDurable(proj)).get(a.task.taskId)).claim?.epoch).toBe(1);
  });

  it('refuses unauthenticated, wrong-host, browser-origin, non-JSON and oversized requests', async () => {
    await cli('init');
    await withServer(async (rpc, url, port) => {
      const raw = (headers: Record<string, string>, body = '{}', method = 'POST'): Promise<Response> => fetch(url, { method, headers, body: method === 'POST' ? body : undefined });
      expect((await raw({ 'content-type': 'application/json' })).status).toBe(401);
      expect((await raw({ 'content-type': 'application/json', authorization: 'Bearer wrong-token-0123456789-abcdefgh' })).status).toBe(401);
      expect((await rpc('ping', undefined, { origin: 'http://evil.example' })).status).toBe(403);
      expect(await hostStatus(port, 'evil.example')).toBe(421); // wrong Host (DNS-rebinding shape), valid token
      expect(await hostStatus(port, `localhost:${port}`)).toBe(200);
      expect((await raw({ authorization: `Bearer ${TOKEN}`, 'content-type': 'text/plain' })).status).toBe(415);
      expect((await raw({ authorization: `Bearer ${TOKEN}`, 'content-type': 'application/json' }, 'x'.repeat(200_000))).status).toBe(413);
      expect((await raw({ authorization: `Bearer ${TOKEN}`, 'content-type': 'application/json' }, '{', 'POST')).status).toBe(400);
      expect((await raw({ authorization: `Bearer ${TOKEN}` }, '', 'GET')).status).toBe(405);
      expect((await rpc('ping')).status).toBe(200);
      expect(port).toBeGreaterThan(0);
    });
  });

  it('accepts the MCP route with a query string or trailing slash, and serializes parallel identical publishes', async () => {
    await cli('init');
    await withServer(async (rpc, url) => {
      const post = (u: string): Promise<Response> => fetch(u, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${TOKEN}` }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'ping' }) });
      expect((await post(`${url}?via=proxy`)).status).toBe(200);
      expect((await post(`${url}/`)).status).toBe(200);
      expect((await post(`${url}x`)).status).toBe(404);
      const results = await Promise.all(Array.from({ length: 12 }, () => tool(rpc, 'publish_task', { title: 'P', instructions: 'I', clientRef: 'par' })));
      expect(results.filter((r) => r.created).length).toBe(1);
      expect(new Set(results.map((r) => r.task.taskId)).size).toBe(1);
      expect((await tool(rpc, 'list_tasks', {})).length).toBe(1);
    });
  });

  it('refuses a request when the store was never initialized (no silent creation)', async () => {
    const r = await cli('publish', '--title', 'T', '--instructions', 'I');
    expect(r.code).toBe(1);
    expect(readdirSync(join(proj, '.monolith'))).not.toContain('durable');
  });

  it('keeps Mission governance independent: no mission is created, started or finished by the exchange', async () => {
    await cli('init');
    const a = await cli('publish', '--title', 'T', '--instructions', 'I');
    await cli('approve', a.out.task.taskId);
    await cli('claim', a.out.task.taskId, '--owner', 'claude-code-m');
    await cli('report', a.out.task.taskId, '--owner', 'claude-code-m', '--outcome', 'completed', '--summary', 's');
    expect(readdirSync(join(proj, '.monolith'))).not.toContain('state.json');
  });
});

describe('hook classification of the transport CLI', () => {
  it('governs executor-side operations; owner/setup operations are enrolled like any implementation', () => {
    for (const op of ['get', 'list', 'publish', 'claim', 'heartbeat', 'report', 'reports', 'review', 'info']) {
      expect(classifyBashCommand(`monolith transport ${op} TX-1`).action).toBe('governed');
    }
    for (const op of ['init', 'approve', 'feedback', 'accept', 'cancel', 'serve']) {
      expect(classifyBashCommand(`monolith transport ${op} TX-1`).action).toBe('implementation');
    }
    expect(classifyBashCommand('monolith transport').action).toBe('implementation');
  });
});
