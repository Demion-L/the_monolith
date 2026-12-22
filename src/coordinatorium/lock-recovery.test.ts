/**
 * IDEA-027 — State Keeper crash and reboot recovery. Writers are real processes running the tracked build
 * (`dist/`); a reboot is represented by the lock record naming another boot, which is exactly what a reboot leaves.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { existsSync, linkSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import {
  captureIdentity,
  forceRecoverLock,
  formatLockRecord,
  inspectLockState,
  isLocalFilesystem,
  judgeOwner,
  acquireLock,
  type LockRecord,
  type ProcOps,
} from './lock.js';
import { LockTimeoutError } from './errors.js';
import { mutateState, readState, trustedDirectoryTarget } from './state-keeper.js';
import { startMission, listMissions } from './mission.js';

const DIST = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'dist', 'coordinatorium');
const OLD_BOOT = '5794b8b6-2d8c-4449-81d1-b4e63be8c042';
const OTHER_HOST = '0123456789abcdef';

let dir: string;
let lock: string;
const children: ChildProcess[] = [];
beforeEach(() => {
  dir = realpathSync(mkdtempSync(join(tmpdir(), 'lock-recovery-')));
  lock = join(dir, 'state.json.lock');
});
afterEach(() => {
  for (const c of children.splice(0)) c.kill('SIGKILL');
  rmSync(dir, { recursive: true, force: true });
});

const ours = captureIdentity();
/** Reboot proof needs a machine identity and an allowlisted local filesystem under the temp directory. */
const rebootProvable = ours.host !== undefined && isLocalFilesystem(tmpdir());
const deadPid = (): number => spawnSync(process.execPath, ['-e', '']).pid as number;
const record = (over: Partial<LockRecord> = {}): LockRecord => ({ pid: deadPid(), nonce: '2c71f564ca56b1c9', ...ours, ...over });
const rebooted = (over: Partial<LockRecord> = {}): LockRecord => record({ boot: OLD_BOOT, ...over });
const put = (path: string, r: LockRecord): string => {
  writeFileSync(path, formatLockRecord(r), { mode: 0o600 });
  return formatLockRecord(r);
};
const quick = { timeoutMs: 400, retryDelayMs: 10 };
const seed = (title = 'kept'): Promise<unknown> => startMission(trustedDirectoryTarget(dir), { title, system: 'test' });

/** A real writer process: registers `count` missions one after another. */
function writer(title: string, count: number): ChildProcess {
  const script = `
    const { startMission } = await import(${JSON.stringify(pathToFileURL(join(DIST, 'mission.js')).href)});
    const { trustedDirectoryTarget } = await import(${JSON.stringify(pathToFileURL(join(DIST, 'state-keeper.js')).href)});
    for (let i = 0; i < ${count}; i++) {
      await startMission(trustedDirectoryTarget(${JSON.stringify(dir)}), { title: ${JSON.stringify(title)} + i, system: 'test' });
      process.stdout.write('ok\\n');
    }`;
  const child = spawn(process.execPath, ['--input-type=module', '-e', script], { stdio: ['ignore', 'pipe', 'pipe'] });
  children.push(child);
  return child;
}
const exit = (c: ChildProcess): Promise<{ code: number | null; err: string }> => {
  let err = '';
  c.stderr?.on('data', (d) => (err += d));
  return new Promise((resolve) => c.once('close', (code) => resolve({ code, err })));
};

