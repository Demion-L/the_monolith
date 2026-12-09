import { describe, it, expect } from 'vitest';
import { DurableTasks, MemoryEventStore } from '../durable/index.js';
import { TransportService, TransportError, transportTaskId } from './service.js';

function setup(): { svc: TransportService; tasks: DurableTasks; clock: { t: number } } {
  const clock = { t: Date.parse('2026-12-08T10:00:00Z') };
  const now = (): Date => new Date(clock.t);
  const tasks = new DurableTasks({ store: new MemoryEventStore(), now });
  return { svc: new TransportService(tasks, now), tasks, clock };
}
const pub = { title: 'Add a feature', instructions: 'Do the thing', clientRef: 'ref-1', publisher: 'chatgpt' };
const code = async (p: Promise<unknown>): Promise<string> => {
  try { await p; return 'no error'; } catch (e) { return (e as { code?: string }).code ?? String(e); }
};

describe('TransportService (unit)', () => {
  it('publishes idempotently with a deterministic id and rejects a reused ref with other content', async () => {
    const { svc } = setup();
    const a = await svc.publish(pub);
    const b = await svc.publish(pub);
    expect(a.created).toBe(true);
    expect(b.created).toBe(false);
    expect(b.task.taskId).toBe(a.task.taskId);
    expect(a.task.taskId).toBe(transportTaskId({ clientRef: 'ref-1', title: pub.title, instructions: pub.instructions, executor: 'claude-code' }));
    expect(a.task).toMatchObject({ status: 'published', executor: 'claude-code', publisher: 'chatgpt', report: null, claim: null });
    // same ref, different content -> same id, refused (no silent overwrite)
    expect(await code(svc.publish({ ...pub, instructions: 'Something else' }))).toBe('INVALID_INPUT');
    expect(await svc.list()).toHaveLength(1);
  });

  it('retrieves by id and fails clearly for missing, malformed and foreign ids', async () => {
    const { svc, tasks } = setup();
    const { task } = await svc.publish(pub);
    expect((await svc.get(task.taskId)).instructions).toBe('Do the thing');
    expect(await code(svc.get('TX-doesnotexist'))).toBe('TASK_NOT_FOUND');
    expect(await code(svc.get('../etc/passwd'))).toBe('INVALID_INPUT');
    expect(await code(svc.get(''))).toBe('INVALID_INPUT');
    await tasks.createTask({ taskId: 'TX-foreign', kind: 'other', goal: 'g' });
    expect(await code(svc.get('TX-foreign'))).toBe('NOT_A_TRANSPORT_TASK');
    expect(await svc.list()).toHaveLength(1); // foreign kind is not listed
  });

  it('validates input', async () => {
    const { svc } = setup();
    expect(await code(svc.publish({ title: '', instructions: 'x' }))).toBe('INVALID_INPUT');
    expect(await code(svc.publish({ title: 't', instructions: 'x'.repeat(20_001) }))).toBe('INVALID_INPUT');
    expect(await code(svc.publish({ title: 't', instructions: 'x', executor: 'bad executor!' }))).toBe('INVALID_INPUT');
  });

  it('publishing does not authorize: claim is refused until the owner approves', async () => {
    const { svc } = setup();
    const { task } = await svc.publish(pub);
    expect(await code(svc.claim(task.taskId, { executor: 'claude-code', owner: 'claude-code-a' }))).toBe('NOT_APPROVED');
    const approved = await svc.approve(task.taskId, 'owner');
    expect(approved).toMatchObject({ status: 'approved', approval: { approved: true, by: 'owner' } });
    const c = await svc.claim(task.taskId, { executor: 'claude-code', owner: 'claude-code-a' });
    expect(c.fence).toMatchObject({ owner: 'claude-code-a', epoch: 1 });
    expect(c.task.status).toBe('claimed');
  });

  it('only the addressed executor can claim', async () => {
    const { svc } = setup();
    const { task } = await svc.publish(pub);
    await svc.approve(task.taskId, 'owner');
    expect(await code(svc.claim(task.taskId, { executor: 'other-agent', owner: 'other-agent' }))).toBe('WRONG_EXECUTOR');
    expect(await code(svc.claim(task.taskId, { executor: 'claude-code', owner: 'someone-else' }))).toBe('INVALID_INPUT');
  });

  it('concurrent claims produce exactly one owner', async () => {
    const { svc } = setup();
    const { task } = await svc.publish(pub);
    await svc.approve(task.taskId, 'owner');
    const results = await Promise.allSettled(
      Array.from({ length: 8 }, (_, i) => svc.claim(task.taskId, { executor: 'claude-code', owner: `claude-code-w${i}` })),
    );
    const won = results.filter((r) => r.status === 'fulfilled');
    expect(won).toHaveLength(1);
    for (const r of results) if (r.status === 'rejected') expect((r.reason as { code: string }).code).toBe('LEASE_HELD');
    const view = await svc.get(task.taskId);
    expect(view.claim?.owner).toBe((won[0] as PromiseFulfilledResult<{ fence: { owner: string } }>).value.fence.owner);
  });

  it('accepts a report only from the current claim holder and associates it with the right task', async () => {
    const { svc } = setup();
    const t1 = (await svc.publish(pub)).task.taskId;
    const t2 = (await svc.publish({ ...pub, clientRef: 'ref-2', title: 'Second' })).task.taskId;
    for (const t of [t1, t2]) await svc.approve(t, 'owner');
    await svc.claim(t1, { executor: 'claude-code', owner: 'claude-code-a' });
    await svc.claim(t2, { executor: 'claude-code', owner: 'claude-code-b' });
    expect(await code(svc.report(t1, { owner: 'claude-code-b', outcome: 'completed', summary: 's' }))).toBe('NOT_CLAIM_OWNER');
    const done = await svc.report(t1, { owner: 'claude-code-a', outcome: 'completed', summary: 'Implemented', details: 'diff stat' });
    expect(done.status).toBe('reported');
    expect(done.report).toMatchObject({ revision: 1, outcome: 'completed', summary: 'Implemented', details: 'diff stat', reportedBy: 'claude-code-a', evidence: 'REPORTED' });
    expect((await svc.getReport(t2)).report).toBeNull(); // the other task is untouched
    expect((await svc.get(t2)).status).toBe('claimed');
    expect(await code(svc.report(t1, { owner: 'claude-code-a', outcome: 'completed', summary: 'again' }))).toBe('INVALID_REVIEW_STATE'); // revision 1 awaits review: no silent replacement
  });

  it('reports a failure and keeps it distinguishable', async () => {
    const { svc } = setup();
    const t = (await svc.publish(pub)).task.taskId;
    await svc.approve(t, 'owner');
    await svc.claim(t, { executor: 'claude-code', owner: 'claude-code-a' });
    const v = await svc.report(t, { owner: 'claude-code-a', outcome: 'failed', summary: 'tests red' });
    expect(v.status).toBe('failed');
    expect(v.report).toMatchObject({ outcome: 'failed', summary: 'tests red', evidence: 'REPORTED' });
    expect(await code(svc.claim(t, { executor: 'claude-code', owner: 'claude-code-a' }))).toBe('ALREADY_CLOSED');
  });

  it('an expired lease can be taken over and the old holder is fenced out', async () => {
    const { svc, clock } = setup();
    const t = (await svc.publish(pub)).task.taskId;
    await svc.approve(t, 'owner');
    await svc.claim(t, { executor: 'claude-code', owner: 'claude-code-a', leaseMs: 1000 });
    expect(await code(svc.claim(t, { executor: 'claude-code', owner: 'claude-code-b' }))).toBe('LEASE_HELD');
    clock.t += 5000;
    expect((await svc.get(t)).status).toBe('approved'); // claimable again
    await svc.claim(t, { executor: 'claude-code', owner: 'claude-code-b' });
    expect(await code(svc.report(t, { owner: 'claude-code-a', outcome: 'completed', summary: 'late' }))).toBe('NOT_CLAIM_OWNER');
    expect((await svc.report(t, { owner: 'claude-code-b', outcome: 'completed', summary: 'ok' })).status).toBe('reported');
  });

  it('cancel closes a task and claim/report are refused afterwards', async () => {
    const { svc } = setup();
    const t = (await svc.publish(pub)).task.taskId;
    expect((await svc.cancel(t, 'withdrawn', 'owner')).status).toBe('cancelled');
    expect(await code(svc.approve(t, 'owner'))).toBe('ALREADY_CLOSED');
    expect(await code(svc.report(t, { owner: 'claude-code-a', outcome: 'completed', summary: 's' }))).toBe('ALREADY_CLOSED');
  });

  it('is a TransportError for contract violations', async () => {
    const { svc } = setup();
    await expect(svc.get('nope')).rejects.toBeInstanceOf(TransportError);
  });
});
