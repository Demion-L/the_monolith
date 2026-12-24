/**
 * Minimal cross-process file lock.
 *
 * Acquisition is a single `open(path, 'wx')` syscall — it either creates the
 * file or fails with EEXIST, atomically, on every platform Node supports.
 * That atomicity is what actually prevents two processes from both believing
 * they own the lock at once; the lock file's body (a JSON owner record) exists only
 * to support crash recovery.
 *
 * Three invariants govern every decision in this module:
 *
 *   1. Lock ownership is not time-based.
 *      The age of the lock file is never, by itself, a reason to take it.
 *   2. Uncertainty never grants ownership.
 *      If we cannot reliably establish that the recorded owner has exited,
 *      the lock is treated as held — we wait, we do not recover it.
 *   3. Timeout ends waiting, not ownership.
 *      `timeoutMs` bounds how long a *challenger* will wait to acquire the
 *      lock. It says nothing about how long the current owner may hold it.
 *
 * A fourth, narrower rule governs recovery specifically:
 *
 *   4. Recovering a dead owner's lock is itself serialized.
 *      "Read the lock, confirm its owner is dead, re-read it, and delete it
 *      if unchanged" is NOT one atomic operation — the re-read and the
 *      delete are two separate syscalls, and another process can complete
 *      an entire recovery (delete the stale lock, create its own) in the
 *      gap between them. A recovery mutex (`<lockPath>.recovery`, itself
 *      just another `open(..., 'wx')`-guarded file) makes "verify and then
 *      delete a specific stale lock" exclusive, so at most one process is
 *      ever in a position to delete a given dead owner's record.
 *
 * Known limitation: this is a local-filesystem lock built on POSIX rename/
 * open semantics. It does not claim to provide distributed coordination,
 * and its guarantees are not evaluated on network filesystems (NFS, SMB,
 * etc.) where `open(..., 'wx')` atomicity is not always dependable.
 *
 * A fifth invariant governs *creating* a lock (primary or recovery mutex)
 * specifically:
 *
 *   5. A lock is never published in a partially-written state.
 *      Metadata is written in full to a private staging file
 *      (`<lockPath>.creating.<pid>.<nonce>`, a name no other acquirer can
 *      ever guess or collide with; created `O_EXCL|O_NOFOLLOW` at mode `0600`
 *      through the shared safe-write primitive, SEC-001B.2) and only
 *      published — via `link()`,
 *      which is exactly as exclusive a create-if-absent primitive as
 *      `open(path, 'wx')` — once that write (and, if requested, an fsync)
 *      has fully succeeded. If anything fails first, the canonical path
 *      never existed because of this attempt; only this process's own
 *      uniquely-named staging file is ever touched by its own cleanup. See
 *      `createAndPublish` below and ADR-008 for the full argument.
 *
 *   6. A reboot is proof of death only for this machine on a local filesystem.
 *      Every process of an earlier boot is gone, but a different boot id alone
 *      may also mean another host sharing the directory. `dead` therefore also
 *      requires the same machine identity in the record and a local filesystem
 *      type under the lock (see `isLocalFilesystem`). Anything else stays
 *      `unknown`, and only an operator may clear it (`forceRecoverLock`).
 */
import { writeSync, closeSync, openSync, readSync, fstatSync, readdirSync, realpathSync, constants as fsConstants, lstatSync, unlinkSync, fchmodSync, fsyncSync, readFileSync, readlinkSync, } from 'fs';
import { basename, dirname } from 'path';
import { createHash, randomBytes } from 'crypto';
import { performance } from 'perf_hooks';
import { LockTimeoutError, LockUnsafeError, LockCreationError, ValidationError } from './errors.js';
import { SafeWriteError, createExclusive, disposeOwned, openParent, publishLink, readBoundedFileStable, boundaryPathOf, trustedDirectoryBoundary, } from '../root/index.js';
/** A well-formed record (see `LockRecord`) is under 200 bytes; 256 B is generous. */
export const MAX_LOCK_BYTES = 256;
const DEFAULT_OPTIONS = {
    timeoutMs: 5000,
    retryDelayMs: 25,
    fsyncMetadata: false,
};
/**
 * Merge caller options over the defaults. A missing or explicitly `undefined`
 * value takes the default (a plain spread would let `undefined` overwrite it);
 * a present value must be a finite, non-negative number. `NaN` would make the
 * deadline `NaN` — every comparison against it is false, so the wait would
 * never end — and `Infinity` would make it unbounded by construction.
 */
function resolveOptions(options) {
    const out = { ...DEFAULT_OPTIONS };
    for (const key of ['timeoutMs', 'retryDelayMs']) {
        const v = options[key];
        if (v === undefined)
            continue;
        if (typeof v !== 'number' || !Number.isFinite(v) || v < 0) {
            throw new ValidationError(`"${key}" must be a finite, non-negative number of milliseconds (got ${String(v)})`);
        }
        out[key] = v;
    }
    if (options.fsyncMetadata !== undefined)
        out.fsyncMetadata = options.fsyncMetadata;
    return out;
}
function sleep(ms) {
    return new Promise((r) => setTimeout(r, ms));
}
/** Monotonic milliseconds. The deadline never reads the wall clock, so a clock
 * step (NTP, manual change, VM resume) can neither extend nor cut the wait. */
