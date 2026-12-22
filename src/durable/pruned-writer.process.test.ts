/**
 * DURABLE-PIN-RACE-001: the roll-forward of a committed prune removes the task's files, including the staging files of a
 * writer that is publishing into the same directory at that moment. Its write never becomes part of the log, and it must
 * be told the domain fact (the task is pruned), not `STORE_IO` or "the log is corrupt".
 *
 * Deterministic: the write primitive is stopped at a chosen syscall and a REAL second process runs the whole prune there
 * (`spawnSync`), so there is no timing and nothing to retry.
 */
import { describe, it, expect, beforeAll, afterAll, afterEach } from 'vitest';
import * as fs from 'fs';
import { tmpdir } from 'os';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
import { spawnSync } from 'child_process';
import ts from 'typescript';
import { DurableTasks } from './runtime.js';
import { FsEventStore } from './fs-store.js';
import { createFsStoreWithSeams } from './testing.js';
import { TaskPrunedError, ValidationError } from './errors.js';
import { stampEvent } from './log.js';
import type { FsOps } from '../root/index.js';

const srcRoot = join(dirname(fileURLToPath(import.meta.url)), '..');
let build: string;
const dirs: string[] = [];

function compileTree(from: string, to: string): void {
  for (const e of fs.readdirSync(from, { withFileTypes: true })) {
    if (e.isDirectory()) compileTree(join(from, e.name), join(to, e.name));
    else if (e.name.endsWith('.ts') && !e.name.endsWith('.test.ts')) {
      fs.mkdirSync(to, { recursive: true });
      const out = ts.transpileModule(fs.readFileSync(join(from, e.name), 'utf8'), {
        compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
      });
      fs.writeFileSync(join(to, e.name.replace(/\.ts$/, '.js')), out.outputText);
    }
  }
}

const PRUNER = `
import { DurableTasks, FsEventStore } from './durable/index.js';
const store = new FsEventStore({ target: { scope: 'trusted-directory', dir: process.argv[2] }, durability: 'file' });
await new DurableTasks({ store }).pruneTask('P', { terminalRetentionMs: 0 });
process.stdout.write('PRUNED');
`;

beforeAll(() => {
  build = fs.mkdtempSync(join(tmpdir(), 'durable-pruned-writer-build-'));
  fs.writeFileSync(join(build, 'package.json'), '{"type":"module"}');
  compileTree(join(srcRoot, 'durable'), join(build, 'durable'));
  compileTree(join(srcRoot, 'root'), join(build, 'root'));
  fs.writeFileSync(join(build, 'pruner.mjs'), PRUNER);
});
afterAll(() => fs.rmSync(build, { recursive: true, force: true }));
afterEach(() => {
  while (dirs.length) fs.rmSync(dirs.pop() as string, { recursive: true, force: true });
});

/** A store directory holding the finished task `P`. */
async function finishedParent(): Promise<string> {
  const dir = fs.mkdtempSync(join(tmpdir(), 'durable-pruned-writer-'));
  dirs.push(dir);
  const store = new FsEventStore({ target: { scope: 'trusted-directory', dir }, durability: 'file' });
  store.initializeProtocolSync();
  const rt = new DurableTasks({ store });
  await rt.createTask({ taskId: 'P', kind: 'k', goal: 'g' });
  await rt.complete(await rt.claim('P', { owner: 'w' }), 1);
  return dir;
}

type Point = 'checking-directory' | 'opening-directory' | 'before-verify' | 'before-link' | 'after-link';

