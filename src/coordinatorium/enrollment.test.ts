import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { execFileSync } from 'child_process';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { resolveStateLocation, stateReadTargetOf, stateWriteTargetOf } from './state-location.js';
import { enrollMission, handoffMission, releaseSession, currentMissions } from './enrollment.js';
import { deriveExecutionContext, describeOwnership } from './context.js';
import { startMission, finishMission, listMissions } from './mission.js';
import { createCheckpoint, listCheckpoints } from './checkpoint.js';
import { MissionOwnershipError } from './errors.js';
import { readExecutionConfig } from './execution-config.js';
import { MAX_PRIOR_SESSIONS } from './types.js';

let base: string;
let main: string;
let wtB: string;

function git(cwd: string, ...args: string[]): void {
  execFileSync('git', ['-c', 'user.email=t@t', '-c', 'user.name=t', ...args], { cwd, stdio: 'ignore' });
}
const writeTarget = (dir: string) => stateWriteTargetOf(resolveStateLocation(dir));
const readTarget = (dir: string) => stateReadTargetOf(resolveStateLocation(dir));
const endSession = (dir: string, sessionId: string) => releaseSession(writeTarget(dir), { worktree: ctx(dir).worktree, sessionId });
const ctx = (dir: string, extra: { sessionId?: string; agent?: string; storyId?: string } = {}) =>
  deriveExecutionContext(dir, { agent: extra.agent ?? 'claude-code', source: 'test', ...extra });

beforeEach(() => {
  base = realpathSync(mkdtempSync(join(tmpdir(), 'monolith-enroll-')));
  main = join(base, 'main');
  mkdirSync(main);
  git(main, 'init', '-q', '-b', 'main');
  writeFileSync(join(main, 'a.txt'), 'x');
  git(main, 'add', '.');
  git(main, 'commit', '-qm', 'init');
  wtB = join(base, 'wt-b');
  git(main, 'worktree', 'add', '-q', '-b', 'feature-b', wtB);
});
afterEach(() => rmSync(base, { recursive: true, force: true }));

