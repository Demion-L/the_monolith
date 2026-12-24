/**
 * State Keeper — the single point of read/write access to state.json.
 *
 * Guarantees:
 * - Atomic persistence: writes land via write-temp-then-rename, so a reader
 *   never observes a partially written file.
 * - No lost updates: every mutation runs inside a cross-process lock (see
 *   lock.ts), read-modify-write, with a monotonic revision bump.
 * - Never silently overwrites corrupted or unsupported state: malformed
 *   JSON or a schema mismatch throws before anything is written.
 *
 * AI reports state; this module validates and persists it. It has no
 * knowledge of what a "mission" is — that belongs to mission.ts.
 */

import { lstatSync, mkdirSync } from 'fs';
import { isAbsolute, join } from 'path';
import { acquireLock, lockReleaseWarning, type LockOptions, type ReleaseOutcome } from './lock.js';
import { StateCorruptedError, StateSchemaError, StateFileError } from './errors.js';
import {
  SafeWriteError,
  openParent,
  projectBoundary,
  readBoundedFileStable,
  replaceFile,
  trustedDirectoryBoundary,
  type ParentRef,
  type WriteBoundary,
  type WriteWarning,
} from '../root/index.js';
import {
  STATE_SCHEMA_VERSION,
  STORY_ID_RE,
  createInitialState,
  type CoordinatoriumState,
  type Mission,
  type MissionStatus,
  type Checkpoint,
  type MissionOwner,
  type PreviousOwner,
  type PriorSession,
  MAX_PREVIOUS_OWNERS,
  MAX_PRIOR_SESSIONS,
} from './types.js';

export const STATE_FILE_NAME = 'state.json';

/**
 * Protective ceiling for `state.json` (SEC-001B.1) — NOT a retention policy.
 * Append-only checkpoints grow the file without bound; see STATE-001.
 * Enforced on read (bounded reader) and before an atomic write.
 */
export const MAX_STATE_BYTES = 16 * 1024 * 1024;

export function stateFilePath(stateDir: string): string {
  return join(stateDir, STATE_FILE_NAME);
}

function lockFilePath(stateDir: string): string {
  return `${stateFilePath(stateDir)}.lock`;
}

/**
 * Where a write may land (SEC-001B.2, ADR-012). There is no default and no
 * plain-string form: the caller states which trust model applies.
 *
 *  - `project`: `projectRoot` is the boundary. `stateDir` must lie inside it and
 *    no component below the root may be a symlink (even one that stays inside).
 *  - `trusted-directory`: the caller asserts that `stateDir` AND ALL ITS
 *    ANCESTORS are trusted. Nothing about the ancestors is checked (so a
 *    symlinked `.monolith` is invisible in this mode); only what lies below
 *    `stateDir` is. A missing `stateDir` is created.
 *
 * `onWarning` receives non-fatal findings reported after a successful publish
 * (durability downgrade, platform note, ...). It is called once per warning,
 * after the state lock has been released; an exception it throws is ignored and
 * never affects the result. Without it they are only returned by `mutateState`.
 */
export type StateWriteTarget =
  | { scope: 'project'; projectRoot: string; stateDir: string; onWarning?: (warning: WriteWarning) => void }
  | { scope: 'trusted-directory'; stateDir: string; onWarning?: (warning: WriteWarning) => void };

/** Project-scoped write target (the CLI always uses this). */
export function projectTarget(
  projectRoot: string,
  stateDir: string,
  onWarning?: (warning: WriteWarning) => void,
): StateWriteTarget {
  return { scope: 'project', projectRoot, stateDir, onWarning };
}

/** Trusted-directory write target: `stateDir` and its ancestors are asserted trusted by the caller. */
export function trustedDirectoryTarget(stateDir: string, onWarning?: (warning: WriteWarning) => void): StateWriteTarget {
  return { scope: 'trusted-directory', stateDir, onWarning };
}

