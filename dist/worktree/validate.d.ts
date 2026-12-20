/**
 * Pure argument checks for `monolith worktree add` (IDEA-006). No I/O, no git: shared by the CLI and by the
 * Managed Execution hook classifier, which must be able to recognise the one bootstrap shape it lets through
 * without enrolment. Anything that does not match exactly is NOT the bootstrap shape.
 */
/** A worktree name: one path segment, letters/digits/dot/underscore/dash, no leading dash or dot, no `..`, not `.lock`-suffixed. */
export declare const WORKTREE_NAME_RE: RegExp;
/** A base ref: a plain branch/tag/sha-like token (no leading dash, no `..`, no revision operators or shell characters). */
export declare const BASE_REF_RE: RegExp;
export declare function isValidWorktreeName(name: string): boolean;
export declare function isValidBaseRef(ref: string): boolean;
export interface WorktreeAddArgs {
    name: string;
    base?: string;
}
/** Parses `add <name> [--base <ref>]` (tokens after `monolith worktree`). Null when the shape is anything else. */
export declare function parseWorktreeAddArgs(tokens: string[]): WorktreeAddArgs | null;
//# sourceMappingURL=validate.d.ts.map