describe('enrollMission', () => {
  it('SKIPPED for reading: no state is created', async () => {
    const r = await enrollMission(writeTarget(main), { ...ctx(main), intent: 'read' });
    expect(r.status).toBe('SKIPPED');
    expect(await listMissions(readTarget(main))).toEqual([]);
  });

  it('CREATED on the first implementation action, REUSED on the next ones (one mission)', async () => {
    const a = await enrollMission(writeTarget(main), ctx(main, { sessionId: 's1' }));
    expect(a).toMatchObject({ status: 'CREATED', missionId: 'MIS-0001' });
    for (let i = 0; i < 3; i++) {
      expect(await enrollMission(writeTarget(main), ctx(main, { sessionId: 's1' }))).toMatchObject({ status: 'REUSED', missionId: 'MIS-0001' });
    }
    const all = await listMissions(readTarget(main));
    expect(all).toHaveLength(1);
    expect(all[0].owner).toMatchObject({ agent: 'claude-code', worktree: main, sessionId: 's1', branch: 'main' });
    expect(all[0].status).toBe('in_progress');
    expect(all[0].summary).toBeNull();
    expect(await listCheckpoints(readTarget(main), 'MIS-0001')).toEqual([]); // nothing invented
  });

  it('a restarted session (new session id, same context) resumes the same mission', async () => {
    await enrollMission(writeTarget(main), ctx(main, { sessionId: 's1' }));
    await endSession(main, 's1');
    const r = await enrollMission(writeTarget(main), ctx(main, { sessionId: 's2' }));
    expect(r).toMatchObject({ status: 'REUSED', missionId: 'MIS-0001', resumedFromSession: 's1' });
    expect((await listMissions(readTarget(main)))).toHaveLength(1);
  });

  it('two linked worktrees get independent missions in one shared state with unique ids', async () => {
    const a = await enrollMission(writeTarget(main), ctx(main));
    const b = await enrollMission(writeTarget(wtB), ctx(wtB));
    expect([a.missionId, b.missionId]).toEqual(['MIS-0001', 'MIS-0002']);
    expect((await listMissions(readTarget(main))).map((m) => m.owner?.worktree)).toEqual([main, wtB]);
    expect((await listMissions(readTarget(wtB)))).toHaveLength(2);
  });

  it('eight concurrent enrollments of one identity create exactly one mission', async () => {
    const results = await Promise.all(Array.from({ length: 8 }, () => enrollMission(writeTarget(main), ctx(main, { sessionId: 's1' }))));
    expect(results.filter((r) => r.status === 'CREATED')).toHaveLength(1);
    expect(results.filter((r) => r.status === 'REUSED')).toHaveLength(7);
    expect(new Set(results.map((r) => r.missionId)).size).toBe(1);
    expect(await listMissions(readTarget(main))).toHaveLength(1);
  });

  it('concurrent enrollments of different contexts lose nothing and never collide on ids', async () => {
    const results = await Promise.all([
      ...Array.from({ length: 4 }, () => enrollMission(writeTarget(main), ctx(main))),
      ...Array.from({ length: 4 }, () => enrollMission(writeTarget(wtB), ctx(wtB))),
    ]);
    expect(results.filter((r) => r.status === 'CREATED')).toHaveLength(2);
    const ids = (await listMissions(readTarget(main))).map((m) => m.id);
    expect(ids.sort()).toEqual(['MIS-0001', 'MIS-0002']);
  });

  it('never joins a manual mission or another context\'s mission', async () => {
    const manual = await startMission(writeTarget(main), { title: 'manual', system: 's' });
    const r = await enrollMission(writeTarget(main), ctx(main));
    expect(r.status).toBe('CREATED');
    expect(r.missionId).not.toBe(manual.id);
    const manualAfter = (await listMissions(readTarget(main))).find((m) => m.id === manual.id);
    expect(manualAfter?.owner).toBeUndefined(); // legacy mission untouched
  });

  it('CONFLICT when ownership is ambiguous or a different story is requested', async () => {
    await enrollMission(writeTarget(main), ctx(main, { storyId: 'STORY-1' }));
    const other = await enrollMission(writeTarget(main), ctx(main, { storyId: 'STORY-2' }));
    expect(other.status).toBe('CONFLICT');
    expect(other.candidates).toEqual(['MIS-0001']);
    expect(await enrollMission(writeTarget(main), ctx(main, { storyId: 'STORY-1' }))).toMatchObject({ status: 'REUSED', missionId: 'MIS-0001' });
    expect(await listMissions(readTarget(main))).toHaveLength(1);
  });

  it('UNAVAILABLE (never a throw) when the state cannot be used', async () => {
    const loc = resolveStateLocation(main);
    mkdirSync(loc.stateDir, { recursive: true });
    writeFileSync(loc.statePath, '{ not json');
    const r = await enrollMission(writeTarget(main), ctx(main));
    expect(r.status).toBe('UNAVAILABLE');
    expect(r.missionId).toBeNull();
  });

  it('a crash leaves the mission in progress; the same context finds it again without a duplicate', async () => {
    await enrollMission(writeTarget(main), ctx(main, { sessionId: 'dead' }));
    // (process "crashes": nothing finishes the mission)
    const mine = await currentMissions(readTarget(main), ctx(main));
    expect(mine.map((m) => m.status)).toEqual(['in_progress']);
    // No end event was seen: a crash is not proof, so the new session is refused until an explicit handoff.
    const r = await enrollMission(writeTarget(main), ctx(main, { sessionId: 'new' }));
    expect(r.status).toBe('CONFLICT');
    await handoffMission(writeTarget(main), 'MIS-0001', ctx(main, { sessionId: 'new' }), 'previous session crashed', { expectedSession: 'dead' });
    expect(await enrollMission(writeTarget(main), ctx(main, { sessionId: 'new' }))).toMatchObject({ status: 'REUSED', missionId: 'MIS-0001' });
  });
});