function scopeRequired(fn: string, stateDir: unknown): SafeWriteError {
  return new SafeWriteError(
    `${fn} requires an explicit write scope. Replace ${fn}(dir, ...) with ` +
      `${fn}({ scope: 'trusted-directory', stateDir: dir }, ...) when dir and its ancestors are trusted, or with ` +
      `${fn}({ scope: 'project', projectRoot, stateDir }, ...) when acting on a project (ADR-012).`,
    {
      code: 'WRITE_SCOPE_REQUIRED',
      phase: 'scope',
      publication: 'NOT_PUBLISHED',
      path: typeof stateDir === 'string' ? stateDir : '',
    },
  );
}

interface ResolvedTarget {
  boundary: WriteBoundary;
  stateDir: string;
  onWarning?: (warning: WriteWarning) => void;
}

/** Validates the scope and builds the boundary. Throws SafeWriteError; touches nothing in `project` scope. */
function resolveWriteTarget(target: unknown, fn: string): ResolvedTarget {
  if (typeof target !== 'object' || target === null) throw scopeRequired(fn, target);
  const t = target as Partial<StateWriteTarget> & { projectRoot?: unknown; stateDir?: unknown };
  if (typeof t.stateDir !== 'string' || t.stateDir.length === 0) throw scopeRequired(fn, t.stateDir);
  if (t.scope === 'project') {
    if (typeof t.projectRoot !== 'string' || t.projectRoot.length === 0) throw scopeRequired(fn, t.stateDir);
    return { boundary: projectBoundary(t.projectRoot), stateDir: t.stateDir, onWarning: t.onWarning };
  }
  if (t.scope === 'trusted-directory') {
    // The caller vouches for the directory and its ancestors, so creating it
    // (and any missing ancestors) is within the model they chose.
    mkdirSync(t.stateDir, { recursive: true });
    return { boundary: trustedDirectoryBoundary(t.stateDir), stateDir: t.stateDir, onWarning: t.onWarning };
  }
  throw scopeRequired(fn, t.stateDir);
}

/**
 * Where a read may look (SEC-001B.1-R). Same shape and same scopes as a write
 * target, minus `onWarning`; there is no default and no plain-string form. A
 * `StateWriteTarget` is accepted as is.
 */
export type StateReadTarget =
  | { scope: 'project'; projectRoot: string; stateDir: string }
  | { scope: 'trusted-directory'; stateDir: string };

/** Validates the read scope; returns the boundary directory. Throws StateFileError, touches nothing. */
function resolveReadTarget(target: unknown, fn: string): { boundary: string; stateDir: string } {
  const bad = (why: string): StateFileError =>
    new StateFileError(
      'READ_BOUNDARY_INVALID',
      `${fn} requires an explicit read scope (${why}). Use { scope: 'project', projectRoot, stateDir } for a project, ` +
        `or { scope: 'trusted-directory', stateDir } when stateDir is trusted (SEC-001B.1-R).`,
    );
  if (typeof target !== 'object' || target === null) throw bad('got a non-object');
  const t = target as { scope?: unknown; projectRoot?: unknown; stateDir?: unknown };
  // Every path is validated here, before any filesystem call: a path that cannot be
  // trusted must never be probed (and so never "not found" -> empty state) (L-2).
  // The cwd is never a boundary, so a relative path is refused, not resolved.
  if (typeof t.stateDir !== 'string' || t.stateDir.length === 0) throw bad('stateDir is missing');
  if (!isAbsolute(t.stateDir)) throw bad('stateDir must be an absolute path');
  if (t.scope === 'project') {
    if (typeof t.projectRoot !== 'string' || t.projectRoot.length === 0) throw bad('projectRoot is missing');
    if (!isAbsolute(t.projectRoot)) throw bad('projectRoot must be an absolute path');
    return { boundary: t.projectRoot, stateDir: t.stateDir };
  }
  if (t.scope === 'trusted-directory') return { boundary: t.stateDir, stateDir: t.stateDir };
  throw bad('unknown scope');
}