/** A store that runs the pruner in another process at `point` of its first write into `tasks/P/<sub>/`. */
function interrupted(dir: string, sub: 'refs' | 'events' | 'segments', point: Point): { store: FsEventStore; pruned: () => boolean; arm: () => void } {
  let watched: number | null = null;
  let done = false;
  let armed = false;
  const inSub = (p: unknown): boolean => String(p).includes(`/tasks/P/${sub}/`);
  const prune = (): void => {
    done = true;
    const r = spawnSync(process.execPath, [join(build, 'pruner.mjs'), dir], { encoding: 'utf8', timeout: 30_000 });
    if (r.stdout !== 'PRUNED') throw new Error(`the pruner did not prune: ${r.stdout}${r.stderr}`);
  };
  const ops: Partial<FsOps> = {
    // `openParent`: the directory was seen (or just created) and is gone before anything is written into it.
    lstatSync: ((p: fs.PathLike, o?: fs.StatSyncOptions) => {
      if (armed && !done && point === 'checking-directory' && String(p).endsWith(`/tasks/P/${sub}`) && fs.existsSync(p)) prune();
      const st = fs.lstatSync(p, o);
      if (armed && !done && point === 'opening-directory' && String(p).endsWith(`/tasks/P/${sub}`)) prune();
      return st;
    }) as typeof fs.lstatSync,
    openSync: ((...a: Parameters<typeof fs.openSync>) => {
      const fd = fs.openSync(...a);
      if (watched === null && inSub(a[0]) && String(a[0]).includes('.tmp.')) watched = fd;
      return fd;
    }) as typeof fs.openSync,
    fchmodSync: ((fd: number, mode: fs.Mode) => {
      fs.fchmodSync(fd, mode);
      if (armed && !done && point === 'before-verify' && fd === watched) prune();
    }) as typeof fs.fchmodSync,
    linkSync: ((from: fs.PathLike, to: fs.PathLike) => {
      if (armed && !done && point === 'before-link' && inSub(to)) prune();
      fs.linkSync(from, to);
    }) as typeof fs.linkSync,
    unlinkSync: ((p: fs.PathLike) => {
      fs.unlinkSync(p);
      if (armed && !done && point === 'after-link' && inSub(p) && String(p).includes('.tmp.')) prune();
    }) as typeof fs.unlinkSync,
  };
  return { store: createFsStoreWithSeams({ target: { scope: 'trusted-directory', dir }, durability: 'file', ops }), pruned: () => done, arm: () => void (armed = true) };
}

describe('a writer interrupted by the roll-forward of a committed prune', () => {
  it.each(['checking-directory', 'opening-directory', 'before-verify', 'before-link'] as const)('pinning a child reference (%s): the creation is refused as for a pruned parent', async (point) => {
    const dir = await finishedParent();
    const { store, pruned, arm } = interrupted(dir, 'refs', point);
    const rt = new DurableTasks({ store });
    arm();
    await expect(rt.createTask({ taskId: 'C', kind: 'k', goal: 'g', parentTaskId: 'P' })).rejects.toBeInstanceOf(ValidationError);
    expect(pruned()).toBe(true);
    expect((await store.readLog('C')).exists).toBe(false);
  }, 60_000);

  it.each(['checking-directory', 'opening-directory', 'before-verify', 'before-link', 'after-link'] as const)('compacting (%s): TASK_PRUNED, not STORE_IO or a corrupt log', async (point) => {
    const dir = await finishedParent();
    const { store, pruned, arm } = interrupted(dir, 'segments', point);
    const { events } = await store.readLog('P');
    arm();
    await expect(store.compact('P', events.length, events)).rejects.toBeInstanceOf(TaskPrunedError);
    expect(pruned()).toBe(true);
  }, 60_000);

  it.each(['checking-directory', 'opening-directory', 'before-verify', 'before-link'] as const)('appending (%s): TASK_PRUNED, and the log stays pruned', async (point) => {
    const dir = await finishedParent();
    const { store, pruned, arm } = interrupted(dir, 'events', point);
    const { events } = await store.readLog('P');
    const last = events[events.length - 1]!;
    const next = stampEvent('P', last.seq + 1, new Date().toISOString(), last.hash, { type: 'task.cancelled', actor: null, data: { reason: 'late writer' } });
    arm();
    await expect(store.append(next)).rejects.toBeInstanceOf(TaskPrunedError);
    expect(pruned()).toBe(true);
    // A writer that re-created the directory may leave a file behind; it is not part of the pruned log.
    const after = await store.readLog('P');
    expect(after.tombstone).toBeTruthy();
    expect(after.events).toEqual([]);
  }, 60_000);
});