const monotonicNow = () => performance.now();
const realProcOps = {
    platform: process.platform,
    get pid() {
        return process.pid;
    },
    readText: (path) => readFileSync(path, 'utf8'),
    readlink: (path) => readlinkSync(path),
    kill: (pid, signal) => {
        process.kill(pid, signal);
    },
};
const NO_IDENTITY = { boot: null, pidns: null, start: null };
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const PIDNS_RE = /^pid:\[[0-9]{1,20}\]$/;
const START_RE = /^[0-9]{1,20}$/;
const HOST_RE = /^[0-9a-f]{16}$/;
const MACHINE_ID_RE = /^[0-9a-f]{32}$/;
const MACHINE_ID_PATHS = ['/etc/machine-id', '/var/lib/dbus/machine-id'];
/** The raw machine id never leaves this function: only an application-specific hash is recorded (machine-id(5)). */
function machineIdentity(ops) {
    for (const path of MACHINE_ID_PATHS) {
        try {
            const id = ops.readText(path).trim();
            if (MACHINE_ID_RE.test(id))
                return createHash('sha256').update(`monolith-lock\n${id}`).digest('hex').slice(0, 16);
        }
        catch {
            // try the next location
        }
    }
    return undefined;
}
/** Filesystems that cannot be mounted by two running kernels at once. Network, shared-folder, FUSE, cluster and
 * overlay filesystems are deliberately absent: there a different boot id may belong to a live process elsewhere. */
const LOCAL_FILESYSTEMS = new Set(['ext2', 'ext3', 'ext4', 'xfs', 'btrfs', 'f2fs', 'zfs', 'bcachefs', 'tmpfs']);
/** Whether `dir` lives on a filesystem of the allowlist above, per `/proc/self/mountinfo`. Unknown means `false`. */
export function isLocalFilesystem(dir, ops = realProcOps) {
    if (ops.platform !== 'linux')
        return false;
    try {
        const target = realpathSync(dir);
        let best = -1;
        let type;
        for (const line of ops.readText('/proc/self/mountinfo').split('\n')) {
            const sep = line.indexOf(' - ');
            if (sep < 0)
                continue;
            const mount = line.slice(0, sep).split(' ')[4]?.replace(/\\([0-7]{3})/g, (_, o) => String.fromCharCode(parseInt(o, 8)));
            if (mount === undefined)
                continue;
            if (mount !== '/' && target !== mount && !target.startsWith(`${mount}/`))
                continue;
            // `>=`: a later mount on the same point hides the earlier one.
            if (mount.length >= best) {
                best = mount.length;
                type = line.slice(sep + 3).split(' ')[0];
            }
        }
        return type !== undefined && LOCAL_FILESYSTEMS.has(type);
    }
    catch {
        return false;
    }
}
/** State letter and start ticks from `/proc/<pid>/stat`. The command name is
 * parenthesised and may itself contain spaces and parentheses, so parsing
 * starts after the LAST `)`. */
function parseProcStat(text) {
    const close = text.lastIndexOf(')');
    if (close < 0)
        return null;
    const fields = text.slice(close + 2).trim().split(' ');
    const state = fields[0];
    const start = fields[19]; // field 22 overall; fields[0] is field 3
    if (!state || state.length !== 1 || start === undefined || !START_RE.test(start))
        return null;
    return { state, start };
}
/** This process's identity, or all-`null` when it cannot be established
 * (non-Linux, or `/proc` that does not belong to our PID namespace). */
export function captureIdentity(ops = realProcOps) {
    if (ops.platform !== 'linux')
        return NO_IDENTITY;
    try {
        // A /proc mounted from another PID namespace would describe other processes.
        if (ops.readlink('/proc/self') !== String(ops.pid))
            return NO_IDENTITY;
        const boot = ops.readText('/proc/sys/kernel/random/boot_id').trim();
        const pidns = ops.readlink('/proc/self/ns/pid');
        const stat = parseProcStat(ops.readText('/proc/self/stat'));
        const host = machineIdentity(ops);
        return {
            boot: UUID_RE.test(boot) ? boot : null,
            pidns: PIDNS_RE.test(pidns) ? pidns : null,
            start: stat ? stat.start : null,
            ...(host !== undefined ? { host } : {}),
        };
    }
    catch {
        return NO_IDENTITY;
    }
}
let cachedIdentity = null;
function ownIdentity(ops) {
    if (ops !== undefined && Object.keys(ops).length > 0)
        return captureIdentity({ ...realProcOps, ...ops });
    if (cachedIdentity === null || cachedIdentity.pid !== process.pid) {
        cachedIdentity = { pid: process.pid, identity: captureIdentity() };
    }
    return cachedIdentity.identity;
}
const errno = (err) => err?.code;
/**
 * Decide whether the owner named by `record` is alive, from verifiable
 * identity rather than from `kill(pid, 0)` alone (H1, LOCK-FIX-001).
 *
 * A PID is only meaningful inside the PID namespace and boot that issued it, so
 * `ESRCH` is NOT proof of death by itself: a process in another namespace
 * sharing the filesystem would see a live owner's PID as "no such process".
 * `dead` therefore requires the record's boot and PID namespace to equal ours,
 * and either a different start time for that PID (it was reused) or two
 * independent probes agreeing it does not exist (`/proc/<pid>` absent AND
 * `ESRCH`). Everything else is `unknown`, which — like `alive` — forbids
 * recovery. Rules are checked top to bottom; the first match decides. The age
 * of the lock plays no part.
 */