const MISSION_STATUSES: readonly MissionStatus[] = ['in_progress', 'completed', 'failed', 'cancelled'];

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function validateMission(id: string, raw: unknown): Mission {
  if (!isPlainObject(raw)) {
    throw new StateSchemaError(`Mission "${id}" is not an object`);
  }
  const { title, system, status, startedAt, updatedAt, summary, storyId, owner } = raw;
  if (raw.id !== id) {
    throw new StateSchemaError(`Mission "${id}" has mismatched id field "${String(raw.id)}"`);
  }
  if (typeof title !== 'string' || title.length === 0) {
    throw new StateSchemaError(`Mission "${id}" has an invalid title`);
  }
  if (typeof system !== 'string' || system.length === 0) {
    throw new StateSchemaError(`Mission "${id}" has an invalid system`);
  }
  if (typeof status !== 'string' || !MISSION_STATUSES.includes(status as MissionStatus)) {
    throw new StateSchemaError(`Mission "${id}" has an invalid status "${String(status)}"`);
  }
  if (typeof startedAt !== 'string') {
    throw new StateSchemaError(`Mission "${id}" has an invalid startedAt`);
  }
  if (typeof updatedAt !== 'string') {
    throw new StateSchemaError(`Mission "${id}" has an invalid updatedAt`);
  }
  if (summary !== null && typeof summary !== 'string') {
    throw new StateSchemaError(`Mission "${id}" has an invalid summary`);
  }
  if (storyId !== undefined && (typeof storyId !== 'string' || !STORY_ID_RE.test(storyId))) {
    throw new StateSchemaError(`Mission "${id}" has an invalid storyId`);
  }
  const mission: Mission = { id, title, system, status: status as MissionStatus, startedAt, updatedAt, summary };
  if (storyId !== undefined) mission.storyId = storyId;
  if (owner !== undefined) mission.owner = validateOwner(id, owner);
  return mission;
}

function optStr(id: string, what: string, v: unknown, max = 512): string | undefined {
  if (v === undefined) return undefined;
  if (typeof v !== 'string' || v.length === 0 || v.length > max) throw new StateSchemaError(`Mission "${id}" has an invalid owner.${what}`);
  return v;
}

function validateOwner(id: string, raw: unknown): MissionOwner {
  if (!isPlainObject(raw)) throw new StateSchemaError(`Mission "${id}" has an invalid owner`);
  const agent = optStr(id, 'agent', raw.agent, 64);
  const worktree = optStr(id, 'worktree', raw.worktree, 4096);
  const source = optStr(id, 'source', raw.source, 64);
  const enrolledAt = optStr(id, 'enrolledAt', raw.enrolledAt, 64);
  if (agent === undefined || worktree === undefined || source === undefined || enrolledAt === undefined) {
    throw new StateSchemaError(`Mission "${id}" has an incomplete owner`);
  }
  const owner: MissionOwner = { agent, worktree, source, enrolledAt };
  const sessionId = optStr(id, 'sessionId', raw.sessionId, 256);
  if (sessionId !== undefined) owner.sessionId = sessionId;
  const branch = optStr(id, 'branch', raw.branch, 256);
  if (branch !== undefined) owner.branch = branch;
  const sessionEndedAt = optStr(id, 'sessionEndedAt', raw.sessionEndedAt, 64);
  if (sessionEndedAt !== undefined) owner.sessionEndedAt = sessionEndedAt;
  if (raw.previous !== undefined) {
    if (!Array.isArray(raw.previous) || raw.previous.length > MAX_PREVIOUS_OWNERS) throw new StateSchemaError(`Mission "${id}" has an invalid owner.previous`);
    owner.previous = raw.previous.map((p): PreviousOwner => {
      if (!isPlainObject(p)) throw new StateSchemaError(`Mission "${id}" has an invalid owner.previous entry`);
      const a = optStr(id, 'previous.agent', p.agent, 64);
      const w = optStr(id, 'previous.worktree', p.worktree, 4096);
      const r = optStr(id, 'previous.releasedAt', p.releasedAt, 64);
      const why = optStr(id, 'previous.reason', p.reason, 1000);
      if (a === undefined || w === undefined || r === undefined || why === undefined) throw new StateSchemaError(`Mission "${id}" has an incomplete owner.previous entry`);
      const prev: PreviousOwner = { agent: a, worktree: w, releasedAt: r, reason: why };
      const sid = optStr(id, 'previous.sessionId', p.sessionId, 256);
      if (sid !== undefined) prev.sessionId = sid;
      return prev;
    });
  }
  if (raw.priorSessions !== undefined) {
    if (!Array.isArray(raw.priorSessions) || raw.priorSessions.length > MAX_PRIOR_SESSIONS) throw new StateSchemaError(`Mission "${id}" has an invalid owner.priorSessions`);
    owner.priorSessions = raw.priorSessions.map((p): PriorSession => {
      if (!isPlainObject(p)) throw new StateSchemaError(`Mission "${id}" has an invalid owner.priorSessions entry`);
      const sid = optStr(id, 'priorSessions.sessionId', p.sessionId, 256);
      const at = optStr(id, 'priorSessions.supersededAt', p.supersededAt, 64);
      const by = optStr(id, 'priorSessions.supersededBy', p.supersededBy, 256);
      if (sid === undefined || at === undefined || by === undefined) throw new StateSchemaError(`Mission "${id}" has an incomplete owner.priorSessions entry`);
      return { sessionId: sid, supersededAt: at, supersededBy: by };
    });
  }
  return owner;
}

