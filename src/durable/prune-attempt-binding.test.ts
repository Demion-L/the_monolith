/**
 * IDEA-031 (pending-prune TEST-5): the referrer check of one pruner must not license the commit of ANOTHER prune
 * attempt. Deterministic schedule with two pruners and one creator over a single store.
 */
import { describe, it, expect, afterEach } from 'vitest';
import { mkdtempSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { DurableTasks } from './runtime.js';
import { FsEventStore } from './fs-store.js';
import { MemoryEventStore } from './memory-store.js';
import type { EventStore } from './store.js';

const dirs: string[] = [];
afterEach(() => { while (dirs.length) rmSync(dirs.pop() as string, { recursive: true, force: true }); });

const gate = () => {
  let open!: () => void;
  const opened = new Promise<void>((r) => (open = r));
  return { open, opened };
};

/** `over` replaces single methods; everything else goes to the shared store. */
const wrap = (inner: EventStore, over: Partial<EventStore>): EventStore =>
  new Proxy(inner, {
    get: (t, k) => (over as Record<string | symbol, unknown>)[k] ?? (typeof (t as never)[k] === 'function' ? ((t as never)[k] as (...a: unknown[]) => unknown).bind(t) : (t as never)[k]),
  });

const stores: Array<[string, () => EventStore]> = [
  ['memory', () => new MemoryEventStore()],
  ['fs', () => {
    const dir = mkdtempSync(join(tmpdir(), 'prune-bind-'));
    dirs.push(dir);
    const s = new FsEventStore({ target: { scope: 'trusted-directory', dir }, durability: 'file' });
    s.initializeProtocolSync();
    return s;
  }],
];

describe.each(stores)('prune commit is bound to the checked attempt (%s)', (_name, make) => {
  it('a pruner whose check preceded the child does not commit a newer, unchecked attempt', async () => {
    const store = make();
    const rt = new DurableTasks({ store });
    await rt.createTask({ taskId: 'P', kind: 'k', goal: 'g' });
    await rt.complete(await rt.claim('P', { owner: 'w' }), 1);

    const bAtMark = gate(), bMayMark = gate(), bMarked = gate(), bMayContinue = gate();
    const aAtPrune = gate(), aMayPrune = gate();
    const b = new DurableTasks({ store: wrap(store, {
      markPruned: async (t) => { bAtMark.open(); await bMayMark.opened; const r = await store.markPruned!(t); bMarked.open(); await bMayContinue.opened; return r; },
    }) });
    const a = new DurableTasks({ store: wrap(store, {
      prune: async (...args: Parameters<EventStore['prune']>) => { aAtPrune.open(); await aMayPrune.opened; return store.prune(...args); },
    }) });
    const atPin = gate(), mayPin = gate();
    const creator = new DurableTasks({ store: wrap(store, {
      pinReference: async (...args) => { atPin.open(); await mayPin.opened; return store.pinReference!(...args); },
    }) });
    const policy = { terminalRetentionMs: 0 };

    const created = creator.createTask({ taskId: 'C', kind: 'k', goal: 'g', parentTaskId: 'P' });
    await atPin.opened; // the creator saw a live parent and has not pinned yet
    const bRun = b.pruneTask('P', policy).then(() => 'PRUNED', (e) => e.code as string);
    await bAtMark.opened; // B saw no referrer and has not opened an attempt
    const aRun = a.pruneTask('P', policy).then(() => 'PRUNED', (e) => e.code as string);
    await aAtPrune.opened; // A: attempt 1 open, late check found nobody
    mayPin.open(); // the pin aborts attempt 1, the child is published
    expect((await created).created).toBe(true);
    bMayMark.open();
    await bMarked.opened; // B: attempt 2 open, not yet checked
    aMayPrune.open();
    expect(await aRun).toBe('RETENTION_REFUSED');
    bMayContinue.open();
    expect(await bRun).toBe('RETENTION_REFUSED');

    expect((await rt.getState('P')).status).toBe('completed');
    expect((await rt.getState('C')).status).toBe('active');
    expect((await rt.claim('C', { owner: 'w' })).epoch).toBe(1);
  });
});

describe.each(stores)('a pruner resuming an open attempt is bound to the one it found (%s)', (_name, make) => {
  /** A completed task whose first pruner stopped after publishing its attempt. */
  async function interrupted() {
    const store = make();
    const rt = new DurableTasks({ store });
    await rt.createTask({ taskId: 'P', kind: 'k', goal: 'g' });
    await rt.complete(await rt.claim('P', { owner: 'w' }), 1);
    let tomb!: Parameters<EventStore['prune']>[0];
    const crashing = new DurableTasks({ store: wrap(store, { prune: async (t) => { tomb = t; throw new Error('crash'); } }) });
    await expect(crashing.pruneTask('P', { terminalRetentionMs: 0 })).rejects.toThrow('crash');
    return { store, rt, tomb };
  }

  // `reportsAttempt: false` is a custom store whose `LogRead` has no `prune`: the attempt comes from `markPruned`.
  it.each([true, false])('does not commit an attempt somebody opened after its referrer check (LogRead.prune: %s)', async (reportsAttempt) => {
    const { store, rt, tomb } = await interrupted();
    const atPrune = gate(), mayPrune = gate();
    const resuming = new DurableTasks({ store: wrap(store, {
      prune: async (...args: Parameters<EventStore['prune']>) => { atPrune.open(); await mayPrune.opened; return store.prune(...args); },
      ...(reportsAttempt ? {} : { readLog: async (...args: Parameters<EventStore['readLog']>) => ({ ...(await store.readLog(...args)), prune: undefined }) }),
    }) });
    const run = resuming.pruneTask('P', { terminalRetentionMs: 0 }).then(() => 'PRUNED', (e) => e.code as string);
    await atPrune.opened;
    await store.withdrawTombstone!(tomb); // as a child's pin would
    await store.markPruned!(tomb); // the next attempt, checked by nobody
    mayPrune.open();
    expect(await run).toBe('RETENTION_REFUSED');
    // The unchecked attempt is still only open: nothing was committed or removed.
    expect((await store.readLog('P', { rawEvents: true })).prune).toMatchObject({ kind: 'preparing', attempt: 2 });
  });

  it('does not open a new attempt, skipping the retention period, when the one it found is withdrawn', async () => {
    const { store, rt, tomb } = await interrupted();
    const resuming = new DurableTasks({ store: wrap(store, {
      readLog: async (...args: Parameters<EventStore['readLog']>) => {
        const read = await store.readLog(...args);
        if (read.tombstone) await store.withdrawTombstone!(tomb);
        return read;
      },
    }) });
    await expect(resuming.pruneTask('P', { terminalRetentionMs: 1e12 })).rejects.toMatchObject({ code: 'RETENTION_REFUSED' });
    expect((await rt.getState('P')).status).toBe('completed');
  });
});
