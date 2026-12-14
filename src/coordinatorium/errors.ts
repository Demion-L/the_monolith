/**
 * Error taxonomy for the Coordinatorium State Keeper.
 *
 * Every error the state keeper or mission layer can throw is one of these.
 * The CLI maps all of them to a non-zero exit code; `code` exists so a
 * future caller (or a test) can distinguish failure classes without
 * string-matching messages.
 */

import type { ProjectFileErrorCode } from '../root/index.js';

export type CoordinatoriumErrorCode =
  | 'STATE_CORRUPTED'
  | 'STATE_SCHEMA_INVALID'
  | 'LOCK_TIMEOUT'
  | 'LOCK_CREATION_FAILED'
  | 'LOCK_UNSAFE'
  | 'STATE_FILE_UNSAFE'
  | 'MISSION_NOT_FOUND'
  | 'INVALID_TRANSITION'
  | 'VALIDATION_ERROR'
  | 'MISSION_NOT_ACTIVE'
  | 'MISSION_OWNERSHIP'
  | 'CHECKPOINT_NOT_FOUND'
  | 'STATE_LOCATION_INVALID'
  | 'STATE_ADOPTION_REQUIRED'
  | 'STATE_ADOPT_REFUSED';

export class CoordinatoriumError extends Error {
  readonly code: CoordinatoriumErrorCode;

  constructor(code: CoordinatoriumErrorCode, message: string) {
    super(message);
    this.name = 'CoordinatoriumError';
    this.code = code;
  }
}

export class StateCorruptedError extends CoordinatoriumError {
  constructor(message: string) {
    super('STATE_CORRUPTED', message);
    this.name = 'StateCorruptedError';
  }
}

export class StateSchemaError extends CoordinatoriumError {
  constructor(message: string) {
    super('STATE_SCHEMA_INVALID', message);
    this.name = 'StateSchemaError';
  }
}

/**
 * Thrown when `state.json` cannot be read or written within the bounded-file
 * contract (SEC-001B.1): a FIFO or other special file, a file over its size
 * limit (`FILE_TOO_LARGE`, also raised before a write would produce an
 * oversized file), or an unreadable file. `fileCode` is the machine-readable
 * reason. Nothing is modified, truncated or compacted when this is thrown.
 */
export class StateFileError extends CoordinatoriumError {
  readonly fileCode: ProjectFileErrorCode;

  constructor(fileCode: ProjectFileErrorCode, detail: string) {
    super('STATE_FILE_UNSAFE', `${fileCode}: ${detail}`);
    this.name = 'StateFileError';
    this.fileCode = fileCode;
  }
}

/**
 * Thrown when the lock file exists but cannot be safely inspected (a FIFO or
 * other special file, over the lock size limit, or unreadable). The lock is
 * NOT acquired, and the file is never deleted: a human has to look at it.
 */
export class LockUnsafeError extends CoordinatoriumError {
  readonly fileCode: ProjectFileErrorCode;

  constructor(lockPath: string, fileCode: ProjectFileErrorCode, detail: string) {
    super('LOCK_UNSAFE', `Lock at "${lockPath}" cannot be safely read (${fileCode}): ${detail}`);
    this.name = 'LockUnsafeError';
    this.fileCode = fileCode;
  }
}

export class LockTimeoutError extends CoordinatoriumError {
  /** The last failure that prevented acquisition (e.g. a stale-lock `unlink`
   * error), kept so a timeout never hides why the lock could not be taken.
   * Also set as the standard `cause`. */
  readonly lastFailure?: unknown;

  constructor(message: string, options: { lastFailure?: unknown } = {}) {
    super('LOCK_TIMEOUT', message);
    this.name = 'LockTimeoutError';
    if (options.lastFailure !== undefined) {
      this.lastFailure = options.lastFailure;
      this.cause = options.lastFailure;
    }
  }
}

/**
 * The phase of the create/publish protocol (`lock.ts`'s `createAndPublish`)
 * that failed. `staging-cleanup` is reported only via `cleanedUp: false` on
 * whichever phase actually failed (cleanup is always best-effort and never
 * itself the primary reason for a throw); it is listed here so the taxonomy
 * names every step of the protocol, not because it is a distinct throw site.
 */
export type LockCreationPhase =
  | 'staging-open'
  | 'metadata-write'
  | 'metadata-fsync'
  | 'publish-link'
  | 'staging-cleanup';

export interface LockCreationErrorParams {
  lockPath: string;
  phase: LockCreationPhase;
  pid: number;
  nonce: string;
  /** Whether this process's own staging file was successfully removed
   * (or was already gone) after the failure. */
  cleanedUp: boolean;
  /** The original fs error (e.g. ENOSPC/EIO), or whatever else was thrown. */
  cause: unknown;
  /** `UNKNOWN`: the publish step may or may not have created the lock (SEC-001B.2).
   * Default `NOT_PUBLISHED`. */
  publication?: 'NOT_PUBLISHED' | 'UNKNOWN';
}

/**
 * Thrown when a lock (the primary `state.json.lock` or the internal
 * recovery mutex) could not be created — a staging-file open, metadata
 * write/fsync, or publish-link step failed. Never thrown for ordinary lock
 * contention (an already-existing canonical lock is not a failure, just a
 * reason to wait). The original fs error is preserved as `cause`/`causeCode`,
 * never masked.
 */