export function judgeOwner(record, ours, ops = realProcOps, env = { localFilesystem: false }) {
    if (ours.boot === null || ours.pidns === null)
        return { verdict: 'unknown', reason: 'no-local-identity' };
    if (record.boot === null || record.pidns === null)
        return { verdict: 'unknown', reason: 'weak-record' };
    if (record.boot !== ours.boot) {
        // Invariant 6: the same machine booted again, so the recording process cannot exist any more.
        const sameMachine = typeof record.host === 'string' && record.host === ours.host;
        return sameMachine && env.localFilesystem ? { verdict: 'dead', reason: 'rebooted' } : { verdict: 'unknown', reason: 'boot-mismatch' };
    }
    if (record.pidns !== ours.pidns)
        return { verdict: 'unknown', reason: 'pidns-mismatch' };
    if (record.pid === ops.pid)
        return { verdict: 'alive', reason: 'same-process' };
    let killCode;
    try {
        ops.kill(record.pid, 0);
        killCode = undefined;
    }
    catch (err) {
        killCode = errno(err) ?? 'EUNKNOWN';
    }
    if (killCode === 'EPERM')
        return { verdict: 'alive', reason: 'eperm' };
    if (killCode !== undefined && killCode !== 'ESRCH')
        return { verdict: 'unknown', reason: 'probe-error' };
    let statText = null;
    try {
        statText = ops.readText(`/proc/${record.pid}/stat`);
    }
    catch (err) {
        if (errno(err) !== 'ENOENT')
            return { verdict: 'unknown', reason: 'probe-error' };
    }
    if (statText === null) {
        // Absent from /proc: dead only if kill() agrees (ESRCH). If kill() says the
        // process exists, the oracles disagree (e.g. hidepid) — not a death signal.
        return killCode === 'ESRCH'
            ? { verdict: 'dead', reason: 'absent-by-two-oracles' }
            : { verdict: 'unknown', reason: 'oracle-disagreement' };
    }
    if (killCode === 'ESRCH')
        return { verdict: 'unknown', reason: 'oracle-disagreement' };
    const stat = parseProcStat(statText);
    if (stat === null)
        return { verdict: 'unknown', reason: 'probe-error' };
    if (stat.state === 'Z')
        return { verdict: 'unknown', reason: 'zombie' };
    if (stat.state === 'X')
        return { verdict: 'dead', reason: 'exited' };
    if (record.start === null)
        return { verdict: 'alive', reason: 'cannot-rule-out-reuse' };
    if (record.start === stat.start)
        return { verdict: 'alive', reason: 'start-match' };
    // `/proc` shows start ticks shifted by the reader's time namespace: a difference proves reuse only within one.
    return sharesTimeNamespace(record.pid, ops) ? { verdict: 'dead', reason: 'pid-reused' } : { verdict: 'unknown', reason: 'timens-mismatch' };
}
/** Whether `pid` reads the same boot-time clock as this process. Anything unprovable is `false`. */
function sharesTimeNamespace(pid, ops) {
    let ours;
    try {
        ours = ops.readlink('/proc/self/ns/time');
    }
    catch (err) {
        return errno(err) === 'ENOENT'; // a kernel without time namespaces: there is only one clock
    }
    try {
        return ops.readlink(`/proc/${pid}/ns/time`) === ours;
    }
    catch {
        return false;
    }
}
const RECORD_KEYS = ['v', 'pid', 'nonce', 'boot', 'pidns', 'start'];
function makeOwnRecord(hooks = {}) {
    return { pid: process.pid, nonce: randomBytes(8).toString('hex'), ...ownIdentity(hooks.procOps) };
}
/** The exact bytes written as a lock file's body. `v:3` adds `host`; a record without it keeps the `v:2` form, which
 * is still read (a lock left by an earlier build), and an earlier build treats `v:3` as unrecognised and waits. */
export function formatLockRecord(r) {
    const base = { pid: r.pid, nonce: r.nonce, boot: r.boot, pidns: r.pidns, start: r.start };
    return JSON.stringify(r.host === undefined ? { v: 2, ...base } : { v: 3, ...base, host: r.host });
}
/** Content identity, not liveness. Used to detect whether a lock file has
 * changed (recovered by someone else, or released) between two reads. */
function sameRecord(a, b) {
    if (a === null || b === null)
        return a === b;
    return a.pid === b.pid && a.nonce === b.nonce && a.boot === b.boot && a.pidns === b.pidns && a.start === b.start && a.host === b.host;
}
/**
 * Parse a lock file's raw content. Returns null for anything that is not
 * unambiguously a well-formed record — including an empty file, a partially
 * written one, garbage, or the unsupported `pid:nonce` format. A null result is
 * NOT treated as "no owner"; callers must treat it as uncertain (invariant 2).
 */
function parseLockRecord(raw) {
    let o;
    try {
        o = JSON.parse(raw);
    }
    catch {
        return null;
    }
    if (typeof o !== 'object' || o === null || Array.isArray(o))
        return null;
    const r = o;
    const expected = r.v === 3 ? [...RECORD_KEYS, 'host'] : RECORD_KEYS;
    const keys = Object.keys(o);
    if (keys.length !== expected.length || !expected.every((k) => keys.includes(k)))
        return null;
    const optional = (v, re) => v === null ? null : typeof v === 'string' && re.test(v) ? v : undefined;
    const boot = optional(r.boot, UUID_RE);
    const pidns = optional(r.pidns, PIDNS_RE);
    const start = optional(r.start, START_RE);
    const host = r.v === 3 && typeof r.host === 'string' && HOST_RE.test(r.host) ? r.host : undefined;
    if ((r.v !== 2 && r.v !== 3) || (r.v === 3 && host === undefined) || !Number.isInteger(r.pid) || r.pid <= 0 || r.pid > 2 ** 31 - 1)
        return null;
    if (typeof r.nonce !== 'string' || !/^[0-9a-f]{16}$/.test(r.nonce))
        return null;
    if (boot === undefined || pidns === undefined || start === undefined)
        return null;
    const parsed = { pid: r.pid, nonce: r.nonce, boot, pidns, start };
    if (host !== undefined)
        parsed.host = host;
    // Canonical form only: `JSON.parse` silently accepts duplicate keys (last one
    // wins), whitespace, reordered keys and a trailing newline. A record is
    // exactly what `formatLockRecord` writes, byte for byte, or it is not a record.
    if (formatLockRecord(parsed) !== raw)
        return null;
    return parsed;
}
function inspectLock(boundary, path) {
    // Unified safe read (SEC-001B.1-R): the lock is read under the boundary its
    // staging files are written under; a symlink or hardlinked lock is `structural`.
    const r = readBoundedFileStable(path, 'lock file', { boundary, maxBytes: MAX_LOCK_BYTES, allowEmpty: true }, true);
    if (r.ok) {
        const record = 'content' in r ? parseLockRecord(r.content) : null;
        if (record)
            return { kind: 'valid', record };
        return { kind: 'unsafe', class: 'content', fileCode: 'FILE_UNREADABLE', detail: 'lock content is empty, malformed or of an unrecognised format; automatic recovery is not performed' };
    }
    // Missing, or still being released/re-acquired after the retries: not
    // observed. The exclusive create attempt that follows is the arbiter.
    if (r.code === 'FILE_MISSING' || r.code === 'FILE_CHANGED')
        return { kind: 'absent' };
    if (r.code === 'FILE_HARDLINKED') {
        const second = classifySecondLink(path);
        if (second.kind === 'published')
            return { kind: 'valid', record: second.record, residue: second.residue };
        // A publisher removed its staging name, or released, while we were looking: nothing was observed (M2).
        if (second.kind === 'moved')
            return { kind: 'absent' };
    }
    return { kind: 'unsafe', class: 'structural', fileCode: r.code, detail: r.detail };
}
/**
 * A lock with exactly two names, the other being the staging name its own record implies, is this module's own
 * publication caught between `link()` and `unlink()`. Its owner is judged like any other; every other hardlinked
 * file stays `unsafe`. The publisher may finish while this runs, so `foreign` is answered only for a file that,
 * after the checks, is still at the path and still has a second name. The descriptor stays open meanwhile: its
 * inode cannot be reused by a newer lock.
 */
