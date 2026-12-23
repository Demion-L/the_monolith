/**
 * G-LOCK closeout — regressions for the findings of the independent lock review (M2 race, time namespaces,
 * LOCK-RELEASE-001) and for the mutex claim re-read, which no earlier test would have caught.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/** Runs once, between the reader's refusal of a hardlinked lock and the second look at it. */
let beforeSecondLook: (() => void) | null = null;
let failUnlink: string | null = null;
/** Runs once, just before the second look asks what the publisher's staging name is. */
let beforeStagingStat: (() => void) | null = null;
vi.mock('fs', async (original) => {
  const real = await original<typeof import('fs')>();
  return {
    ...real,
    openSync: ((path: string, flags: number | string, mode?: number) => {
      // The second look is the only read of the lock opened without O_NOCTTY.
      if (beforeSecondLook && path.endsWith('.lock') && typeof flags === 'number' && flags & real.constants.O_NONBLOCK && !(flags & real.constants.O_NOCTTY)) {
        const run = beforeSecondLook;
        beforeSecondLook = null;
        run();
      }
      return real.openSync(path, flags, mode);
    }) as typeof real.openSync,
    lstatSync: ((path: string, options?: never) => {
      if (beforeStagingStat && path.endsWith(`.${'a'.repeat(16)}`)) {
        const run = beforeStagingStat;
        beforeStagingStat = null;
        run();
      }
      return real.lstatSync(path, options);
    }) as typeof real.lstatSync,
    unlinkSync: ((path: string) => {
      if (path === failUnlink) throw Object.assign(new Error('EIO: injected'), { code: 'EIO' });
      return real.unlinkSync(path);
    }) as typeof real.unlinkSync,
  };
});

import { spawn, spawnSync } from 'node:child_process';
import { existsSync, linkSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, unlinkSync, writeFileSync, writeSync } from 'fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { acquireLock, captureIdentity, formatLockRecord, inspectLockState, type LockRecord } from './lock.js';
import { LockTimeoutError, LockUnsafeError } from './errors.js';
import { mutateState, readState, replaceStateUnderLock, trustedDirectoryTarget } from './state-keeper.js';
import type { WriteWarning } from '../root/index.js';

const DIST = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'dist', 'coordinatorium');

let dir: string;
let lock: string;
beforeEach(() => {
  dir = realpathSync(mkdtempSync(join(tmpdir(), 'lock-closeout-')));
  lock = join(dir, 'state.json.lock');
});
afterEach(() => {
  beforeSecondLook = null;
  beforeStagingStat = null;
  failUnlink = null;
  rmSync(dir, { recursive: true, force: true });
});

const ours = captureIdentity();
const quick = { timeoutMs: 300, retryDelayMs: 10 };
const record = (over: Partial<LockRecord> = {}): LockRecord => ({ pid: process.pid, nonce: 'a'.repeat(16), ...ours, ...over });

/** A publication stopped between `link()` and the removal of its staging name. */
function publishing(r: LockRecord = record()): string {
  const staging = `${lock}.creating.${r.pid}.${r.nonce}`;
  writeFileSync(staging, formatLockRecord(r), { mode: 0o600 });
  linkSync(staging, lock);
  return staging;
}

describe('M2: the publisher finishes while a challenger is looking at the second link', () => {
  it('staging name removed, lock still held: the challenger waits', async () => {
    const staging = publishing();
    beforeSecondLook = () => unlinkSync(staging);
    await expect(acquireLock(lock, quick)).rejects.toBeInstanceOf(LockTimeoutError);
    expect(existsSync(lock)).toBe(true);
  });

  it('staging name removed and lock released: the challenger acquires', async () => {
    const staging = publishing();
    beforeSecondLook = () => {
      unlinkSync(staging);
      unlinkSync(lock);
    };
    (await acquireLock(lock, quick))();
    expect(readdirSync(dir)).toEqual([]);
  });

  it('staging name removed in the middle of the second look: the challenger waits', async () => {
    const staging = publishing();
    beforeStagingStat = () => unlinkSync(staging);
    await expect(acquireLock(lock, quick)).rejects.toBeInstanceOf(LockTimeoutError);
    expect(beforeStagingStat).toBeNull();
  });

  it('a second name that stays and is not the publisher\'s is still unsafe', async () => {
    writeFileSync(lock, formatLockRecord(record()), { mode: 0o600 });
    linkSync(lock, join(dir, 'foreign'));
    await expect(acquireLock(lock, quick)).rejects.toBeInstanceOf(LockUnsafeError);
    expect(readdirSync(dir).sort()).toEqual(['foreign', 'state.json.lock']);
  });
});