function validateCheckpoint(id: string, raw: unknown): Checkpoint {
  if (!isPlainObject(raw)) {
    throw new StateSchemaError(`Checkpoint "${id}" is not an object`);
  }
  const { missionId, createdAt, summary, remainingSteps, context } = raw;
  if (raw.id !== id) {
    throw new StateSchemaError(`Checkpoint "${id}" has mismatched id field "${String(raw.id)}"`);
  }
  if (typeof missionId !== 'string' || missionId.length === 0) {
    throw new StateSchemaError(`Checkpoint "${id}" has an invalid missionId`);
  }
  if (typeof createdAt !== 'string') {
    throw new StateSchemaError(`Checkpoint "${id}" has an invalid createdAt`);
  }
  if (typeof summary !== 'string' || summary.length === 0) {
    throw new StateSchemaError(`Checkpoint "${id}" has an invalid summary`);
  }
  if (!Array.isArray(remainingSteps) || !remainingSteps.every((s) => typeof s === 'string' && s.length > 0)) {
    throw new StateSchemaError(`Checkpoint "${id}" has an invalid remainingSteps`);
  }
  if (context !== null && typeof context !== 'string') {
    throw new StateSchemaError(`Checkpoint "${id}" has an invalid context`);
  }
  return {
    id,
    missionId,
    createdAt,
    summary,
    remainingSteps: [...(remainingSteps as string[])],
    context: (context as string | null) ?? null,
  };
}

/**
 * Validate the shape of parsed JSON and return a typed, defensively-copied
 * CoordinatoriumState. Throws StateSchemaError for anything that does not
 * match the current schema — this function never "fixes", migrates or
 * partially accepts anything. An older (or newer) `schemaVersion` is rejected
 * outright, so a read-modify-write can never reach its write step and replace
 * a file this binary does not understand (NO LEGACY: BETA-020).
 */