function classifySecondLink(path) {
    let fd;
    try {
        fd = openSync(path, fsConstants.O_RDONLY | fsConstants.O_NOFOLLOW | fsConstants.O_NONBLOCK);
        const st = fstatSync(fd, { bigint: true });
        if (!st.isFile())
            return { kind: 'foreign' };
        if (st.nlink < 2n)
            return { kind: 'moved' };
        const identity = `${st.dev}:${st.ino}`;
        if (st.nlink === 2n && st.size <= BigInt(MAX_LOCK_BYTES)) {
            const buffer = Buffer.alloc(Number(st.size));
            const complete = readSync(fd, buffer, 0, buffer.length, 0) === buffer.length;
            const record = complete ? parseLockRecord(buffer.toString('utf8')) : null;
            if (record !== null) {
                const residue = stagingPath(path, record);
                if (fileIdentity(residue) === identity)
                    return { kind: 'published', record, residue };
            }
        }
        return fstatSync(fd, { bigint: true }).nlink < 2n || fileIdentity(path) !== identity ? { kind: 'moved' } : { kind: 'foreign' };
    }
    catch (err) {
        return errno(err) === 'ENOENT' ? { kind: 'moved' } : { kind: 'foreign' };
    }
    finally {
        if (fd !== undefined)
            closeSync(fd);
    }
}
/** Valid record or null. `unsafe` is deliberately collapsed to null here for
 * the caller that must merely refuse to act on it (invariant 2). A lock that
 * still has its publisher's second name is null too: publication confirmation
 * stays fail-closed. */
function readLockRecord(boundary, path) {
    const i = inspectLock(boundary, path);
    return i.kind === 'valid' && i.residue === undefined ? i.record : null;
}
/** Write `buffer` to `fd` in full, looping on short writes (a single
 * `writeSync` call is never guaranteed to write the whole buffer). A
 * non-positive byte count from the writer is a hard error, not something
 * to retry forever. `writer` defaults to the real `writeSync` and is
 * overridable only for deterministic fault injection in tests. */
function writeAll(fd, buffer, writer = writeSync) {
    let offset = 0;
    while (offset < buffer.length) {
        const bytesWritten = writer(fd, buffer, offset, buffer.length - offset);
        if (!(bytesWritten > 0)) {
            throw new Error(`write returned ${bytesWritten} bytes with ${buffer.length - offset} of ${buffer.length} ` +
                'bytes still unwritten');
        }
        offset += bytesWritten;
    }
}
function stagingPath(lockPath, record) {
    return `${lockPath}.creating.${record.pid}.${record.nonce}`;
}
/**
 * Create `record`'s metadata as `lockPath`, safely.
 *
 * The metadata is written to a private staging file
 * (`<lockPath>.creating.<pid>.<nonce>`) first, in full, and only
 * *published* as `lockPath` — via `link()` — once that write (and, if
 * `fsyncMetadata` is set, an fsync) has completely succeeded. `link()` fails
 * with `EEXIST` if `lockPath` already exists, exactly like the
 * `open(path, 'wx')` it replaces as the publish step, so it is exactly as
 * exclusive a primitive — the canonical path still never has two
 * simultaneous "creators" — but unlike writing straight into `lockPath`, a
 * failure partway through can never leave the canonical path itself in an
 * empty/partial state, because the canonical path was never touched by this
 * attempt in the first place.
 *
 * `rename()` is deliberately not used for publication: an ordinary rename
 * silently replaces an existing destination, which is exactly the
 * exclusivity `open(path, 'wx')` is relied on for everywhere else in this
 * module. Only `link()`'s EEXIST-on-existing-destination behavior
 * preserves that.
 *
 * On any failure, only this process's own staging file is ever removed — and
 * only while its recorded identity (`dev/ino`) still matches. `lockPath`
 * itself is never touched by a failed creator, so a failed/paused creator can
 * never delete a valid lock a different, concurrently-succeeding acquirer
 * published in the meantime.
 *
 * If the publish step ends in a state that cannot be classified (`UNKNOWN`:
 * the link may or may not have happened), the lock is confirmed ONLY by its
 * ownership record — `lockPath` holding exactly this attempt's owner record.
 * Otherwise the attempt fails with `publication: 'UNKNOWN'`; nothing is
 * retried and the staging file is left in place.
 */