describe('session attribution (interleaved sessions in one context)', () => {
  const wt = () => writeTarget(main);
  const rt = () => readTarget(main);

  it('records the displaced session when another session resumes the mission', async () => {
    await enrollMission(wt(), ctx(main, { sessionId: 'A' }));
    await endSession(main, 'A');
    const r = await enrollMission(wt(), ctx(main, { sessionId: 'B' }));
    expect(r).toMatchObject({ status: 'REUSED', missionId: 'MIS-0001', resumedFromSession: 'A' });
    const owner = (await listMissions(rt()))[0].owner;
    expect(owner?.sessionId).toBe('B');
    expect(owner?.priorSessions).toMatchObject([{ sessionId: 'A', supersededBy: 'B' }]);
    expect(owner?.previous).toBeUndefined(); // not an explicit handoff
  });

  it('a displaced session that reappears is a CONFLICT: both are demonstrably active; ownership is not flipped back', async () => {
    await enrollMission(wt(), ctx(main, { sessionId: 'A' }));
    await endSession(main, 'A');
    await enrollMission(wt(), ctx(main, { sessionId: 'B' }));
    const r = await enrollMission(wt(), ctx(main, { sessionId: 'A' }));
    expect(r.status).toBe('CONFLICT');
    expect(r.missionId).toBeNull();
    expect(r.candidates).toEqual(['MIS-0001']);
    expect(r.reason).toMatch(/session A/);
    expect(r.reason).toMatch(/monolith mission handoff MIS-0001/);
    expect((await listMissions(rt()))[0].owner?.sessionId).toBe('B');
    expect(await listMissions(rt())).toHaveLength(1); // no duplicate
  });

  it('the current owner session stays idempotent and is never disturbed by the rejected session', async () => {
    await enrollMission(wt(), ctx(main, { sessionId: 'A' }));
    await endSession(main, 'A');
    await enrollMission(wt(), ctx(main, { sessionId: 'B' }));
    await enrollMission(wt(), ctx(main, { sessionId: 'A' }));
    const before = (await listMissions(rt()))[0];
    const r = await enrollMission(wt(), ctx(main, { sessionId: 'B' }));
    expect(r).toMatchObject({ status: 'REUSED', missionId: 'MIS-0001' });
    expect(r.resumedFromSession).toBeUndefined();
    expect((await listMissions(rt()))[0].updatedAt).toBe(before.updatedAt);
  });

  it('a chain of recoveries (A -> B -> C) is allowed and fully recorded', async () => {
    for (const s of ['A', 'B', 'C']) {
      expect((await enrollMission(wt(), ctx(main, { sessionId: s }))).status).toBe(s === 'A' ? 'CREATED' : 'REUSED');
      await endSession(main, s);
    }
    const owner = (await listMissions(rt()))[0].owner;
    expect(owner?.sessionId).toBe('C');
    expect(owner?.priorSessions?.map((p) => [p.sessionId, p.supersededBy])).toEqual([['A', 'B'], ['B', 'C']]);
  });

  it('explicit handoff to the displaced session resolves the conflict and keeps the other session excluded', async () => {
    await enrollMission(wt(), ctx(main, { sessionId: 'A' }));
    await endSession(main, 'A');
    await enrollMission(wt(), ctx(main, { sessionId: 'B' }));
    expect((await enrollMission(wt(), ctx(main, { sessionId: 'A' }))).status).toBe('CONFLICT');
    await handoffMission(wt(), 'MIS-0001', ctx(main, { sessionId: 'A' }), 'A is the session the owner wants to keep');
    const m = (await listMissions(rt()))[0];
    expect(m.owner?.sessionId).toBe('A');
    expect(m.owner?.previous).toMatchObject([{ sessionId: 'B', reason: 'A is the session the owner wants to keep' }]);
    expect(await enrollMission(wt(), ctx(main, { sessionId: 'A' }))).toMatchObject({ status: 'REUSED', missionId: 'MIS-0001' });
    expect((await enrollMission(wt(), ctx(main, { sessionId: 'B' }))).status).toBe('CONFLICT');
  });

  it('concurrent first calls of two live sessions create one mission; the other is refused, never displacing', async () => {
    const results = await Promise.all([
      ...Array.from({ length: 4 }, () => enrollMission(wt(), ctx(main, { sessionId: 'A' }))),
      ...Array.from({ length: 4 }, () => enrollMission(wt(), ctx(main, { sessionId: 'B' }))),
    ]);
    expect(await listMissions(rt())).toHaveLength(1);
    expect(results.filter((r) => r.status === 'CREATED')).toHaveLength(1);
    const owner = (await listMissions(rt()))[0].owner;
    expect(owner?.priorSessions).toBeUndefined();
    const winner = owner?.sessionId as string;
    expect(results.filter((r) => r.status === 'CONFLICT')).toHaveLength(4);
    expect(results.filter((r) => r.status !== 'CONFLICT')).toHaveLength(4);
    expect(winner === 'A' || winner === 'B').toBe(true);
  });

  it('a session id supplied once and omitted later (CLI) never counts as a takeover', async () => {
    await enrollMission(wt(), ctx(main, { sessionId: 'A' }));
    expect(await enrollMission(wt(), ctx(main))).toMatchObject({ status: 'REUSED', missionId: 'MIS-0001' });
    expect((await listMissions(rt()))[0].owner).toMatchObject({ sessionId: 'A' });
  });

  it('a mission enrolled without a session id adopts the first session without recording a displacement', async () => {
    await enrollMission(wt(), ctx(main));
    const r = await enrollMission(wt(), ctx(main, { sessionId: 'A' }));
    expect(r).toMatchObject({ status: 'REUSED' });
    expect(r.resumedFromSession).toBeUndefined();
    expect((await listMissions(rt()))[0].owner?.priorSessions).toBeUndefined();
  });

  it('the history is bounded', async () => {
    for (let i = 0; i < 30; i++) {
      await enrollMission(wt(), ctx(main, { sessionId: `S${i}` }));
      await endSession(main, `S${i}`);
    }
    const owner = (await listMissions(rt()))[0].owner;
    expect(owner?.sessionId).toBe('S29');
    expect(owner?.priorSessions?.length).toBe(MAX_PRIOR_SESSIONS);
    expect(owner?.priorSessions?.at(-1)).toMatchObject({ sessionId: 'S28', supersededBy: 'S29' });
  });
});