describe('LOCK-RELEASE-001: the outcome of a release is observable', () => {
  it('released, then already-absent, then not-owner', async () => {
    const release = await acquireLock(lock, quick);
    expect(release()).toEqual({ status: 'released' });
    expect(release()).toEqual({ status: 'already-absent' });
    const other = await acquireLock(lock, quick);
    expect(release()).toMatchObject({ status: 'not-owner' });
    expect(other()).toEqual({ status: 'released' });
  });

  it('a failed unlink is reported, leaves the lock, and may be retried', async () => {
    const release = await acquireLock(lock, quick);
    failUnlink = lock;
    expect(release()).toMatchObject({ status: 'failed', detail: expect.stringContaining('EIO') });
    expect(existsSync(lock)).toBe(true);
    failUnlink = null;
    expect(release()).toEqual({ status: 'released' });
  });

  const write = async (during: () => void): Promise<{ warnings: WriteWarning[]; seen: WriteWarning[] }> => {
    const seen: WriteWarning[] = [];
    const { warnings } = await mutateState(trustedDirectoryTarget(dir, (w) => seen.push(w)), () => during(), quick);
    return { warnings, seen };
  };

  it('a write whose lock cannot be released succeeds and says so', async () => {
    const { warnings, seen } = await write(() => linkSync(lock, join(dir, 'foreign')));
    expect(warnings.map((w) => w.code)).toContain('LOCK_RELEASE_FAILED');
    expect(seen.map((w) => w.code)).toContain('LOCK_RELEASE_FAILED');
    expect((await readState(trustedDirectoryTarget(dir))).revision).toBe(1);
  });

  it('a lock removed while held is reported as already gone', async () => {
    const { warnings } = await write(() => unlinkSync(lock));
    expect(warnings.map((w) => w.code)).toContain('LOCK_ALREADY_GONE');
  });

  it('without onWarning a release failure becomes a process warning, so no caller loses it', async () => {
    const emitted = vi.spyOn(process, 'emitWarning').mockImplementation(() => {});
    try {
      await mutateState(trustedDirectoryTarget(dir), () => linkSync(lock, join(dir, 'foreign')), quick);
      expect(emitted).toHaveBeenCalledWith(expect.stringContaining('was not released'), { code: 'LOCK_RELEASE_FAILED' });
    } finally {
      emitted.mockRestore();
    }
  });

  it('replaceStateUnderLock verifies its write before releasing: a later writer does not look like corruption', async () => {
    const { state } = await mutateState(trustedDirectoryTarget(dir), () => {}, quick);
    const next = { ...state, revision: state.revision + 1 };
    // The release warning is delivered between the release and the return: a writer gets in there.
    const target = trustedDirectoryTarget(dir, () => writeFileSync(join(dir, 'state.json'), JSON.stringify({ ...next, revision: 99 })));
    const out = await replaceStateUnderLock(
      target,
      () => {
        linkSync(lock, join(dir, 'foreign'));
        return { state: next, backupName: null };
      },
      quick,
    );
    expect(out.state.revision).toBe(next.revision);
    expect(out.warnings.map((w) => w.code)).toContain('LOCK_RELEASE_FAILED');
  });

  it('a failing operation keeps its own error and still delivers the release warning', async () => {
    const seen: WriteWarning[] = [];
    const boom = new Error('boom');
    const attempt = mutateState(
      trustedDirectoryTarget(dir, (w) => seen.push(w)),
      () => {
        linkSync(lock, join(dir, 'foreign'));
        throw boom;
      },
      quick,
    );
    await expect(attempt).rejects.toBe(boom);
    expect(seen.map((w) => w.code)).toEqual(['LOCK_RELEASE_FAILED']);
  });
});

describe('recovery mutex: the holder is read again under the claim', () => {
  it('a mutex that a live process took after it was judged dead is not removed', async () => {
    const dead = record({ pid: spawnSync(process.execPath, ['-e', '']).pid as number });
    const live = record({ nonce: 'e'.repeat(16) });
    writeFileSync(lock, formatLockRecord(dead));
    writeFileSync(`${lock}.recovery`, formatLockRecord({ ...dead, nonce: 'c'.repeat(16) }));
    let records = 0;
    // Third record written by this call = the claim: the mutex changes hands just before the re-read.
    const writeMetadata = (fd: number, b: Buffer, o: number, l: number): number => {
      if (++records === 3) writeFileSync(`${lock}.recovery`, formatLockRecord(live));
      return writeSync(fd, b, o, l);
    };
    await expect(acquireLock(lock, quick, { writeMetadata })).rejects.toBeInstanceOf(LockTimeoutError);
    expect(readFileSync(`${lock}.recovery`, 'utf8')).toBe(formatLockRecord(live));
    expect(inspectLockState(lock).lock).not.toBeNull();
  });
});

const TIMENS = ['--user', '--map-root-user', '--time', '--boottime', '100000', '--fork'];
const timensUsable = process.platform === 'linux' && spawnSync('unshare', [...TIMENS, 'true'], { timeout: 5000 }).status === 0;
if (!timensUsable) console.warn('SKIP: real time-namespace test — `unshare --time` is unavailable here; the fault-injection test in lock-fix-001 still covers it.');

describe.skipIf(!timensUsable)('H1: a live owner seen from another time namespace (real processes)', () => {
  it('is waited for, never recovered', async () => {
    const holder = `
      const { acquireLock } = await import(${JSON.stringify(pathToFileURL(join(DIST, 'lock.js')).href)});
      await acquireLock(${JSON.stringify(lock)});
      process.stdout.write('held\\n');
      setInterval(() => {}, 1000);`;
    const challenger = `
      const { acquireLock } = await import(${JSON.stringify(pathToFileURL(join(DIST, 'lock.js')).href)});
      try { await acquireLock(${JSON.stringify(lock)}, { timeoutMs: 500, retryDelayMs: 10 }); process.stdout.write('ACQUIRED'); }
      catch (err) { process.stdout.write(err.code + ' ' + err.message); }`;
    const child = spawn(process.execPath, ['--input-type=module', '-e', holder], { stdio: ['ignore', 'pipe', 'inherit'] });
    try {
      await new Promise((resolve, reject) => {
        child.stdout.once('data', resolve);
        child.once('exit', () => reject(new Error('the holder exited before taking the lock')));
      });
      const before = readFileSync(lock, 'utf8');
      const run = spawnSync('unshare', [...TIMENS, process.execPath, '--input-type=module', '-e', challenger], { encoding: 'utf8', timeout: 20_000 });
      expect(run.stdout, run.stderr).toMatch(/^LOCK_TIMEOUT .*timens-mismatch/);
      expect(readFileSync(lock, 'utf8')).toBe(before);
    } finally {
      child.kill('SIGKILL');
    }
  }, 30_000);
});