async function createAndPublish(parent, lockPath, record, fsyncMetadata, testHooks) {
    const stagingName = basename(stagingPath(lockPath, record));
    const lockName = basename(lockPath);
    const metadata = Buffer.from(formatLockRecord(record), 'utf8');
    const base = { lockPath, pid: record.pid, nonce: record.nonce };
    let owned;
    try {
        owned = createExclusive(parent, stagingName, 0o600, { ops: testHooks.fsOps });
    }
    catch (err) {
        // The staging name is unique per (pid, nonce); reaching here means we
        // could not even create our own private file. Normally nothing was
        // created; `cleanedUp` is false only if a file exists whose identity we
        // could not confirm.
        const created = err instanceof SafeWriteError && err.tmp !== undefined;
        throw new LockCreationError({
            ...base,
            phase: 'staging-open',
            cleanedUp: !created,
            cause: err instanceof SafeWriteError ? (err.cause ?? err) : err,
        });
    }
    const { fd, token } = owned;
    const fail = async (phase, cause) => {
        await testHooks.beforeStagingCleanupOnFailure?.();
        const res = disposeOwned(parent, token, { ops: testHooks.fsOps });
        throw new LockCreationError({ ...base, phase, cleanedUp: res === 'removed' || res === 'absent', cause });
    };
    try {
        fchmodSync(fd, 0o600); // independent of the umask
        writeAll(fd, metadata, testHooks.writeMetadata);
    }
    catch (err) {
        closeSync(fd);
        return fail('metadata-write', err);
    }
    if (fsyncMetadata) {
        try {
            fsyncSync(fd);
        }
        catch (err) {
            closeSync(fd);
            return fail('metadata-fsync', err);
        }
    }
    closeSync(fd);
    let result;
    try {
        result = publishLink(parent, token, lockName, { ops: testHooks.fsOps });
    }
    catch (err) {
        if (!(err instanceof SafeWriteError))
            throw err;
        if (err.publication === 'UNKNOWN') {
            const seen = readLockRecord(boundaryPathOf(parent), lockPath);
            if (seen !== null && sameRecord(seen, record)) {
                // The record at the lock path is exactly ours: the link did happen.
                disposeOwned(parent, token, { ops: testHooks.fsOps });
                return 'published';
            }
            throw new LockCreationError({
                ...base,
                phase: 'publish-link',
                cleanedUp: false,
                publication: 'UNKNOWN',
                cause: err.cause ?? err,
            });
        }
        // NOT_PUBLISHED: the staging file was removed if the publish step failed
        // (`err.tmp.removed`); an error raised before it (e.g. the parent changed)
        // leaves it in place and is reported as `cleanedUp: false`.
        throw new LockCreationError({
            ...base,
            phase: 'publish-link',
            cleanedUp: err.tmp?.removed ?? false,
            cause: err.cause ?? err,
        });
    }
    // Lost race: only our own staging file is ever removed. Published:
    // lockPath and staging are now two links to the same metadata; drop our
    // temporary name, the canonical one remains. A failed removal is harmless.
    disposeOwned(parent, token, { ops: testHooks.fsOps });
    return result.outcome;
}
/** The warning a caller should surface for `outcome`, or `null` when the lock was released as expected. */
export function lockReleaseWarning(outcome, path, hint) {
    if (outcome.status === 'released')
        return null;
    if (outcome.status === 'already-absent') {
        return { code: 'LOCK_ALREADY_GONE', path, message: `the lock "${path}" was already gone at release: something removed it while it was held, so another writer may have run at the same time` };
    }
    return { code: 'LOCK_RELEASE_FAILED', path, message: `the lock "${path}" was not released (${outcome.status}: ${outcome.detail}); later commands wait for it. ${hint}` };
}
/** How many times a release looks again when the path changes under the read. */
const RELEASE_OBSERVATIONS = 3;
/** Delete `path` only if its current content is still, byte-for-byte, the
 * record we believe we own. Never clears a lock that has changed or is
 * already gone, and never throws. A lock that still carries its own staging
 * name is ours all the same: both names are removed (LOCK-RELEASE-001). This
 * is used both for releasing a held primary lock and for releasing the
 * internal recovery mutex. */
function releaseIfOwned(boundary, path, record) {
    try {
        for (let i = 0; i < RELEASE_OBSERVATIONS; i++) {
            const identity = fileIdentity(path);
            if (identity === null)
                return { status: 'already-absent' };
            const seen = inspectLock(boundary, path);
            if (seen.kind === 'absent')
                continue;
            if (seen.kind === 'unsafe')
                return { status: 'refused', detail: seen.detail };
            if (!sameRecord(seen.record, record))
                return { status: 'not-owner', detail: `the lock now names pid ${seen.record.pid}` };
            try {
                unlinkSync(path);
            }
            catch (err) {
                return errno(err) === 'ENOENT' ? { status: 'already-absent' } : { status: 'failed', detail: describeFailure(err) };
            }
            if (seen.residue !== undefined)
                removeStagingResidue(path, record, identity);
            return { status: 'released' };
        }
        return { status: 'refused', detail: 'the lock kept changing while it was being read' };
    }
    catch (err) {
        return { status: 'failed', detail: describeFailure(err) };
    }
}
function recoveryMutexPath(lockPath) {
    return `${lockPath}.recovery`;
}
/** `dev:ino` of what is at `path`, `null` if nothing is, `undefined` if that
 * cannot be told (an error other than ENOENT). */