describe('ownership', () => {
  it('rejects checkpoint and finish of another context\'s mission; the owner may', async () => {
    await enrollMission(writeTarget(main), ctx(main));
    await expect(finishMission(writeTarget(wtB), 'MIS-0001', { result: 'completed' }, ctx(wtB))).rejects.toBeInstanceOf(MissionOwnershipError);
    await expect(createCheckpoint(writeTarget(wtB), 'MIS-0001', { summary: 'x' }, ctx(wtB))).rejects.toBeInstanceOf(MissionOwnershipError);
    expect((await listMissions(readTarget(main)))[0].status).toBe('in_progress');
    await createCheckpoint(writeTarget(main), 'MIS-0001', { summary: 'done part' }, ctx(main));
    expect((await finishMission(writeTarget(main), 'MIS-0001', { result: 'completed' }, ctx(main))).status).toBe('completed');
  });

  it('legacy (unowned) missions stay unrestricted for any actor', async () => {
    await startMission(writeTarget(main), { title: 'm', system: 's' });
    await createCheckpoint(writeTarget(wtB), 'MIS-0001', { summary: 'ok' }, ctx(wtB));
    expect((await finishMission(writeTarget(wtB), 'MIS-0001', { result: 'completed' }, ctx(wtB))).status).toBe('completed');
  });

  it('library callers that pass no actor keep the old behaviour', async () => {
    await enrollMission(writeTarget(main), ctx(main));
    expect((await finishMission(writeTarget(wtB), 'MIS-0001', { result: 'cancelled' })).status).toBe('cancelled');
  });

  it('handoff is the only way across contexts; it records the previous owner and needs a reason', async () => {
    await enrollMission(writeTarget(main), ctx(main, { sessionId: 's1' }));
    await expect(handoffMission(writeTarget(wtB), 'MIS-0001', ctx(wtB), '  ')).rejects.toThrow(/reason/);
    const m = await handoffMission(writeTarget(wtB), 'MIS-0001', ctx(wtB), 'agent A crashed');
    expect(m.owner?.worktree).toBe(wtB);
    expect(m.owner?.previous).toMatchObject([{ worktree: main, sessionId: 's1', reason: 'agent A crashed' }]);
    await createCheckpoint(writeTarget(wtB), 'MIS-0001', { summary: 'continued' }, ctx(wtB));
    await expect(createCheckpoint(writeTarget(main), 'MIS-0001', { summary: 'x' }, ctx(main))).rejects.toBeInstanceOf(MissionOwnershipError);
  });

  it('liveness: only a vanished worktree is "confirmed orphaned"; silence is "unknown"', async () => {
    await enrollMission(writeTarget(wtB), ctx(wtB));
    const m = (await listMissions(readTarget(main)))[0];
    expect(describeOwnership(m, ctx(main))).toMatchObject({ relation: 'other-context', liveness: 'unknown' });
    expect(describeOwnership(m, ctx(wtB))).toMatchObject({ relation: 'this-context' });
    rmSync(wtB, { recursive: true, force: true });
    expect(describeOwnership(m, ctx(main))).toMatchObject({ liveness: 'confirmed-orphaned' });
    expect((await listMissions(readTarget(main)))[0].status).toBe('in_progress'); // never auto-closed
  });
});

