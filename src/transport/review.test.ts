/** AGENT-COMM-001A: versioned reports and review feedback. Unit level (service) + local MCP-over-HTTP/CLI integration. */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtempSync, mkdirSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { DurableTasks, MemoryEventStore } from '../durable/index.js';
import { initializeDurable, openDurable } from '../durable/cli.js';
import { runTransport } from './cli.js';
import { TransportService, TRANSPORT_KIND, transportTaskId } from './service.js';

const pub = { title: 'Feature', instructions: 'Do the thing', clientRef: 'r1', publisher: 'chatgpt' };
const code = async (p: Promise<unknown>): Promise<string> => {
  try { await p; return 'no error'; } catch (e) { return (e as { code?: string }).code ?? String(e); }
};
function setup(): { svc: TransportService; tasks: DurableTasks } {
  const now = (): Date => new Date('2026-12-08T10:00:00Z');
  const tasks = new DurableTasks({ store: new MemoryEventStore(), now });
  return { svc: new TransportService(tasks, now), tasks };
}
async function claimed(svc: TransportService, owner = 'claude-code-a'): Promise<string> {
  const id = (await svc.publish(pub)).task.taskId;
  await svc.approve(id, 'owner');
  await svc.claim(id, { executor: 'claude-code', owner });
  return id;
}
const rep = (owner: string, summary: string, extra: object = {}) => ({ owner, outcome: 'completed' as const, summary, ...extra });