export function validateState(raw: unknown): CoordinatoriumState {
  if (!isPlainObject(raw)) {
    throw new StateSchemaError('State root is not an object');
  }
  if (raw.schemaVersion !== STATE_SCHEMA_VERSION) {
    throw new StateSchemaError(
      `Incompatible state schemaVersion "${String(raw.schemaVersion)}" (this MONOLITH supports only ${STATE_SCHEMA_VERSION}); ` +
        'the file was not read as state and was not modified. A schemaVersion 2 file can be brought across explicitly with ' +
        '`monolith state adopt <file> --upgrade-v2` (preview first).',
    );
  }
  if (typeof raw.revision !== 'number' || !Number.isInteger(raw.revision) || raw.revision < 0) {
    throw new StateSchemaError(`Invalid revision "${String(raw.revision)}"`);
  }
  if (!isPlainObject(raw.strategic) || !isPlainObject(raw.strategic.systems)) {
    throw new StateSchemaError('Invalid strategic.systems');
  }
  if (!isPlainObject(raw.tactical) || !isPlainObject(raw.tactical.missions)) {
    throw new StateSchemaError('Invalid tactical.missions');
  }

  const missions: Record<string, Mission> = {};
  for (const [id, m] of Object.entries(raw.tactical.missions)) {
    missions[id] = validateMission(id, m);
  }

  const rawCheckpoints = raw.tactical.checkpoints;
  if (!isPlainObject(rawCheckpoints)) {
    throw new StateSchemaError('Invalid tactical.checkpoints');
  }
  const checkpoints: Record<string, Checkpoint> = {};
  for (const [id, c] of Object.entries(rawCheckpoints)) {
    checkpoints[id] = validateCheckpoint(id, c);
  }

  return {
    schemaVersion: STATE_SCHEMA_VERSION,
    revision: raw.revision,
    strategic: { systems: { ...raw.strategic.systems } },
    tactical: { missions, checkpoints },
  };
}

/**
 * Read current state without taking a lock. If the file does not exist,
 * returns a fresh initial state WITHOUT persisting it — read paths never
 * have the side effect of creating state.json. Corrupted JSON or an
 * unsupported schema throws rather than being silently replaced.
 */
export async function readState(target: StateReadTarget): Promise<CoordinatoriumState> {
  const { boundary, stateDir } = resolveReadTarget(target, 'readState');
  const filePath = stateFilePath(stateDir);
  // A trusted directory that does not exist holds no state (it is the boundary,
  // so it cannot be walked to). In `project` scope a missing directory is
  // reported by the reader itself as FILE_MISSING. Only ENOENT on the path itself
  // counts as "does not exist": `existsSync` would also say so for a dangling
  // symlink or a loop, and an unusable boundary is not an empty state — those fall
  // through to the reader, which refuses them (READ_BOUNDARY_INVALID) (L-2).
  if (target.scope === 'trusted-directory') {
    try {
      lstatSync(stateDir);
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === 'ENOENT') return createInitialState();
    }
  }
  // Unified safe read (SEC-001B.1-R): explicit boundary, no symlink or hardlink,
  // non-blocking (a FIFO at this path cannot hang us), capped at MAX_STATE_BYTES.
  const read = readBoundedFileStable(
    filePath,
    `"${filePath}"`,
    { boundary, maxBytes: MAX_STATE_BYTES, allowEmpty: true },
    true,
  );
  if (!read.ok) {
    if (read.code === 'FILE_MISSING') return createInitialState();
    throw new StateFileError(read.code, read.detail);
  }
  const raw = 'content' in read ? read.content : '';
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    throw new StateCorruptedError(`"${filePath}" is not valid JSON: ${msg}`);
  }
  return validateState(parsed);
}

/**
 * The read that precedes a write. A symlink or hardlink at the destination is
 * reported with the write-side typed error and `NOT_PUBLISHED`, exactly as before
 * the unified read (SEC-001B.2 compat). Every other read failure — a FIFO or
 * special file included (SEC-001B.1) — stays the StateFileError of the read.
 */
async function readStateForWrite(target: StateWriteTarget, stateDir: string): Promise<CoordinatoriumState> {
  try {
    return await readState(target);
  } catch (err) {
    if (err instanceof StateFileError) {
      const code =
        err.fileCode === 'FILE_SYMLINK'
          ? 'WRITE_TARGET_SYMLINK'
          : err.fileCode === 'FILE_HARDLINKED'
            ? 'WRITE_TARGET_HARDLINKED'
            : null;
      if (code !== null) {
        throw new SafeWriteError(`${err.message} (refusing to replace it)`, {
          code,
          phase: 'validate',
          publication: 'NOT_PUBLISHED',
          path: stateFilePath(stateDir),
          cause: err,
        });
      }
    }
    throw err;
  }
}