describe('execution config', () => {
  it('defaults to off; managed only by explicit opt-in; invalid values are reported, not guessed', () => {
    expect(readExecutionConfig(main).mode).toBe('off');
    writeFileSync(join(main, 'monolith.config.json'), JSON.stringify({ execution: { mode: 'managed' } }));
    expect(readExecutionConfig(main)).toMatchObject({ mode: 'managed', onEnrollmentFailure: 'deny', status: 'ok' });
    writeFileSync(join(main, 'monolith.config.json'), JSON.stringify({ execution: { mode: 'strict' } }));
    expect(readExecutionConfig(main)).toMatchObject({ mode: 'off', status: 'invalid' });
    // An explicit "managed" survives a bad sibling value (strict default); an unknown mode is never guessed.
    writeFileSync(join(main, 'monolith.config.json'), JSON.stringify({ execution: { mode: 'managed', onEnrollmentFailure: 'alow' } }));
    expect(readExecutionConfig(main)).toMatchObject({ mode: 'managed', onEnrollmentFailure: 'deny', status: 'invalid' });
    writeFileSync(join(main, 'monolith.config.json'), JSON.stringify({ execution: { mode: 'off', onEnrollmentFailure: 'alow' } }));
    expect(readExecutionConfig(main)).toMatchObject({ mode: 'off', status: 'invalid' });
    writeFileSync(join(main, 'monolith.config.json'), '{oops');
    expect(readExecutionConfig(main)).toMatchObject({ mode: 'off', status: 'unreadable' });
  });
});