export class LockCreationError extends CoordinatoriumError {
  readonly lockPath: string;
  readonly phase: LockCreationPhase;
  readonly pid: number;
  readonly nonce: string;
  readonly timestamp: string;
  readonly cleanedUp: boolean;
  readonly publication: 'NOT_PUBLISHED' | 'UNKNOWN';
  readonly cause: unknown;
  readonly causeCode: string | undefined;

  constructor(params: LockCreationErrorParams) {
    const causeCode = (params.cause as NodeJS.ErrnoException | null | undefined)?.code;
    const causeMessage = params.cause instanceof Error ? params.cause.message : String(params.cause);
    const timestamp = new Date().toISOString();
    super(
      'LOCK_CREATION_FAILED',
      `Failed to create lock at "${params.lockPath}" (phase: ${params.phase}` +
        `${causeCode ? `, cause: ${causeCode}` : ''}): ${causeMessage} ` +
        `[pid=${params.pid} nonce=${params.nonce} at=${timestamp} cleanedUp=${params.cleanedUp}]` +
        (params.publication === 'UNKNOWN'
          ? ` Whether the lock was created is UNKNOWN: inspect "${params.lockPath}" before retrying; nothing was retried or removed.`
          : ''),
    );
    this.name = 'LockCreationError';
    this.lockPath = params.lockPath;
    this.phase = params.phase;
    this.pid = params.pid;
    this.nonce = params.nonce;
    this.timestamp = timestamp;
    this.cleanedUp = params.cleanedUp;
    this.publication = params.publication ?? 'NOT_PUBLISHED';
    this.cause = params.cause;
    this.causeCode = causeCode;
  }
}

export class MissionNotFoundError extends CoordinatoriumError {
  constructor(id: string) {
    super('MISSION_NOT_FOUND', `No mission found with id "${id}"`);
    this.name = 'MissionNotFoundError';
  }
}

export class InvalidTransitionError extends CoordinatoriumError {
  constructor(message: string) {
    super('INVALID_TRANSITION', message);
    this.name = 'InvalidTransitionError';
  }
}

export class ValidationError extends CoordinatoriumError {
  constructor(message: string) {
    super('VALIDATION_ERROR', message);
    this.name = 'ValidationError';
  }
}

/**
 * Thrown when a checkpoint is requested to be created against a mission
 * that exists but is not `in_progress` (COORDINATORIUM-002). Reading
 * checkpoints for such a mission is unaffected — only creation is blocked.
 */
export class MissionNotActiveError extends CoordinatoriumError {
  constructor(id: string, status: string) {
    super('MISSION_NOT_ACTIVE', `Mission "${id}" is not active (status: "${status}") — cannot create a checkpoint`);
    this.name = 'MissionNotActiveError';
  }
}

export class CheckpointNotFoundError extends CoordinatoriumError {
  constructor(id: string) {
    super('CHECKPOINT_NOT_FOUND', `No checkpoint found with id "${id}"`);
    this.name = 'CheckpointNotFoundError';
  }
}

/** The canonical state location cannot be determined or is unsafe (BETA-020 Phase 2). Nothing is read or written. */
export class StateLocationError extends CoordinatoriumError {
  constructor(message: string) {
    super('STATE_LOCATION_INVALID', message);
    this.name = 'StateLocationError';
  }
}

/**
 * The shared state does not exist yet, but worktree-local state files holding
 * user data do. Writing now would start an empty canonical state next to them —
 * to the user, a lost history. Nothing was written.
 */
export class StateAdoptionRequiredError extends CoordinatoriumError {
  constructor(message: string) {
    super('STATE_ADOPTION_REQUIRED', message);
    this.name = 'StateAdoptionRequiredError';
  }
}

/** `monolith state adopt` refused the source or the destination. Nothing was written (or, after a backup, the destination was left as it was). */
export class StateAdoptError extends CoordinatoriumError {
  constructor(message: string) {
    super('STATE_ADOPT_REFUSED', message);
    this.name = 'StateAdoptError';
  }
}

/**
 * A managed (owned) Mission was addressed from another execution context. Nothing was changed. The explicit way
 * to take it over is `monolith mission handoff <id> --reason "..."`.
 */
export class MissionOwnershipError extends CoordinatoriumError {
  constructor(missionId: string, ownerWorktree: string, operation: string, staleSession?: string, currentSession?: string) {
    super(
      'MISSION_OWNERSHIP',
      staleSession !== undefined
        ? `Mission "${missionId}": session ${staleSession} was superseded; the current owner session is ${currentSession ?? 'UNKNOWN'}. ${operation} was refused and nothing was changed. ` +
          `Continue in session ${currentSession ?? 'UNKNOWN'} or ask the owner for an explicit handoff: monolith mission handoff ${missionId} --session ${staleSession} --reason "..."`
        : `Mission "${missionId}" is owned by another execution context (worktree ${ownerWorktree}); ${operation} was refused and nothing was changed. ` +
        `If that work was handed over or abandoned, take it over explicitly: monolith mission handoff ${missionId} --reason "..."`,
    );
    this.name = 'MissionOwnershipError';
  }
}
