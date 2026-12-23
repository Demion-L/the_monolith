/**
 * Read-only git signals for verification freshness (ACCOUNTABILITY-001).
 *
 * Same safe-git posture as `brief/git-signals.ts` (no pager, no external diff, no lazy fetch, no
 * helper programs, no shell, nothing written). Every failure degrades to "unknown": a missing git,
 * a non-repository or unparseable output is never evidence of anything.
 */

import { execFileSync } from 'child_process';
import { SAFE_CONFIG, SAFE_ENV } from '../brief/git-signals.js';

const TIMEOUT_MS = 10_000;
const MAX_BUFFER = 8 * 1024 * 1024;
const SHA_RE = /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/;

export interface GitView {
  /** False when git is missing, the directory is not a repository, or git failed. */
  available: boolean;
  /** Full HEAD sha; null when unavailable or the repository has no commit yet. */
  head: string | null;
  /** Tracked or untracked changes outside the excluded paths; null when it could not be determined. */
  dirty: boolean | null;
  /** Number of changed entries (bounded by git's output); null when unknown. */
  dirtyEntries: number | null;
}

/** Pathspec magic is needed for `exclude`, so literal-pathspec mode is switched off — the paths are fixed constants, never user input. */
function run(cwd: string, args: string[]): string | null {
  try {
    return execFileSync('git', [...SAFE_CONFIG, ...args], {
      cwd,
      encoding: 'utf8',
      timeout: TIMEOUT_MS,
      maxBuffer: MAX_BUFFER,
      stdio: ['ignore', 'pipe', 'ignore'],
      env: { ...process.env, ...SAFE_ENV, GIT_LITERAL_PATHSPECS: '0' },
    });
  } catch {
    return null;
  }
}

const exclude = (rels: string[]): string[] => rels.map((r) => `:(exclude,literal)${r}`);

/** HEAD and working-tree cleanliness of the repository containing `projectRoot`. */
export function readGitView(projectRoot: string, excludeRels: string[] = []): GitView {
  const inside = run(projectRoot, ['rev-parse', '--is-inside-work-tree']);
  if (inside === null || inside.trim() !== 'true') return { available: false, head: null, dirty: null, dirtyEntries: null };
  const headOut = run(projectRoot, ['rev-parse', '--verify', '-q', 'HEAD']);
  const head = headOut !== null && SHA_RE.test(headOut.trim()) ? headOut.trim() : null;
  const status = run(projectRoot, ['status', '--porcelain=v1', '-z', '--untracked-files=all', '--', '.', ...exclude(excludeRels)]);
  if (status === null) return { available: true, head, dirty: null, dirtyEntries: null };
  const entries = status === '' ? 0 : status.split('\0').filter((e) => e !== '').length;
  return { available: true, head, dirty: entries > 0, dirtyEntries: entries };
}

/**
 * Paths changed between two revisions, outside the excluded paths. `null` when either revision is
 * not a known commit (e.g. a different clone) — the caller must treat that as "cannot tell".
 */
export function changedBetween(projectRoot: string, from: string, to: string, excludeRels: string[] = []): string[] | null {
  if (!SHA_RE.test(from) || !SHA_RE.test(to)) return null;
  if (run(projectRoot, ['cat-file', '-e', `${from}^{commit}`]) === null) return null;
  const out = run(projectRoot, ['diff', '--name-only', '-z', from, to, '--', '.', ...exclude(excludeRels)]);
  if (out === null) return null;
  return out.split('\0').filter((e) => e !== '');
}

export interface BranchState {
  /** The ref the branch is compared with, as of the last fetch; null when the repository has none of the candidates. */
  base: string | null;
  /** False when no local branch of that name exists; null when git could not tell. */
  exists: boolean | null;
  /** Commits on the branch that are not in `base` (a squash or rebase merge still counts them). */
  unmerged: number | null;
  /** Uncommitted changes in the worktree that has this branch checked out; null when no listed worktree has it. */
  uncommitted: boolean | null;
}

const BASE_REFS = ['refs/remotes/origin/main', 'refs/remotes/origin/HEAD', 'refs/heads/main'];

/**
 * Merge state of recorded branches. Read-only. A branch name only ever reaches git behind `refs/heads/`, and git
 * runs only in directories that `git worktree list` of this repository reports, never in a path taken from a record.
 */
export function readBranchStates(projectRoot: string, branches: string[]): Map<string, BranchState> {
  const out = new Map<string, BranchState>();
  if (branches.length === 0) return out;
  const unknown: BranchState = { base: null, exists: null, unmerged: null, uncommitted: null };
  const inside = run(projectRoot, ['rev-parse', '--is-inside-work-tree']);
  if (inside === null || inside.trim() !== 'true') {
    for (const b of branches) out.set(b, unknown);
    return out;
  }
  const verify = (ref: string): boolean => run(projectRoot, ['rev-parse', '--verify', '-q', `${ref}^{commit}`]) !== null;
  const baseRef = BASE_REFS.find(verify) ?? null;
  const base = baseRef === null ? null : baseRef.replace(/^refs\/(remotes|heads)\//, '');
  const worktrees = new Map<string, string>();
  let path: string | null = null;
  for (const line of (run(projectRoot, ['worktree', 'list', '--porcelain']) ?? '').split('\n')) {
    if (line.startsWith('worktree ')) path = line.slice('worktree '.length);
    else if (line.startsWith('branch refs/heads/') && path !== null) worktrees.set(line.slice('branch refs/heads/'.length), path);
  }
  for (const branch of new Set(branches)) {
    const ref = `refs/heads/${branch}`;
    if (!verify(ref)) {
      out.set(branch, { ...unknown, base, exists: false });
      continue;
    }
    const count = baseRef === null ? null : run(projectRoot, ['rev-list', '--count', `${baseRef}..${ref}`]);
    const unmerged = count !== null && /^\d+$/.test(count.trim()) ? Number(count.trim()) : null;
    const dir = worktrees.get(branch);
    const status = dir === undefined ? null : run(dir, ['status', '--porcelain=v1', '-z', '--untracked-files=all']);
    out.set(branch, { base, exists: true, unmerged, uncommitted: status === null ? null : status !== '' });
  }
  return out;
}