describe('mission continuity (cross-session)', () => {
  const wt = () => writeTarget(main);
  const rt = () => readTarget(main);

  it('B: an active owner session is never displaced silently; the refusal names the mission, the owner and the safe actions', async () => {
    await enrollMission(wt(), ctx(main, { sessionId: 'A' }));
    const before = (await listMissions(rt()))[0];
    const r = await enrollMission(wt(), ctx(main, { sessionId: 'B' }));
    expect(r.status).toBe('CONFLICT');
    expect(r.candidates).toEqual(['MIS-0001']);
    expect(r.reason).toContain('MIS-0001');
    expect(r.reason).toContain('session A');
    expect(r.reason).toContain('monolith mission handoff MIS-0001');
    const after = (await listMissions(rt()))[0];
    expect(after).toEqual(before); // nothing written
    expect(await enrollMission(wt(), ctx(main, { sessionId: 'A' }))).toMatchObject({ status: 'REUSED' });
  });

  it('A: continuation after a reported end keeps the mission, its checkpoints and the history', async () => {
    await enrollMission(wt(), ctx(main, { sessionId: 'A' }));
    await createCheckpoint(wt(), 'MIS-0001', { summary: 'did a thing' }, ctx(main, { sessionId: 'A' }));
    expect(await endSession(main, 'A')).toEqual(['MIS-0001']);
    expect(await enrollMission(wt(), ctx(main, { sessionId: 'B' }))).toMatchObject({ status: 'REUSED', missionId: 'MIS-0001', resumedFromSession: 'A' });
    expect(await listMissions(rt())).toHaveLength(1);
    expect(await listCheckpoints(rt(), 'MIS-0001')).toHaveLength(1);
    const o = (await listMissions(rt()))[0].owner;
    expect(o?.sessionEndedAt).toBeUndefined();
    expect(o?.priorSessions).toMatchObject([{ sessionId: 'A', supersededBy: 'B' }]);
  });

  it('a session end of a superseded session or of an unknown session changes nothing', async () => {
    await enrollMission(wt(), ctx(main, { sessionId: 'A' }));
    await endSession(main, 'A');
    await enrollMission(wt(), ctx(main, { sessionId: 'B' }));
    const before = (await listMissions(rt()))[0];
    expect(await endSession(main, 'A')).toEqual([]);
    expect(await endSession(main, 'nope')).toEqual([]);
    expect((await listMissions(rt()))[0]).toEqual(before);
    expect((await enrollMission(wt(), ctx(main, { sessionId: 'C' }))).status).toBe('CONFLICT');
  });

  it('the same session coming back after its end event (--resume) is live again and is not displaced by a newcomer', async () => {
    await enrollMission(wt(), ctx(main, { sessionId: 'A' }));
    await endSession(main, 'A');
    expect((await enrollMission(wt(), ctx(main, { sessionId: 'A' }))).status).toBe('REUSED');
    expect((await listMissions(rt()))[0].owner?.sessionEndedAt).toBeUndefined();
    expect((await enrollMission(wt(), ctx(main, { sessionId: 'B' }))).status).toBe('CONFLICT');
  });

  it('a session end with nothing to mark does not rewrite the state', async () => {
    await enrollMission(wt(), ctx(main, { sessionId: 'A' }));
    const before = (await listMissions(rt()))[0].updatedAt;
    expect(await endSession(main, 'unknown')).toEqual([]);
    expect((await listMissions(rt()))[0].updatedAt).toBe(before);
  });

  it('a handoff to the owner session after its end marker clears the marker without a self-entry in the history', async () => {
    await enrollMission(wt(), ctx(main, { sessionId: 'A' }));
    await endSession(main, 'A');
    await handoffMission(wt(), 'MIS-0001', ctx(main, { sessionId: 'A' }), 'A is back');
    const o = (await listMissions(rt()))[0].owner;
    expect(o?.sessionEndedAt).toBeUndefined();
    expect(o?.previous).toBeUndefined();
    expect((await enrollMission(wt(), ctx(main, { sessionId: 'B' }))).status).toBe('CONFLICT');
  });

  it('two concurrent continuations after an end yield exactly one owner', async () => {
    await enrollMission(wt(), ctx(main, { sessionId: 'A' }));
    await endSession(main, 'A');
    const rs = await Promise.all(['B', 'C', 'B', 'C'].map((s) => enrollMission(wt(), ctx(main, { sessionId: s }))));
    const owner = (await listMissions(rt()))[0].owner;
    expect(owner?.priorSessions).toHaveLength(1);
    expect(rs.filter((r) => r.resumedFromSession !== undefined)).toHaveLength(1);
    expect(['B', 'C']).toContain(owner?.sessionId);
    const loser = owner?.sessionId === 'B' ? 'C' : 'B';
    expect((await enrollMission(wt(), ctx(main, { sessionId: loser }))).status).toBe('CONFLICT');
  });

  it('C/D: handoff recovers a crashed session, keeps history and checkpoints, and invalidates the old session', async () => {
    await enrollMission(wt(), ctx(main, { sessionId: 'A' }));
    await createCheckpoint(wt(), 'MIS-0001', { summary: 'progress' }, ctx(main, { sessionId: 'A' }));
    await handoffMission(wt(), 'MIS-0001', ctx(main, { sessionId: 'B' }), 'A crashed', { expectedSession: 'A' });
    const m = (await listMissions(rt()))[0];
    expect(m.owner).toMatchObject({ sessionId: 'B', previous: [{ sessionId: 'A', reason: 'A crashed' }] });
    expect(await listCheckpoints(rt(), 'MIS-0001')).toHaveLength(1);
    // E: the stale session can neither enrol nor change the mission
    expect((await enrollMission(wt(), ctx(main, { sessionId: 'A' }))).status).toBe('CONFLICT');
    const stale = ctx(main, { sessionId: 'A' });
    await expect(createCheckpoint(wt(), 'MIS-0001', { summary: 'late' }, stale)).rejects.toBeInstanceOf(MissionOwnershipError);
    await expect(finishMission(wt(), 'MIS-0001', { result: 'completed' }, stale)).rejects.toBeInstanceOf(MissionOwnershipError);
    expect(await listCheckpoints(rt(), 'MIS-0001')).toHaveLength(1);
    expect((await listMissions(rt()))[0].status).toBe('in_progress');
  });

  it('handoff is idempotent on retry, and compare-and-swap rejects a stale expectation', async () => {
    await enrollMission(wt(), ctx(main, { sessionId: 'A' }));
    await handoffMission(wt(), 'MIS-0001', ctx(main, { sessionId: 'B' }), 'take over', { expectedSession: 'A' });
    const once = (await listMissions(rt()))[0];
    await handoffMission(wt(), 'MIS-0001', ctx(main, { sessionId: 'B' }), 'take over', { expectedSession: 'A' }); // retry
    expect((await listMissions(rt()))[0]).toEqual(once);
    // a competing handoff that still believes A owns it is refused
    await expect(handoffMission(wt(), 'MIS-0001', ctx(main, { sessionId: 'C' }), 'me too', { expectedSession: 'A' })).rejects.toThrow(/now owned by session B/);
    expect((await listMissions(rt()))[0]).toEqual(once);
  });

  it('concurrent handoffs expecting the same owner: exactly one wins', async () => {
    await enrollMission(wt(), ctx(main, { sessionId: 'A' }));
    const rs = await Promise.allSettled(['B', 'C'].map((s) => handoffMission(wt(), 'MIS-0001', ctx(main, { sessionId: s }), 'x', { expectedSession: 'A' })));
    expect(rs.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(['B', 'C']).toContain((await listMissions(rt()))[0].owner?.sessionId);
  });

  it('other independent missions (other worktrees) are unaffected', async () => {
    await enrollMission(wt(), ctx(main, { sessionId: 'A' }));
    await enrollMission(wt(), ctx(wtB, { sessionId: 'X' }));
    await endSession(main, 'A');
    expect((await enrollMission(wt(), ctx(wtB, { sessionId: 'X' }))).status).toBe('REUSED');
    const ms = await listMissions(rt());
    expect(ms.find((m) => m.owner?.worktree === ctx(wtB).worktree)?.owner?.sessionEndedAt).toBeUndefined();
  });
});
