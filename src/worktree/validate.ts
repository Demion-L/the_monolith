/**
 * Pure argument checks for `monolith worktree add` (IDEA-006). No I/O, no git: shared by the CLI and by the
 * Managed Execution hook classifier, which must be able to recognise the one bootstrap shape it lets through
 * without enrolment. Anything that does not match exactly is NOT the bootstrap shape.
 */

/** A worktree name: one path segment, letters/digits/dot/underscore/dash, no leading dash or dot, no `..`, not `.lock`-suffixed. */
export const WORKTREE_NAME_RE = /^[A-Za-z0-9][A-Za-z0-9_-]*(?:\.[A-Za-z0-9_-]+)*$/;
/** A base ref: a plain branch/tag/sha-like token (no leading dash, no `..`, no revision operators or shell characters). */
export const BASE_REF_RE = /^[A-Za-z0-9][A-Za-z0-9_./-]*$/;

export function isValidWorktreeName(name: string): boolean {
  return name.length <= 64 && WORKTREE_NAME_RE.test(name) && !name.endsWith('.lock');
}

export function isValidBaseRef(ref: string): boolean {
  return ref.length <= 128 && BASE_REF_RE.test(ref) && !ref.includes('..') && !ref.includes('//') && !ref.endsWith('/') && !ref.endsWith('.lock');
}

export interface WorktreeAddArgs {
  name: string;
  base?: string;
}

/** Parses `add <name> [--base <ref>]` (tokens after `monolith worktree`). Null when the shape is anything else. */
export function parseWorktreeAddArgs(tokens: string[]): WorktreeAddArgs | null {
  const [op, name, ...rest] = tokens;
  if (op !== 'add' || name === undefined || !isValidWorktreeName(name)) return null;
  if (rest.length === 0) return { name };
  if (rest.length === 2 && rest[0] === '--base' && isValidBaseRef(rest[1])) return { name, base: rest[1] };
  return null;
}