function fileIdentity(path) {
    try {
        const st = lstatSync(path, { bigint: true });
        return `${st.dev}:${st.ino}`;
    }
    catch (err) {
        return errno(err) === 'ENOENT' ? null : undefined;
    }
}
function judge(lockPath, record, hooks = {}) {
    const ops = { ...realProcOps, ...hooks.procOps };
    return judgeOwner(record, ownIdentity(hooks.procOps), ops, { localFilesystem: isLocalFilesystem(dirname(lockPath), ops) });
}
/** Remove a dead publisher's leftover second name, and only if it is still the very file that was the lock. */
function removeStagingResidue(lockPath, record, identity) {
    const staging = stagingPath(lockPath, record);
    if (typeof identity !== 'string' || fileIdentity(staging) !== identity)
        return;
    try {
        unlinkSync(staging);
    }
    catch {
        // a harmless leftover: it no longer links to anything that is read
    }
}
/**
 * Remove a recovery mutex whose holder is provably dead. "Read, then delete" is not atomic, so the right to delete
 * THAT mutex is first made exclusive: a claim file named after the dead holder's nonce, created like any lock. A new
 * mutex has a new nonce, and the old one can only be removed by the claim's holder, so after re-reading under the
 * claim nothing else can be deleted by mistake. A claim left by a second crash is never taken over (operator only),
 * which ends the regress.
 */
async function reclaimDeadMutex(parent, mutexPath, fsyncMetadata, hooks) {
    const boundary = boundaryPathOf(parent);
    const seen = inspectLock(boundary, mutexPath);
    if (seen.kind !== 'valid' || judge(mutexPath, seen.record, hooks).verdict !== 'dead')
        return false;
    const claimPath = `${mutexPath}.claim.${seen.record.nonce}`;
    const claim = makeOwnRecord(hooks);
    if ((await createAndPublish(parent, claimPath, claim, fsyncMetadata, hooks)) === 'lost-race')
        return false;
    try {
        const current = inspectLock(boundary, mutexPath);
        if (current.kind !== 'valid' || !sameRecord(current.record, seen.record))
            return false;
        const before = fileIdentity(mutexPath);
        unlinkSync(mutexPath);
        removeStagingResidue(mutexPath, current.record, before);
        return true;
    }
    catch {
        return false;
    }
    finally {
        releaseIfOwned(boundary, claimPath, claim);
    }
}
/**
 * Attempt to recover a lock whose recorded owner was just confirmed dead.
 *
 * The read-confirm-delete sequence for a *specific* stale record is made
 * exclusive by a recovery mutex (`<lockPath>.recovery`, itself just another
 * `wx`-guarded file): a challenger must hold it for the entire re-verify
 * step through the actual `unlink`. Because `open(path, 'wx')` is atomic,
 * at most one challenger ever holds the recovery mutex for a given lock at
 * a time — so at most one challenger is ever in a position to delete a
 * given dead owner's record. A second challenger either fails to get the
 * mutex (returns 'mutex-busy' — it does not block, it just backs off and
 * lets the caller's normal wait/retry loop handle it) or, if it gets the
 * mutex only after the first challenger has already finished, finds the
 * lock file no longer matches what it originally observed and aborts
 * without touching anything ('aborted'). Neither case ever deletes a lock
 * that belongs to a new owner — see ADR-008 for the full argument.
 *
 * The recovery mutex is never taken because of its age. When its holder is
 * PROVABLY dead it is removed by `reclaimDeadMutex`, which first takes an
 * exclusive claim named after that dead holder's nonce; a holder that cannot be
 * proven dead keeps it, and only an operator may clear it.
 */
async function recoverDeadOwner(parent, lockPath, observed, fsyncMetadata, hooks) {
    await hooks.beforeRecoveryAttempt?.();
    const mutexPath = recoveryMutexPath(lockPath);
    const mutexRecord = makeOwnRecord(hooks);
    // The recovery mutex is created through the same safe staging/publish
    // primitive as the primary lock — its semantics (never recovered by
    // liveness or age, see module doc) are unchanged; only how it is
    // physically created is shared code now.
    if ((await createAndPublish(parent, mutexPath, mutexRecord, fsyncMetadata, hooks)) === 'lost-race') {
        return (await reclaimDeadMutex(parent, mutexPath, fsyncMetadata, hooks)) ? { outcome: 'mutex-reclaimed' } : { outcome: 'mutex-busy' };
    }
    try {
        // Re-verify from scratch now that we exclusively hold the recovery
        // mutex — time has passed since the caller's own read, and this is
        // the check that actually matters: nothing but the mutex holder can
        // delete this specific stale record from here on.
        const seen = inspectLock(boundaryPathOf(parent), lockPath);
        const current = seen.kind === 'valid' ? seen.record : null;
        if (current === null || !sameRecord(current, observed)) {
            return { outcome: 'aborted', reason: 'lock changed or vanished while acquiring the recovery mutex' };
        }
        const judged = judge(lockPath, current, hooks);
        if (judged.verdict !== 'dead') {
            return { outcome: 'aborted', reason: `owner no longer provably dead (${judged.verdict}: ${judged.reason})` };
        }
        const before = fileIdentity(lockPath);
        await hooks.beforeStaleUnlink?.();
        try {
            (hooks.unlinkLock ?? unlinkSync)(lockPath);
        }
        catch (err) {
            // Already gone is fine. Any other failure is NOT recovery: report it so
            // the caller backs off within its deadline instead of pretending progress.
            if (errno(err) !== 'ENOENT')
                return { outcome: 'unlink-failed', cause: err };
        }
        // A successful syscall is not proof that the lock is gone (some filesystems
        // and fault layers report success without effect). Recovery is declared only
        // from observation: the path is absent, or it now holds a different file.
        const after = fileIdentity(lockPath);
        if (after === undefined) {
            return { outcome: 'unlink-failed', cause: new Error('could not observe the lock path after unlink') };
        }
        if (after !== null && after === before) {
            return { outcome: 'unlink-failed', cause: new Error('unlink reported success but the same lock file is still present') };
        }
        removeStagingResidue(lockPath, current, before);
        return { outcome: 'recovered' };
    }
    finally {
        releaseIfOwned(boundaryPathOf(parent), mutexPath, mutexRecord);
    }
}
/** Upper bound of the delay between attempts, as a multiple of `retryDelayMs`. */
const BACKOFF_CAP_FACTOR = 8;
/** Consecutive iterations that may skip the wait after a verified recovery or a
 * changed observation. Beyond this a pause is mandatory, so a filesystem that
 * keeps "recovering" the same lock cannot turn the loop into a busy spin. */