/**
 * Persist `state` through the safe-write primitive (SEC-001B.2, ADR-012):
 * temp file (`O_EXCL|O_NOFOLLOW`, `0600`) -> fsync -> `rename`, then fsync of
 * the directory. A new `state.json` is `0600`; an existing one keeps its mode.
 * A symlink, FIFO/special file or hardlinked file at the destination is
 * refused (never replaced). Throws SafeWriteError with publication
 * NOT_PUBLISHED or UNKNOWN; once published nothing throws — later findings are
 * returned as warnings.
 */
function atomicWriteState(parent: ParentRef, filePath: string, state: CoordinatoriumState): WriteWarning[] {
  const serialized = `${JSON.stringify(state, null, 2)}\n`;
  // Refuse BEFORE creating the temp file: an oversized state.json would be
  // unreadable by readState, locking the project out of its own state. The
  // existing state.json is left untouched; nothing is compacted or dropped.
  const bytes = Buffer.byteLength(serialized, 'utf8');
  if (bytes > MAX_STATE_BYTES) {
    throw new StateFileError(
      'FILE_TOO_LARGE',
      `refusing to write "${filePath}": ${bytes} bytes exceeds the ${MAX_STATE_BYTES}-byte limit (see STATE-001); state was not modified.`,
    );
  }
  return replaceFile(parent, STATE_FILE_NAME, serialized, {
    mode: 0o600,
    preserveMode: true,
    durability: 'full',
    maxBytes: MAX_STATE_BYTES,
  }).warnings;
}

/** The write is already published; a throwing callback must not turn it into a failure. */
function reportWarnings(warnings: readonly WriteWarning[], onWarning?: (warning: WriteWarning) => void): void {
  if (!onWarning) return;
  for (const w of warnings) {
    try {
      onWarning(w);
    } catch {
      /* ignored on purpose */
    }
  }
}

/**
 * A release never turns a finished write into a failure: what went wrong is a warning of its own. Without
 * `onWarning` it becomes a process warning (hooks and library callers may drop the returned list); when the
 * operation itself is already failing, it is delivered here, because no result will carry it.
 */
function noteRelease(outcome: ReleaseOutcome, path: string, warnings: WriteWarning[], failing: boolean, onWarning?: (warning: WriteWarning) => void): void {
  const warning = lockReleaseWarning(outcome, path, 'Run `monolith state lock` to inspect it.');
  if (warning === null) return;
  warnings.push(warning);
  if (!onWarning) process.emitWarning(warning.message, { code: warning.code });
  else if (failing) reportWarnings([warning], onWarning);
}

/**
 * Read-modify-write under an exclusive cross-process lock. `mutator`
 * receives a deep-cloned draft of the current state and an `applyResult`
 * callback to hand back an arbitrary value (e.g. the mission it just
 * created) alongside the write. The revision is incremented exactly once
 * per successful call, after the mutator returns.
 */