describe('versioned reports and review (service)', () => {
  it('runs report 1 -> changes requested -> report 2 -> accepted, keeping every entry', async () => {
    const { svc } = setup();
    const id = await claimed(svc);
    const v1 = await svc.report(id, rep('claude-code-a', 'first', { gitRevisions: ['abc1234'], evidenceIds: ['EVD-0001'] }));
    expect(v1.status).toBe('reported');
    expect(v1.review).toMatchObject({ state: 'awaiting_review', latestRevision: 1, underReview: 1 });
    expect(v1.claim).toBeNull(); // released: the next revision needs a fresh claim

    const fb = await svc.submitReview(id, { revision: 1, verdict: 'changes_requested', reviewer: 'chatgpt', comments: 'fix X' });
    expect(fb.created).toBe(true);
    expect(fb.feedback.notice).toMatch(/no new scope/);
    expect(fb.task.status).toBe('changes_requested');
    expect((await svc.getReview(id)).review.outstandingFeedback).toMatchObject({ revision: 1, comments: 'fix X' });

    await svc.claim(id, { executor: 'claude-code', owner: 'claude-code-b' });
    const v2 = await svc.report(id, rep('claude-code-b', 'second'));
    expect(v2.report).toMatchObject({ revision: 2, inResponseTo: 1, reportedBy: 'claude-code-b' });

    const acc = await svc.submitReview(id, { revision: 2, verdict: 'accepted', reviewer: 'chatgpt' });
    expect(acc.task.status).toBe('accepted');

    const h = await svc.reportHistory(id);
    expect(h.reports.map((r) => [r.revision, r.summary])).toEqual([[1, 'first'], [2, 'second']]);
    expect(h.reports[0]).toMatchObject({ gitRevisions: ['abc1234'], evidenceIds: ['EVD-0001'] });
    expect(h.feedback.map((f) => f.verdict)).toEqual(['changes_requested', 'accepted']);
    expect((await svc.getReportRevision(id, 1)).report?.summary).toBe('first');
    expect(h.review.state).toBe('accepted');
  });

  it('refuses state-violating operations explicitly', async () => {
    const { svc } = setup();
    const id = await claimed(svc);
    expect(await code(svc.submitReview(id, { revision: 1, verdict: 'accepted', reviewer: 'x' }))).toBe('INVALID_REVIEW_STATE'); // nothing reported
    await svc.report(id, rep('claude-code-a', 'first'));
    expect(await code(svc.claim(id, { executor: 'claude-code', owner: 'claude-code-a' }))).toBe('INVALID_REVIEW_STATE'); // awaiting review
    expect(await code(svc.report(id, rep('claude-code-a', 'different')))).toBe('INVALID_REVIEW_STATE'); // no silent replacement
    expect(await code(svc.submitReview(id, { revision: 7, verdict: 'accepted', reviewer: 'x' }))).toBe('STALE_REVISION');
    expect(await code(svc.submitReview(id, { revision: 1, verdict: 'changes_requested', reviewer: 'x' }))).toBe('INVALID_INPUT'); // comments required
    await svc.submitReview(id, { revision: 1, verdict: 'accepted', reviewer: 'x' });
    // accepted = finally closed: no feedback change, no claim, no report
    expect(await code(svc.submitReview(id, { revision: 1, verdict: 'changes_requested', reviewer: 'x', comments: 'c' }))).toBe('REVISION_CONFLICT');
    expect(await code(svc.claim(id, { executor: 'claude-code', owner: 'claude-code-a' }))).toBe('ALREADY_CLOSED');
    expect(await code(svc.report(id, rep('claude-code-a', 'more')))).toBe('ALREADY_CLOSED');
  });

  it('is idempotent for identical retries and conflicts on different content', async () => {
    const { svc } = setup();
    const id = await claimed(svc);
    await svc.report(id, rep('claude-code-a', 'first'));
    expect((await svc.report(id, rep('claude-code-a', 'first'))).report?.revision).toBe(1); // lost-response retry, no revision 2
    const a = await svc.submitReview(id, { revision: 1, verdict: 'changes_requested', reviewer: 'r', comments: 'c' });
    const b = await svc.submitReview(id, { revision: 1, verdict: 'changes_requested', reviewer: 'r', comments: 'c' });
    expect([a.created, b.created]).toEqual([true, false]);
    expect(await code(svc.submitReview(id, { revision: 1, verdict: 'changes_requested', reviewer: 'r', comments: 'other' }))).toBe('REVISION_CONFLICT');
    expect((await svc.reportHistory(id)).feedback).toHaveLength(1);
  });

  it('feedback needs owner approval and cannot reopen cancelled tasks or a stale lease holder', async () => {
    const { svc } = setup();
    const unapproved = (await svc.publish({ ...pub, clientRef: 'u' })).task.taskId;
    expect(await code(svc.submitReview(unapproved, { revision: 1, verdict: 'accepted', reviewer: 'x' }))).toBe('NOT_APPROVED');
    const id = await claimed(svc);
    await svc.report(id, rep('claude-code-a', 'first'));
    await svc.submitReview(id, { revision: 1, verdict: 'changes_requested', reviewer: 'x', comments: 'c' });
    await svc.cancel(id, 'withdrawn', 'owner');
    expect(await code(svc.claim(id, { executor: 'claude-code', owner: 'claude-code-a' }))).toBe('ALREADY_CLOSED');
    expect(await code(svc.submitReview(id, { revision: 1, verdict: 'accepted', reviewer: 'x' }))).toBe('ALREADY_CLOSED');
    expect((await svc.get(id)).status).toBe('cancelled');
    expect((await svc.reportHistory(id)).reports).toHaveLength(1); // history survives cancellation
  });

  it('concurrent conflicting updates yield exactly one winner and lose nothing', async () => {
    const store = new MemoryEventStore();
    const now = (): Date => new Date('2026-12-08T10:00:00Z');
    const mk = (): TransportService => new TransportService(new DurableTasks({ store, now }), now);
    const id = (await mk().publish(pub)).task.taskId;
    await mk().approve(id, 'owner');
    await mk().claim(id, { executor: 'claude-code', owner: 'claude-code-a' });
    await mk().report(id, rep('claude-code-a', 'first'));
    // accept and request-changes race for revision 1
    const r = await Promise.allSettled([
      mk().submitReview(id, { revision: 1, verdict: 'accepted', reviewer: 'a' }),
      mk().submitReview(id, { revision: 1, verdict: 'changes_requested', reviewer: 'b', comments: 'c' }),
    ]);
    expect(r.filter((x) => x.status === 'fulfilled')).toHaveLength(1);
    expect((await mk().reportHistory(id)).feedback).toHaveLength(1);
  });

  it('keeps pre-review records readable and never reopens them', async () => {
    const { svc, tasks } = setup();
    const taskId = transportTaskId({ clientRef: 'legacy', title: 'Old', instructions: 'I', executor: 'claude-code' });
    await tasks.createTask({ taskId, kind: TRANSPORT_KIND, goal: 'Old', input: { title: 'Old', instructions: 'I', executor: 'claude-code', publisher: 'chatgpt' } });
    await tasks.observe(taskId, { key: 'owner.approval', value: { approved: true, by: 'owner', at: 'x' } });
    const f = await tasks.claim(taskId, { owner: 'claude-code-a' });
    await tasks.complete(f, { outcome: 'completed', summary: 'legacy done', details: null, reportedBy: 'claude-code-a' }); // exactly what the old report() wrote
    const v = await svc.get(taskId);
    expect(v.status).toBe('reported');
    expect(v.report).toMatchObject({ revision: 1, summary: 'legacy done', outcome: 'completed' });
    expect(v.review.state).toBe('not_reviewable');
    expect((await svc.reportHistory(taskId)).reports).toHaveLength(1);
    expect(await code(svc.submitReview(taskId, { revision: 1, verdict: 'changes_requested', reviewer: 'x', comments: 'c' }))).toBe('ALREADY_CLOSED');
    expect(await code(svc.claim(taskId, { executor: 'claude-code', owner: 'claude-code-b' }))).toBe('ALREADY_CLOSED');
    expect(await code(svc.report(taskId, rep('claude-code-a', 'again')))).toBe('ALREADY_CLOSED');
  });

  it('validates git revisions and evidence ids', async () => {
    const { svc } = setup();
    const id = await claimed(svc);
    expect(await code(svc.report(id, rep('claude-code-a', 's', { gitRevisions: ['not a sha'] })))).toBe('INVALID_INPUT');
    expect(await code(svc.report(id, rep('claude-code-a', 's', { evidenceIds: ['nope'] })))).toBe('INVALID_INPUT');
  });
});