const MAX_PROGRESS_WITHOUT_SLEEP = 3;
function describeFailure(err) {
    const code = errno(err);
    const msg = err instanceof Error ? err.message : String(err);
    return code !== undefined && !msg.includes(code) ? `${code}: ${msg}` : msg;
}
/**
 * Acquire `lockPath` exclusively. Waits up to `timeoutMs` for the current
 * owner (if any) to release it, attempting liveness-gated, mutex-serialized
 * recovery only when the owner is provably dead (`judgeOwner`). Returns a
 * release function, which never throws and reports what it did. `testHooks` exists solely to let tests force specific
 * interleavings deterministically — production callers must never pass it.
 *
 * One monotonic deadline governs the whole call and is checked at the top of
 * EVERY iteration, and the only `continue` sits at the tail after all
 * bookkeeping, so no branch (recovery progress, aborted recovery, a failing
 * `unlink`) can skip the check or the wait. Waits are a bounded exponential backoff with jitter in `[d/2, d]`,
 * never longer than the time remaining. After a recovery the lock path is
 * observed again rather than assumed free; at most
 * `MAX_PROGRESS_WITHOUT_SLEEP` iterations in a row may run without waiting.
 *
 * The deadline bounds the waiting loop and the number of retries. It does not
 * bound a single synchronous filesystem call that hangs inside the kernel
 * (e.g. a stuck mount): no timer can run while it blocks.
 */
export async function acquireLock(lockPath, options = {}, testHooks = {}, parent = openParent(trustedDirectoryBoundary(dirname(lockPath)), dirname(lockPath))) {
    // `parent` is the already-verified directory that holds the lock. State
    // keeper passes the one it opened under the caller's write scope. When it
    // is omitted (internal/test callers) the lock's directory itself is the
    // trust boundary (trusted-directory semantics, ADR-012).
    const opts = resolveOptions(options);
    const now = testHooks.now ?? monotonicNow;
    const random = testHooks.random ?? Math.random;
    const wait = testHooks.sleep ?? sleep;
    const started = now();
    const deadline = started + opts.timeoutMs;
    const own = makeOwnRecord(testHooks);
    const baseDelay = Math.max(1, opts.retryDelayMs);
    const maxDelay = baseDelay * BACKOFF_CAP_FACTOR;
    let attempts = 0;
    let delay = baseDelay;
    let freeRuns = 0;
    let lastKey = '';
    let observation = 'lock is held';
    let lastFailure;
    let lastFailureText = '';
    for (;;) {
        if (attempts > 0 && now() >= deadline) {
            const failure = lastFailureText ? `; last failure: ${lastFailureText}` : '';
            throw new LockTimeoutError(`Timed out after ${opts.timeoutMs}ms (${attempts} attempts) waiting for lock at "${lockPath}" (${observation}${failure})`, { lastFailure });
        }
        attempts++;
        if ((await createAndPublish(parent, lockPath, own, opts.fsyncMetadata, testHooks)) === 'published') {
            return () => releaseIfOwned(boundaryPathOf(parent), lockPath, own);
        }
        // 'lost-race': the canonical lock already exists — observe it below.
        const inspection = inspectLock(boundaryPathOf(parent), lockPath);
        if (inspection.kind === 'unsafe' && inspection.class === 'structural') {
            // A FIFO / oversize / unreadable lock can never become a valid one:
            // refuse with a diagnostic instead of waiting out the timeout. The
            // file is left exactly as found and the lock is not acquired.
            throw new LockUnsafeError(lockPath, inspection.fileCode, inspection.detail);
        }
        // True only when this iteration verifiably changed the situation (a dead
        // owner's lock was removed and observed gone); only then may the next
        // iteration start without waiting.
        let progressed = false;
        // What we are waiting on, so the backoff restarts when it changes.
        let key = inspection.kind;
        if (inspection.kind === 'unsafe') {
            observation = `${inspection.detail}; the file was left untouched`;
        }
        else if (inspection.kind === 'valid') {
            key = `${inspection.record.pid}:${inspection.record.nonce}`;
            const judged = judge(lockPath, inspection.record, testHooks);
            observation = `owner pid ${inspection.record.pid} is ${judged.verdict} (${judged.reason})`;
            if (judged.verdict === 'dead') {
                const result = await recoverDeadOwner(parent, lockPath, inspection.record, opts.fsyncMetadata, testHooks);
                if (result.outcome === 'recovered' || result.outcome === 'mutex-reclaimed') {
                    progressed = true;
                    lastFailure = undefined;
                    lastFailureText = '';
                }
                else if (result.outcome === 'unlink-failed') {
                    lastFailure = result.cause;
                    lastFailureText = `could not remove the stale lock of dead owner pid ${inspection.record.pid} (${describeFailure(result.cause)})`;
                }
                else if (result.outcome === 'aborted') {
                    observation += `; recovery aborted: ${result.reason}`;
                }
                else {
                    observation += '; another process holds the recovery mutex';
                }
            }
            // 'alive' or 'unknown': invariant 2 — do not recover.
        }
        // inspection absent: the file vanished — try creating it again after the
        // same waiting/backoff discipline as a confirmed-busy lock.
        if (key !== lastKey) {
            delay = baseDelay;
            lastKey = key;
        }
        if (progressed && freeRuns < MAX_PROGRESS_WITHOUT_SLEEP) {
            freeRuns++;
            continue; // the deadline check at the top still runs
        }
        freeRuns = 0;
        const remaining = Math.max(0, deadline - now());
        const jittered = delay / 2 + random() * (delay / 2);
        await wait(Math.min(jittered, remaining));
        delay = Math.min(delay * 2, maxDelay);
    }
}
function reportFile(path, hooks) {
    if (fileIdentity(path) === null)
        return null;
    const boundary = dirname(path);
    const seen = inspectLock(boundary, path);
    if (seen.kind === 'absent')
        return null;
    if (seen.kind === 'valid') {
        const judged = judge(path, seen.record, hooks);
        return { path, kind: 'held', pid: seen.record.pid, ...judged, token: seen.record.nonce };
    }
    const bytes = readBoundedFileStable(path, 'lock file', { boundary, maxBytes: MAX_LOCK_BYTES, allowEmpty: true }, true);
    const token = bytes.ok && 'content' in bytes ? createHash('sha256').update(bytes.content).digest('hex').slice(0, 16) : null;
    return { path, kind: 'unrecognised', verdict: 'unknown', reason: seen.class === 'content' ? 'unrecognised-content' : seen.fileCode, token };
}
/** Read-only. Takes no lock and changes nothing, so it works while the state cannot be written. */
export function inspectLockState(lockPath, hooks = {}) {
    const dir = dirname(lockPath);
    const stateName = basename(lockPath).replace(/\.lock$/, '');
    let names = [];
    try {
        names = readdirSync(dir);
    }
    catch {
        // no directory, nothing left behind
    }
    const residue = names
        .filter((n) => n.startsWith(`${stateName}.tmp.`) || n.startsWith(`${stateName}.lock.creating.`) || n.startsWith(`${stateName}.lock.recovery.`))
        .sort();
    return { lock: reportFile(lockPath, hooks), mutex: reportFile(recoveryMutexPath(lockPath), hooks), residue };
}
/**
 * Operator recovery for a lock MONOLITH cannot prove dead (another boot without a machine identity, another PID
 * namespace, an unrecognised record, a mutex left by a double crash). The caller names the lock (or, when there is
 * none, the mutex) by the token `inspectLockState` showed; a holder that is ALIVE is never removed. A leftover mutex
 * is removed under the same per-holder claim automatic recovery uses, and the lock is removed only while THIS call
 * holds the recovery mutex, so no other recoverer can swap it underneath. The state file is not touched.
 */