describe('A: a writer killed at an arbitrary moment', () => {
  it('never loses a committed mission and never blocks the next writer', async () => {
    await seed();
    let committed = 1;
    for (let round = 0; round < 25; round++) {
      const w = writer(`r${round}-`, 1000);
      const done = exit(w);
      let seen = 0;
      await new Promise<void>((resolve) => {
        w.stdout?.on('data', (d: Buffer) => {
          seen += d.toString().split('\n').length - 1;
          if (seen > 0) resolve();
        });
      });
      await new Promise((r) => setTimeout(r, (round * 7) % 23));
      w.kill('SIGKILL');
      await done;
      committed += seen;
      // The next write is the recovery: it must succeed whatever the victim left behind.
      await mutateState(trustedDirectoryTarget(dir), () => undefined);
      const missions = await listMissions(trustedDirectoryTarget(dir));
      expect(missions.length).toBeGreaterThanOrEqual(committed);
      expect(existsSync(lock)).toBe(false);
    }
  }, 60_000);

  it('recovers a lock still linked to its staging name (killed between link() and unlink)', async () => {
    const r = record();
    const staging = `${lock}.creating.${r.pid}.${r.nonce}`;
    put(staging, r);
    linkSync(staging, lock);
    (await acquireLock(lock, quick))();
    expect(readdirSync(dir)).toEqual([]);
  });

  it('a live publisher caught between those two calls is waited for, not treated as unsafe', async () => {
    const r = record({ pid: process.ppid, start: null });
    const staging = `${lock}.creating.${r.pid}.${r.nonce}`;
    put(staging, r);
    linkSync(staging, lock);
    await expect(acquireLock(lock, quick)).rejects.toBeInstanceOf(LockTimeoutError);
    expect(readdirSync(dir).sort()).toHaveLength(2);
  });

  it('an unfinished temporary state file is reported and never promoted', async () => {
    await seed();
    const tmp = join(dir, 'state.json.tmp.827193.d1a62ba2db1883de');
    writeFileSync(tmp, '{"schemaVersion":3,"revision":99');
    await seed('after');
    expect((await readState(trustedDirectoryTarget(dir))).revision).toBe(2);
    expect(existsSync(tmp)).toBe(true);
    expect(inspectLockState(lock).residue).toEqual(['state.json.tmp.827193.d1a62ba2db1883de']);
  });
});

describe('B: a lock left over from before a reboot', () => {
  it.runIf(rebootProvable)('same machine, local filesystem: recovered automatically, state intact', async () => {
    await seed();
    put(lock, rebooted());
    await seed('after reboot');
    expect((await listMissions(trustedDirectoryTarget(dir))).map((m) => m.title)).toEqual(['kept', 'after reboot']);
  });

  it.runIf(rebootProvable)('a reboot is proof even if the old pid is now in use', async () => {
    put(lock, rebooted({ pid: process.ppid }));
    (await acquireLock(lock, quick))();
    expect(existsSync(lock)).toBe(false);
  });

  it('another machine, or a record without a machine identity, is never recovered', async () => {
    const { host: _host, ...legacy } = rebooted();
    for (const r of [rebooted({ host: OTHER_HOST }), legacy]) {
      const body = put(lock, r);
      await expect(acquireLock(lock, quick)).rejects.toThrow(/boot-mismatch/);
      expect(readFileSync(lock, 'utf8')).toBe(body);
    }
  });

  it('a shared or unknown filesystem is never recovered, even with a matching machine identity', () => {
    const r = rebooted({ host: OTHER_HOST });
    const me = { ...ours, host: OTHER_HOST };
    expect(judgeOwner(r, me)).toEqual({ verdict: 'unknown', reason: 'boot-mismatch' });
    expect(judgeOwner(r, me, undefined, { localFilesystem: true }).reason).toBe(ours.boot === null ? 'no-local-identity' : 'rebooted');
    for (const type of ['nfs4', 'cifs', 'virtiofs', '9p', 'fuse.sshfs', 'overlay', 'gfs2']) {
      const ops = { platform: 'linux', readText: () => `1 0 0:1 / / rw - ${type} src rw\n` } as unknown as ProcOps;
      expect(isLocalFilesystem(dir, ops), type).toBe(false);
    }
    const mounts = (t: string) => ({ platform: 'linux', readText: () => `1 0 0:1 / / rw - ext4 a rw\n2 1 0:2 / ${dir} rw - ${t} b rw\n` }) as unknown as ProcOps;
    expect(isLocalFilesystem(dir, mounts('nfs'))).toBe(false); // the deepest mount wins
    expect(isLocalFilesystem(dir, mounts('xfs'))).toBe(true);
  });
});