export async function mutateState<T>(
  target: StateWriteTarget,
  mutator: (draft: CoordinatoriumState) => T,
  lockOptions?: LockOptions,
): Promise<{ state: CoordinatoriumState; result: T; warnings: WriteWarning[] }> {
  const { boundary, stateDir, onWarning } = resolveWriteTarget(target, 'mutateState');
  const warnings: WriteWarning[] = [];
  // The instance's state directory may not exist yet (e.g. an existing
  // project's first mission before any state.json has ever been written).
  // Creating it here — component by component, refusing symlinks below the
  // boundary — is the "safe, explicit initialization path" for that case; it
  // never touches a state.json that already exists.
  const parent = openParent(boundary, stateDir, { create: true });
  const release = await acquireLock(lockFilePath(stateDir), lockOptions, {}, parent);
  let draft: CoordinatoriumState;
  let result: T;
  let failing = true;
  try {
    const current = await readStateForWrite(target, stateDir);
    draft = structuredClone(current);
    result = mutator(draft);
    draft.revision = current.revision + 1;
    warnings.push(...atomicWriteState(parent, stateFilePath(stateDir), draft));
    failing = false;
  } finally {
    noteRelease(release(), lockFilePath(stateDir), warnings, failing, onWarning);
  }
  // The write is published and the lock is released: caller code runs outside
  // the critical section, so a slow or re-entrant callback cannot hold up (or
  // deadlock against) other writers.
  reportWarnings(warnings, onWarning);
  return { state: draft, result, warnings };
}

export interface ReplaceDecision {
  /** The complete state to publish. The caller has validated it; its `revision` is used as given. */
  state: CoordinatoriumState;
  /** Keep a byte-exact copy of the current file under this name (same directory) before replacing it. */
  backupName: string | null;
}

/**
 * Replace the whole state file under the same exclusive lock and the same safe
 * write path as `mutateState` — for `monolith state adopt` only. Unlike
 * `mutateState` it does NOT require the current file to be a valid current-schema
 * state (an incompatible or corrupt destination is exactly what an adoption may
 * have to replace), so it hands the raw bytes to `decide` instead.
 *
 * Order: read raw -> `decide` (may throw: nothing written) -> backup (if asked;
 * a failed backup aborts before the destination is touched) -> atomic replace ->
 * read back and compare. A mismatch after publication throws, and the backup
 * still exists.
 */
export async function replaceStateUnderLock(
  target: StateWriteTarget,
  decide: (current: { raw: string | null }) => ReplaceDecision,
  lockOptions?: LockOptions,
): Promise<{ state: CoordinatoriumState; backupPath: string | null; warnings: WriteWarning[] }> {
  const { boundary, stateDir, onWarning } = resolveWriteTarget(target, 'replaceStateUnderLock');
  const warnings: WriteWarning[] = [];
  const parent = openParent(boundary, stateDir, { create: true });
  const release = await acquireLock(lockFilePath(stateDir), lockOptions, {}, parent);
  let decision: ReplaceDecision;
  let backupPath: string | null = null;
  let back: CoordinatoriumState;
  let failing = true;
  try {
    const filePath = stateFilePath(stateDir);
    const read = readBoundedFileStable(filePath, `"${filePath}"`, { boundary: resolveReadTarget(target, 'replaceStateUnderLock').boundary, maxBytes: MAX_STATE_BYTES, allowEmpty: true }, true);
    let raw: string | null = null;
    if (!read.ok) {
      if (read.code !== 'FILE_MISSING') throw new StateFileError(read.code, read.detail);
    } else {
      raw = 'content' in read ? read.content : '';
    }
    decision = decide({ raw });
    if (decision.backupName !== null && raw !== null) {
      const backupMode = 0o600;
      replaceFile(parent, decision.backupName, raw, { mode: backupMode, preserveMode: false, durability: 'full', maxBytes: MAX_STATE_BYTES });
      backupPath = join(stateDir, decision.backupName);
    }
    warnings.push(...atomicWriteState(parent, filePath, decision.state));
    // Read back while still holding the lock: after the release another writer may already have moved on.
    back = await readState(target);
    if (JSON.stringify(back) !== JSON.stringify(decision.state)) {
      reportWarnings(warnings, onWarning);
      throw new StateCorruptedError(
        `"${stateFilePath(stateDir)}" does not match what was written${backupPath ? `; the previous content is preserved at "${backupPath}"` : ''}.`,
      );
    }
    failing = false;
  } finally {
    noteRelease(release(), lockFilePath(stateDir), warnings, failing, onWarning);
  }
  reportWarnings(warnings, onWarning);
  return { state: back, backupPath, warnings };
}
