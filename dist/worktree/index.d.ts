/**
 * `monolith worktree add <name> [--base <ref>]` — the one narrow, documented way for a session that is blocked in an
 * occupied worktree to obtain its OWN independent worktree (IDEA-006).
 *
 * What it does: `git worktree add -b worktree/<name> <repo-parent>/worktrees/<name> <base>` — nothing else.
 * What it never does: touch the invoking checkout, its branch, its files or its Mission; hand off, finish or enrol a
 * Mission (the new session enrols its own at its first write); force anything; remove, move or prune a worktree; use a
 * shell (arguments go to git as an argv array, after strict validation in `validate.ts`); keep any registry of its own
 * (Git's own worktree list is the only record).
 */
import { type WorktreeAddArgs } from './validate.js';
export declare const WORKTREE_USAGE = "Usage: monolith worktree add <name> [--base <ref>]\n\nCreates an independent worktree <repo-parent>/worktrees/<name> on a NEW branch worktree/<name>, started from <ref>\n(default: the HEAD of the checkout you run this in). The current checkout, its branch, files and Mission are not touched,\nand no Mission is handed off. <name>: letters, digits, '.', '_' and '-' only.\n\nThen start your session in the new directory: it is its own execution context and enrols its own Mission at its first\nwrite. Removing the worktree later is a separate, deliberate step (git worktree remove) and is not offered here.";
export type WorktreeAddResult = {
    ok: true;
    path: string;
    branch: string;
    base: string;
} | {
    ok: false;
    reason: string;
};
/** The main checkout of the repository that `cwd` belongs to (the parent of the common `.git` directory), or null. */
export declare function mainCheckoutOf(cwd: string): string | null;
export declare function addWorktree(cwd: string, parsed: WorktreeAddArgs): WorktreeAddResult;
export declare function runWorktreeCommand(args: string[], cwd?: string): Promise<number>;
//# sourceMappingURL=index.d.ts.map