describe('C, D, E: live owner, reused pid, other PID namespace', () => {
  it('C: a live owner is neither recovered nor removable by the operator', async () => {
    const body = put(lock, record({ pid: process.ppid, start: null }));
    await expect(acquireLock(lock, quick)).rejects.toBeInstanceOf(LockTimeoutError);
    await expect(forceRecoverLock(lock, '2c71f564ca56b1c9')).rejects.toThrow(/ALIVE/);
    expect(readFileSync(lock, 'utf8')).toBe(body);
    expect(readdirSync(dir)).toEqual(['state.json.lock']);
  });

  it.runIf(ours.start !== null)('D: a pid reused by another process is recovered', async () => {
    put(lock, record({ pid: process.ppid, start: '1' }));
    (await acquireLock(lock, quick))();
    expect(existsSync(lock)).toBe(false);
  });

  it('E: another PID namespace of this boot stays until the operator confirms that very lock', async () => {
    await seed();
    const state = readFileSync(join(dir, 'state.json'), 'utf8');
    put(lock, record({ pidns: 'pid:[1]' }));
    await expect(acquireLock(lock, quick)).rejects.toThrow(/pidns-mismatch|no-local-identity/);
    await expect(forceRecoverLock(lock, 'ffffffffffffffff')).rejects.toThrow(/does not match/);
    expect(inspectLockState(lock).lock).toMatchObject({ verdict: 'unknown', token: '2c71f564ca56b1c9' });
    expect((await forceRecoverLock(lock, '2c71f564ca56b1c9')).removed).toEqual([lock]);
    expect(readFileSync(join(dir, 'state.json'), 'utf8')).toBe(state);
  });

  it('an unrecognised lock can be cleared only by naming its exact content', async () => {
    writeFileSync(lock, '1234:legacy');
    const token = inspectLockState(lock).lock?.token as string;
    writeFileSync(lock, '1234:changed');
    await expect(forceRecoverLock(lock, token)).rejects.toThrow(/does not match/);
    await forceRecoverLock(lock, inspectLockState(lock).lock?.token as string);
    expect(readdirSync(dir)).toEqual([]);
  });
});

describe('F, G: concurrent recovery and a leftover recovery mutex', () => {
  it.runIf(rebootProvable)('F: eight real processes meet one stale lock and mutex; every write lands exactly once', async () => {
    await seed();
    put(lock, rebooted());
    put(`${lock}.recovery`, rebooted({ nonce: 'cafecafecafecafe' }));
    const results = await Promise.all(Array.from({ length: 8 }, (_, i) => exit(writer(`p${i}-`, 3))));
    for (const r of results) expect(r).toEqual({ code: 0, err: '' });
    const missions = await listMissions(trustedDirectoryTarget(dir));
    expect(missions).toHaveLength(25);
    expect(new Set(missions.map((m) => m.id)).size).toBe(25);
    expect(readdirSync(dir)).toEqual(['state.json']);
  }, 60_000);

  it('G: a claim left by a second crash is never taken over; the operator clears the mutex', async () => {
    put(lock, record());
    const mutex = put(`${lock}.recovery`, record({ nonce: 'cafecafecafecafe' }));
    put(`${lock}.recovery.claim.cafecafecafecafe`, record({ nonce: 'aaaaaaaaaaaaaaaa' }));
    await expect(acquireLock(lock, quick)).rejects.toThrow(/recovery mutex/);
    expect(readFileSync(`${lock}.recovery`, 'utf8')).toBe(mutex);
    await forceRecoverLock(lock, '2c71f564ca56b1c9');
    (await acquireLock(lock, quick))();
  });

  it('a token for the mutex never removes a lock it does not name', async () => {
    const body = put(lock, record({ pidns: 'pid:[1]' }));
    put(`${lock}.recovery`, record({ nonce: 'bbbbbbbbbbbbbbbb' }));
    await expect(forceRecoverLock(lock, 'bbbbbbbbbbbbbbbb')).rejects.toThrow(/does not match the current lock/);
    expect(readFileSync(lock, 'utf8')).toBe(body);
    expect(readdirSync(dir).sort()).toEqual(['state.json.lock', 'state.json.lock.recovery']);
  });

  it('forced recovery yields to a live process that is removing the mutex', async () => {
    put(lock, record({ pidns: 'pid:[1]' }));
    put(`${lock}.recovery`, record({ nonce: 'bbbbbbbbbbbbbbbb' }));
    put(`${lock}.recovery.claim.bbbbbbbbbbbbbbbb`, record({ pid: process.ppid, start: null }));
    await expect(forceRecoverLock(lock, '2c71f564ca56b1c9')).rejects.toThrow(/right now/);
    expect(readdirSync(dir)).toHaveLength(3);
  });

  it('concurrent forced recoveries: one removes, the others change nothing', async () => {
    put(lock, record({ pidns: 'pid:[1]' }));
    const results = await Promise.allSettled(Array.from({ length: 6 }, () => forceRecoverLock(lock, '2c71f564ca56b1c9')));
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(readdirSync(dir)).toEqual([]);
  });
});
