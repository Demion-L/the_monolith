/**
 * Error taxonomy for the Coordinatorium State Keeper.
 *
 * Every error the state keeper or mission layer can throw is one of these.
 * The CLI maps all of them to a non-zero exit code; `code` exists so a
 * future caller (or a test) can distinguish failure classes without
 * string-matching messages.
 */
import type { ProjectFileErrorCode } from '../root/index.js';
export type CoordinatoriumErrorCode = 'STATE_CORRUPTED' | 'STATE_SCHEMA_INVALID' | 'LOCK_TIMEOUT' | 'LOCK_CREATION_FAILED' | 'LOCK_UNSAFE' | 'STATE_FILE_UNSAFE' | 'MISSION_NOT_FOUND' | 'INVALID_TRANSITION' | 'VALIDATION_ERROR' | 'MISSION_NOT_ACTIVE' | 'MISSION_OWNERSHIP' | 'CHECKPOINT_NOT_FOUND' | 'STATE_LOCATION_INVALID' | 'STATE_ADOPTION_REQUIRED' | 'STATE_ADOPT_REFUSED';
export declare class CoordinatoriumError extends Error {
    readonly code: CoordinatoriumErrorCode;
    constructor(code: CoordinatoriumErrorCode, message: string);
}
export declare class StateCorruptedError extends CoordinatoriumError {
    constructor(message: string);
}
export declare class StateSchemaError extends CoordinatoriumError {
    constructor(message: string);
}
/**
 * Thrown when `state.json` cannot be read or written within the bounded-file
 * contract (SEC-001B.1): a FIFO or other special file, a file over its size
 * limit (`FILE_TOO_LARGE`, also raised before a write would produce an
 * oversized file), or an unreadable file. `fileCode` is the machine-readable
 * reason. Nothing is modified, truncated or compacted when this is thrown.
 */
export declare class StateFileError extends CoordinatoriumError {
    readonly fileCode: ProjectFileErrorCode;
    constructor(fileCode: ProjectFileErrorCode, detail: string);
}
/**
 * Thrown when the lock file exists but cannot be safely inspected (a FIFO or
 * other special file, over the lock size limit, or unreadable). The lock is
 * NOT acquired, and the file is never deleted: a human has to look at it.
 */
export declare class LockUnsafeError extends CoordinatoriumError {
    readonly fileCode: ProjectFileErrorCode;
    constructor(lockPath: string, fileCode: ProjectFileErrorCode, detail: string);
}
export declare class LockTimeoutError extends CoordinatoriumError {
    /** The last failure that prevented acquisition (e.g. a stale-lock `unlink`
     * error), kept so a timeout never hides why the lock could not be taken.
     * Also set as the standard `cause`. */
    readonly lastFailure?: unknown;
    constructor(message: string, options?: {
        lastFailure?: unknown;
    });
}
/**
 * The phase of the create/publish protocol (`lock.ts`'s `createAndPublish`)
 * that failed. `staging-cleanup` is reported only via `cleanedUp: false` on
 * whichever phase actually failed (cleanup is always best-effort and never
 * itself the primary reason for a throw); it is listed here so the taxonomy
 * names every step of the protocol, not because it is a distinct throw site.
 */
export type LockCreationPhase = 'staging-open' | 'metadata-write' | 'metadata-fsync' | 'publish-link' | 'staging-cleanup';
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
export declare class LockCreationError extends CoordinatoriumError {
    readonly lockPath: string;
    readonly phase: LockCreationPhase;
    readonly pid: number;
    readonly nonce: string;
    readonly timestamp: string;
    readonly cleanedUp: boolean;
    readonly publication: 'NOT_PUBLISHED' | 'UNKNOWN';
    readonly cause: unknown;
    readonly causeCode: string | undefined;
    constructor(params: LockCreationErrorParams);
}
export declare class MissionNotFoundError extends CoordinatoriumError {
    constructor(id: string);
}
export declare class InvalidTransitionError extends CoordinatoriumError {
    constructor(message: string);
}
export declare class ValidationError extends CoordinatoriumError {
    constructor(message: string);
}
/**
 * Thrown when a checkpoint is requested to be created against a mission
 * that exists but is not `in_progress` (COORDINATORIUM-002). Reading
 * checkpoints for such a mission is unaffected — only creation is blocked.
 */
export declare class MissionNotActiveError extends CoordinatoriumError {
    constructor(id: string, status: string);
}
export declare class CheckpointNotFoundError extends CoordinatoriumError {
    constructor(id: string);
}
/** The canonical state location cannot be determined or is unsafe (BETA-020 Phase 2). Nothing is read or written. */
export declare class StateLocationError extends CoordinatoriumError {
    constructor(message: string);
}
/**
 * The shared state does not exist yet, but worktree-local state files holding
 * user data do. Writing now would start an empty canonical state next to them —
 * to the user, a lost history. Nothing was written.
 */
export declare class StateAdoptionRequiredError extends CoordinatoriumError {
    constructor(message: string);
}
/** `monolith state adopt` refused the source or the destination. Nothing was written (or, after a backup, the destination was left as it was). */
export declare class StateAdoptError extends CoordinatoriumError {
    constructor(message: string);
}
/**
 * A managed (owned) Mission was addressed from another execution context. Nothing was changed. The explicit way
 * to take it over is `monolith mission handoff <id> --reason "..."`.
 */
export declare class MissionOwnershipError extends CoordinatoriumError {
    constructor(missionId: string, ownerWorktree: string, operation: string, staleSession?: string, currentSession?: string);
}
//# sourceMappingURL=errors.d.ts.map