export async function forceRecoverLock(lockPath, token, hooks = {}) {
    const dir = dirname(lockPath);
    const parent = openParent(trustedDirectoryBoundary(dir), dir);
    if (!/^[0-9a-f]{16}$/.test(token))
        throw new ValidationError('the confirmation token is the 16-character value shown by `monolith state lock`');
    const mutexPath = recoveryMutexPath(lockPath);
    const claimPath = `${mutexPath}.force`;
    const claim = makeOwnRecord(hooks);
    if ((await createAndPublish(parent, claimPath, claim, false, hooks)) === 'lost-race') {
        throw new ValidationError(`another forced recovery is running, or one was interrupted: check that no \`monolith state lock recover\` is active, then remove "${claimPath}" by hand. Nothing was changed.`);
    }
    const mine = makeOwnRecord(hooks);
    try {
        const { lock, mutex } = inspectLockState(lockPath, hooks);
        const named = lock ?? mutex;
        if (named === null)
            throw new ValidationError('there is no lock and no recovery mutex to recover; nothing was changed');
        const alive = [lock, mutex].find((f) => f?.verdict === 'alive');
        if (alive)
            throw new ValidationError(`"${alive.path}" is held by process ${alive.pid}, which is ALIVE (${alive.reason}); it is never removed. Nothing was changed.`);
        if (named.token !== token) {
            throw new ValidationError(`the token does not match the current ${lock ? 'lock' : 'recovery mutex'}: it changed since it was inspected. Nothing was changed; run \`monolith state lock\` again.`);
        }
        const removed = [];
        if (mutex !== null) {
            removeForced(mutex, await claimMutexRemoval(parent, mutex, hooks), hooks);
            removed.push(mutex.path);
        }
        if (lock !== null) {
            if ((await createAndPublish(parent, mutexPath, mine, false, hooks)) === 'lost-race') {
                throw new ValidationError(`another process started recovering this lock; it was left in place. Removed so far: ${removed.join(', ') || 'nothing'}. Run \`monolith state lock\` again.`);
            }
            removeForced(lock, undefined, hooks);
            removed.push(lock.path);
        }
        return { removed };
    }
    finally {
        releaseIfOwned(dir, mutexPath, mine);
        releaseIfOwned(dir, claimPath, claim);
    }
}
/** Take (or, from a holder that is not alive, override) the right to delete this mutex. Returns the claim's path. */
async function claimMutexRemoval(parent, mutex, hooks) {
    const claimPath = `${mutex.path}.claim.${mutex.token}`;
    if ((await createAndPublish(parent, claimPath, makeOwnRecord(hooks), false, hooks)) === 'lost-race') {
        const holder = reportFile(claimPath, hooks);
        if (holder === null)
            throw new ValidationError('the recovery mutex is changing right now; nothing was changed, run `monolith state lock` again');
        if (holder.verdict === 'alive')
            throw new ValidationError(`process ${holder.pid} is removing the recovery mutex right now; nothing was changed`);
    }
    return claimPath;
}
/** Delete exactly the file that was inspected, then the claim that covered it. */
function removeForced(file, claimPath, hooks) {
    const now = reportFile(file.path, hooks);
    if (now === null)
        return;
    if (now.token !== file.token || now.verdict === 'alive')
        throw new ValidationError(`"${file.path}" changed during recovery; it was left in place.`);
    const identity = fileIdentity(file.path);
    const seen = inspectLock(dirname(file.path), file.path);
    unlinkSync(file.path);
    if (seen.kind === 'valid')
        removeStagingResidue(file.path, seen.record, identity);
    if (claimPath !== undefined) {
        try {
            unlinkSync(claimPath);
        }
        catch {
            // names a mutex that no longer exists: harmless
        }
    }
}
