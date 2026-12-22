/**
 * Conservative classification of a host tool call (Claude Code PreToolUse) for Managed Execution.
 *
 * This is NOT a shell parser. File tools are classified by name; a Bash command is "read-only" only when it is a
 * single simple command (or a plain `|` pipeline, or a `;` / `&&` chain, of them, each element checked on its own) made of tokens that can be checked by exact comparison
 * against a short allowlist. Literal quotes are accepted only in the arguments of `monolith` itself (mission summaries
 * and reasons are prose; without them no mission could be finished with a summary) and in a few filters behind it that
 * never evaluate their arguments. `printf` and `test` do: a quoted `a[$(cmd)]` is run by the shell. Anything else —
 * redirections (other than discarding a stream into `/dev/null`), substitutions, `||`, `&`, subshells, environment prefixes, unknown programs — is UNCLASSIFIED and, in
 * managed mode, treated as a potential write. False positives merely
 * enrol a Mission earlier; a false negative is never produced for the shapes handled here.
 *
 * Boundary: only calls the host routes through the hook are classified. A write made by a program that a command
 * runs (a build, a test run, an editor) is invisible to this layer; it is why such commands count as unclassified.
 */
export type ActionClass = 
/** Modifies (or may modify) the project: requires enrolment in managed mode. */
'implementation'
/** Known not to modify the project. */
 | 'read'
/** A file tool aimed outside the worktree (scratch, home): not a project modification. */
 | 'external'
/** MONOLITH's own CLI: governed by its own contracts (mission/evidence/finalize approvals). */
 | 'governed'
/** A tool this layer does not understand (e.g. MCP tools). Not controlled; not claimed to be covered. */
 | 'uncontrolled';
export interface Classification {
    action: ActionClass;
    reason: string;
    /** A MONOLITH command only the owner may run, in their own terminal: an enrolled Mission does not permit it. */
    operatorOnly?: boolean;
}
export interface BashContext {
    /** Directory the command starts in; needed to resolve a relative script or `cd` path. */
    cwd?: string;
    /** The governed worktree: `cd` may only lead into it. */
    worktree?: string;
    /** Test seam: the CLI treated as this build's own. */
    ownCli?: string;
}
export declare function classifyBashCommand(command: string, context?: BashContext): Classification;
/** True when `target` (resolved against `cwd`) lies inside `worktree`. Symlinks of existing ancestors are resolved. */
export declare function isInsideWorktree(target: string, cwd: string, worktree: string): boolean;
/**
 * Paths named by an OpenAI Codex `apply_patch` envelope (`*** Add File:`, `*** Update File:`, `*** Delete File:`,
 * `*** Move to:`). Null when the text is not a recognisable patch or names no path (the caller then stays conservative).
 */
export declare function applyPatchPaths(patch: string): string[] | null;
export declare function classifyToolUse(toolName: string | undefined, toolInput: unknown, cwd: string, worktree: string): Classification;
//# sourceMappingURL=classify.d.ts.map