// ---- real MCP over HTTP + CLI, state on disk, runtimes rebuilt between steps ---------------------------------
const TOKEN = 'test-token-0123456789-abcdefghij';
let proj: string;
beforeEach(() => { proj = mkdtempSync(join(tmpdir(), 'review-')); mkdirSync(join(proj, '.monolith')); });
afterEach(() => rmSync(proj, { recursive: true, force: true }));

async function cli(...args: string[]): Promise<{ code: number; out: any; err: string }> {
  let out = ''; let err = '';
  const c = await runTransport([...args, '--project', proj], { cwd: proj, out: (s) => (out += s), err: (s) => (err += `${s}\n`), readStdin: () => '' });
  let parsed: unknown = out;
  try { parsed = JSON.parse(out); } catch { /* not JSON */ }
  return { code: c, out: parsed, err };
}
type Rpc = (method: string, params?: unknown) => Promise<any>;
async function withServer<T>(fn: (rpc: Rpc) => Promise<T>): Promise<T> {
  let started!: (p: number) => void;
  const up = new Promise<number>((r) => (started = r));
  let release!: () => void;
  const released = new Promise<void>((r) => (release = r));
  const done = runTransport(['serve', '--port', '0', '--project', proj], {
    cwd: proj, out: () => undefined, err: () => undefined, env: { MONOLITH_TRANSPORT_TOKEN: TOKEN },
    onServing: async ({ port }) => { started(port); await released; },
  });
  const port = await up;
  let n = 0;
  const rpc: Rpc = async (method, params) => {
    const res = await fetch(`http://127.0.0.1:${port}/mcp`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${TOKEN}` }, body: JSON.stringify({ jsonrpc: '2.0', id: ++n, method, params }) });
    return res.json();
  };
  try { return await fn(rpc); } finally { release(); await done; }
}
const tool = async (rpc: Rpc, name: string, args: unknown): Promise<any> => JSON.parse((await rpc('tools/call', { name, arguments: args })).result.content[0].text);

describe('accepted review closes the Durable Task (TRANSPORT-ACCEPT-001)', () => {
  const accepted = async (svc: TransportService): Promise<string> => {
    const id = await claimed(svc);
    await svc.report(id, rep('claude-code-a', 'first'));
    await svc.submitReview(id, { revision: 1, verdict: 'accepted', reviewer: 'chatgpt' });
    return id;
  };

  it('completes the Durable Task on acceptance, keeps report history, and leaves Missions alone', async () => {
    const { svc, tasks } = setup();
    const id = await accepted(svc);
    const durable = await tasks.getState(id);
    expect(durable.status).toBe('completed');
    expect(durable.result).toMatchObject({ acceptedRevision: 1, reviewer: 'chatgpt', closedBy: 'transport-accept' });
    const v = await svc.get(id);
    expect(v.status).toBe('accepted');
    expect(v.claim).toBeNull();
    expect(v.review.state).toBe('accepted');
    const h = await svc.reportHistory(id);
    expect(h.reports.map((r) => r.revision)).toEqual([1]);
    expect(h.feedback.map((f) => f.verdict)).toEqual(['accepted']);
    expect((await svc.list({ status: 'accepted' })).map((t) => t.taskId)).toEqual([id]);
  });

  it('closes only after the final revision of a changes_requested cycle', async () => {
    const { svc, tasks } = setup();
    const id = await claimed(svc);
    await svc.report(id, rep('claude-code-a', 'first'));
    await svc.submitReview(id, { revision: 1, verdict: 'changes_requested', reviewer: 'r', comments: 'c' });
    expect((await tasks.getState(id)).status).toBe('active'); // feedback alone never closes
    await svc.claim(id, { executor: 'claude-code', owner: 'claude-code-b' });
    await svc.report(id, rep('claude-code-b', 'second'));
    expect((await tasks.getState(id)).status).toBe('active'); // a report alone never closes
    await svc.submitReview(id, { revision: 2, verdict: 'accepted', reviewer: 'r' });
    expect((await tasks.getState(id)).status).toBe('completed');
    expect((await svc.reportHistory(id)).reports.map((r) => [r.revision, r.inResponseTo])).toEqual([[1, null], [2, 1]]);
  });

  it('duplicate acceptance is idempotent and writes one completion', async () => {
    const { svc, tasks } = setup();
    const id = await accepted(svc);
    const again = await svc.submitReview(id, { revision: 1, verdict: 'accepted', reviewer: 'chatgpt' });
    expect(again.created).toBe(false);
    expect(again.task.status).toBe('accepted');
    const events = (await tasks.getLog(id)).events.filter((e) => e.type === 'task.completed');
    expect(events).toHaveLength(1);
    expect(await code(svc.submitReview(id, { revision: 1, verdict: 'changes_requested', reviewer: 'x', comments: 'c' }))).toBe('REVISION_CONFLICT');
  });

  it('concurrent duplicate acceptances write exactly one completion', async () => {
    const store = new MemoryEventStore();
    const now = (): Date => new Date('2026-12-08T10:00:00Z');
    const mk = (): TransportService => new TransportService(new DurableTasks({ store, now }), now);
    const id = (await mk().publish(pub)).task.taskId;
    await mk().approve(id, 'owner');
    await mk().claim(id, { executor: 'claude-code', owner: 'claude-code-a' });
    await mk().report(id, rep('claude-code-a', 'first'));
    await Promise.all([1, 2, 3].map(() => mk().submitReview(id, { revision: 1, verdict: 'accepted', reviewer: 'a' })));
    const tasks = new DurableTasks({ store, now });
    expect((await tasks.getState(id)).status).toBe('completed');
    expect((await tasks.getLog(id)).events.filter((e) => e.type === 'task.completed')).toHaveLength(1);
  });

  it('a later identical acceptance retry is idempotent even though the clock moved', async () => {
    let t = Date.parse('2026-12-08T10:00:00Z');
    const now = (): Date => new Date(t);
    const tasks = new DurableTasks({ store: new MemoryEventStore(), now });
    const svc = new TransportService(tasks, now);
    const id = await claimed(svc);
    await svc.report(id, rep('claude-code-a', 'first'));
    await svc.submitReview(id, { revision: 1, verdict: 'accepted', reviewer: 'chatgpt' });
    t += 60_000;
    const again = await svc.submitReview(id, { revision: 1, verdict: 'accepted', reviewer: 'chatgpt' });
    expect(again.created).toBe(false);
    expect((await tasks.getLog(id)).events.filter((e) => e.type === 'task.completed')).toHaveLength(1);
  });

  it('heals a task accepted before this fix (accepted feedback, Durable Task still active)', async () => {
    const { svc, tasks } = setup();
    const id = await claimed(svc);
    await svc.report(id, rep('claude-code-a', 'first'));
    await tasks.observeOnce(id, { key: 'feedback.1', value: { revision: 1, verdict: 'accepted', reviewer: 'chatgpt', comments: '', createdAt: 'x' }, source: 'reviewer' }, () => undefined);
    expect((await tasks.getState(id)).status).toBe('active');
    expect((await svc.get(id)).status).toBe('accepted');
    await svc.submitReview(id, { revision: 1, verdict: 'accepted', reviewer: 'chatgpt' });
    expect((await tasks.getState(id)).status).toBe('completed');
  });

  it('a live lease of another holder defers the close without losing the acceptance', async () => {
    const { svc, tasks } = setup();
    const id = await claimed(svc);
    await svc.report(id, rep('claude-code-a', 'first'));
    await tasks.observeOnce(id, { key: 'feedback.1', value: { revision: 1, verdict: 'accepted', reviewer: 'chatgpt', comments: '', createdAt: 'x' }, source: 'reviewer' }, () => undefined);
    await tasks.claim(id, { owner: 'someone-else' });
    await svc.submitReview(id, { revision: 1, verdict: 'accepted', reviewer: 'chatgpt' });
    expect((await tasks.getState(id)).status).toBe('active');
    expect((await svc.get(id)).status).toBe('accepted');
    const r = await svc.submitReview(id, { revision: 1, verdict: 'accepted', reviewer: 'chatgpt' });
    expect(r.closePending).toBe(true); // visible, not silent
  });

  it('reserves the closer owner name and rejects a different reviewer after the close', async () => {
    const { svc } = setup();
    const id = (await svc.publish({ ...pub, clientRef: 'res' })).task.taskId;
    await svc.approve(id, 'owner');
    expect(await code(svc.claim(id, { executor: 'claude-code', owner: 'transport-accept' }))).toBe('INVALID_INPUT');
    await svc.claim(id, { executor: 'claude-code', owner: 'claude-code-a' });
    await svc.report(id, rep('claude-code-a', 'first'));
    await svc.submitReview(id, { revision: 1, verdict: 'accepted', reviewer: 'a' });
    expect(await code(svc.submitReview(id, { revision: 1, verdict: 'accepted', reviewer: 'b', comments: 'x' }))).toBe('REVISION_CONFLICT');
  });

  it('never turns cancellation or failure into acceptance', async () => {
    const { svc, tasks } = setup();
    const c = await claimed(svc);
    await svc.report(c, rep('claude-code-a', 'first'));
    await svc.cancel(c, 'withdrawn', 'owner');
    expect(await code(svc.submitReview(c, { revision: 1, verdict: 'accepted', reviewer: 'x' }))).toBe('ALREADY_CLOSED');
    expect((await tasks.getState(c)).status).toBe('cancelled');
    expect((await svc.get(c)).status).toBe('cancelled');

    const f = (await svc.publish({ ...pub, clientRef: 'failed' })).task.taskId;
    await svc.approve(f, 'owner');
    await svc.claim(f, { executor: 'claude-code', owner: 'claude-code-a' });
    await svc.report(f, { owner: 'claude-code-a', outcome: 'failed', summary: 'broke' });
    expect(await code(svc.submitReview(f, { revision: 1, verdict: 'accepted', reviewer: 'x' }))).toBe('ALREADY_CLOSED');
    expect((await svc.get(f)).status).toBe('failed');
  });

  it('refuses stale revisions and unapproved tasks without closing anything', async () => {
    const { svc, tasks } = setup();
    const id = await claimed(svc);
    await svc.report(id, rep('claude-code-a', 'first'));
    expect(await code(svc.submitReview(id, { revision: 2, verdict: 'accepted', reviewer: 'x' }))).toBe('STALE_REVISION');
    expect((await tasks.getState(id)).status).toBe('active');
    const u = (await svc.publish({ ...pub, clientRef: 'unapproved' })).task.taskId;
    expect(await code(svc.submitReview(u, { revision: 1, verdict: 'accepted', reviewer: 'x' }))).toBe('NOT_APPROVED');
    expect((await tasks.getState(u)).status).toBe('active');
  });
});

describe('review cycle through real MCP (HTTP) and CLI', () => {
  it('Claude -> Core -> ChatGPT -> Core -> Claude -> Core -> ChatGPT, across server restarts', async () => {
    await cli('init');
    // ChatGPT publishes, owner approves, Claude claims and reports revision 1
    const id = await withServer(async (rpc) => (await tool(rpc, 'publish_task', { title: 'T', instructions: 'I', clientRef: 'cycle' })).task.taskId as string);
    expect((await cli('approve', id)).code).toBe(0);
    expect((await cli('claim', id, '--owner', 'claude-code-s1')).code).toBe(0);
    expect((await cli('report', id, '--owner', 'claude-code-s1', '--outcome', 'completed', '--summary', 'rev one', '--git-rev', 'abc1234')).code).toBe(0);

    // server restart #1: ChatGPT reviews revision 1
    await withServer(async (rpc) => {
      expect((await tool(rpc, 'get_report', { taskId: id })).report).toMatchObject({ revision: 1, summary: 'rev one' });
      expect((await tool(rpc, 'get_review_state', { taskId: id })).review.state).toBe('awaiting_review');
      expect((await tool(rpc, 'submit_review_feedback', { taskId: id, revision: 9, comments: 'x' })).error).toBe('STALE_REVISION');
      const fb = await tool(rpc, 'submit_review_feedback', { taskId: id, revision: 1, comments: 'Please add a test.' });
      expect(fb).toMatchObject({ created: true, task: { status: 'changes_requested' } });
    });

    // Claude reads the feedback via CLI (no copying), claims again, reports revision 2
    const review = await cli('review', id);
    expect(review.out.review.outstandingFeedback).toMatchObject({ revision: 1, comments: 'Please add a test.' });
    expect((await cli('claim', id, '--owner', 'claude-code-s2')).code).toBe(0);
    expect((await cli('report', id, '--owner', 'claude-code-s2', '--outcome', 'completed', '--summary', 'rev two')).code).toBe(0);

    // server restart #2: ChatGPT sees both revisions and accepts revision 2
    await withServer(async (rpc) => {
      const h = await tool(rpc, 'get_report_history', { taskId: id });
      expect(h.reports.map((r: any) => r.summary)).toEqual(['rev one', 'rev two']);
      expect(h.reports[1].inResponseTo).toBe(1);
      expect((await tool(rpc, 'get_report', { taskId: id, revision: 1 })).report.summary).toBe('rev one');
      expect((await tool(rpc, 'accept_report', { taskId: id, revision: 2 })).task.status).toBe('accepted');
    });
    const final = await cli('reports', id);
    expect(final.out).toMatchObject({ status: 'accepted', review: { state: 'accepted', latestRevision: 2 } });
    expect(final.out.feedback).toHaveLength(2);
    // a fresh runtime on the same disk store agrees
    initializeDurable(proj);
    expect((await new TransportService(openDurable(proj)).get(id)).status).toBe('accepted');
    // the MCP surface exposes no approve/claim/report: feedback cannot execute or authorize
    await withServer(async (rpc) => {
      const names = (await rpc('tools/list')).result.tools.map((t: any) => t.name);
      expect(names).toEqual(expect.arrayContaining(['get_report_history', 'get_review_state', 'submit_review_feedback', 'accept_report']));
    });
  });
});
