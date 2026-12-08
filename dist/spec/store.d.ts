/**
 * Project Specification store (SPEC-001A): reads, creates and transitions the one specification file.
 * Reads go through the unified bounded reader, writes through the safe-write primitive (project scope).
 * Nothing here touches `active.md`, `state.json`, the roadmap or any mission.
 */
import { type WriteWarning } from '../root/index.js';
import { digestOf, type SpecFrontmatter, type SpecGap, type SpecState } from './format.js';
export type SpecErrorCode = 'SPEC_EXISTS' | 'SPEC_MISSING' | 'SPEC_UNREADABLE' | 'SPEC_STATE' | 'SPEC_GAPS' | 'SPEC_DIGEST' | 'SPEC_UNSAFE' | 'SPEC_INVALID_INPUT';
export declare class SpecError extends Error {
    readonly code: SpecErrorCode;
    constructor(code: SpecErrorCode, message: string, options?: {
        cause?: unknown;
    });
}
export interface ProjectFreshness {
    fresh: boolean;
    /** Why the project counts as existing; empty when fresh. Bounded. */
    reasons: string[];
}
/**
 * Is this an initialised-but-empty project? Deliberately conservative: when unsure it says EXISTING, because the
 * cost of a missed welcome is one sentence from the user, and the cost of hijacking a real project is trust.
 * Existing means: files beyond the `init` scaffold, or an AGENTS.md whose project description was already written.
 */
export declare function assessFreshness(projectRoot: string, monolithRoot: string): ProjectFreshness;
export interface SpecStatus {
    state: SpecState;
    path: string;
    digest: string | null;
    gaps: SpecGap[];
    freshness: ProjectFreshness;
    /** Machine-usable: should an agent open the conversation unprompted? Only for a fresh project with no spec. */
    onboarding: 'OFFER' | 'RESUME' | 'NOT_APPLICABLE';
    frontmatter?: SpecFrontmatter;
}
export declare function specStatus(targetDir: string): SpecStatus;
/** Create the draft skeleton. Never overwrites. */
export declare function specInit(targetDir: string, onWarning?: (w: WriteWarning) => void): {
    path: string;
};
/** Mark the current text as proposed for owner review. Refused while gaps remain. Not an approval. */
export declare function specPropose(targetDir: string, now?: () => Date, onWarning?: (w: WriteWarning) => void): {
    path: string;
    digest: string;
    changed: boolean;
};
/**
 * Record the owner's approval of exactly the proposed text. The digest the owner passes must equal the digest of the
 * file now, and the file must be PROPOSED: approval of text the owner did not see, or of an edited text, is refused.
 * This binds a decision to content; it does not authenticate who ran the command (same limit as `finalize`).
 */
export declare function specApprove(targetDir: string, digestArg: string, now?: () => Date, onWarning?: (w: WriteWarning) => void): {
    path: string;
    digest: string;
};
export declare function describeGap(g: SpecGap): string;
export { digestOf };
//# sourceMappingURL=store.d.ts.map