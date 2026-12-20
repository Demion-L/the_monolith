/* eslint-disable no-console */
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

import { execFileSync } from 'node:child_process';
import { existsSync, lstatSync, realpathSync } from 'node:fs';
import { basename, dirname, isAbsolute, join, resolve } from 'node:path';
import { parseWorktreeAddArgs, type WorktreeAddArgs } from './validate.js';

export const WORKTREE_USAGE = `Usage: monolith worktree add <name> [--base <ref>]

Creates an independent worktree <repo-parent>/worktrees/<name> on a NEW branch worktree/<name>, started from <ref>
(default: the HEAD of the checkout you run this in). The current checkout, its branch, files and Mission are not touched,
and no Mission is handed off. <name>: letters, digits, '.', '_' and '-' only.

Then start your session in the new directory: it is its own execution context and enrols its own Mission at its first
write. Removing the worktree later is a separate, deliberate step (git worktree remove) and is not offered here.`;

export type WorktreeAddResult = { ok: true; path: string; branch: string; base: string } | { ok: false; reason: string };

/** The process environment without any inherited GIT_* variable (GIT_DIR, GIT_WORK_TREE, GIT_CONFIG_*, ... could redirect git to another repository). */
function gitEnv(): NodeJS.ProcessEnv {
  const e: NodeJS.ProcessEnv = {};
  for (const [k, v] of Object.entries(process.env)) if (!k.startsWith('GIT_')) e[k] = v;
  e.GIT_TERMINAL_PROMPT = '0';
  return e;
}

function git(cwd: string, args: string[]): string {
  return execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], env: gitEnv() }).trim();
}

function tryGit(cwd: string, args: string[]): string | null {
  try {
    return git(cwd, args);
  } catch {
    return null;
  }
}

/** The main checkout of the repository that `cwd` belongs to (the parent of the common `.git` directory), or null. */
export function mainCheckoutOf(cwd: string): string | null {
  const common = tryGit(cwd, ['rev-parse', '--git-common-dir']);
  if (common === null || common === '') return null;
  const abs = realpathSync(isAbsolute(common) ? common : resolve(cwd, common));
  return basename(abs) === '.git' ? dirname(abs) : null;
}

export function addWorktree(cwd: string, parsed: WorktreeAddArgs): WorktreeAddResult {
  const main = mainCheckoutOf(cwd);
  if (main === null) return { ok: false, reason: 'not inside a Git repository with a regular (non-bare) main checkout; nothing was created' };

  const parent = join(dirname(main), 'worktrees');
  if (existsSync(parent)) {
    let real: string;
    try {
      real = realpathSync(parent);
    } catch {
      return { ok: false, reason: `${parent} cannot be resolved; nothing was created` };
    }
    if (real !== parent || !lstatSync(parent).isDirectory()) return { ok: false, reason: `${parent} is a symlink or not a directory; refusing to create a worktree through it` };
  }
  const path = join(parent, parsed.name);
  if (existsSync(path) || tryLstat(path)) return { ok: false, reason: `the path ${path} already exists; choose another name (nothing was changed)` };

  const branch = `worktree/${parsed.name}`;
  if (tryGit(cwd, ['check-ref-format', `refs/heads/${branch}`]) === null) return { ok: false, reason: `${branch} is not a valid branch name` };
  if (tryGit(cwd, ['show-ref', '--verify', '--quiet', `refs/heads/${branch}`]) !== null) return { ok: false, reason: `branch ${branch} already exists (it may belong to another worktree); choose another name` };

  const sha = tryGit(cwd, ['rev-parse', '--verify', '--quiet', `${parsed.base ?? 'HEAD'}^{commit}`]);
  if (sha === null || !/^[0-9a-f]{40,64}$/.test(sha)) return { ok: false, reason: `base ${parsed.base ?? 'HEAD'} does not name a commit` };

  try {
    git(cwd, ['worktree', 'add', '-b', branch, path, sha]);
  } catch (err) {
    const msg = err instanceof Error ? err.message.split('\n').slice(0, 2).join(' ').slice(0, 300) : 'unknown error';
    return { ok: false, reason: `git refused to create the worktree: ${msg}` };
  }
  return { ok: true, path, branch, base: sha };
}

function tryLstat(p: string): boolean {
  try {
    lstatSync(p);
    return true;
  } catch {
    return false;
  }
}

export async function runWorktreeCommand(args: string[], cwd: string = process.cwd()): Promise<number> {
  if (args.length === 0 || args[0] === '--help' || args[0] === '-h' || args[0] === 'help') {
    console.log(WORKTREE_USAGE);
    return args.length === 0 ? 1 : 0;
  }
  const parsed = parseWorktreeAddArgs(args);
  if (parsed === null) {
    console.error(`Unsupported or invalid arguments. Only \`add <name> [--base <ref>]\` exists; remove, move, prune, lock and force are deliberately not offered.\n\n${WORKTREE_USAGE}`);
    return 1;
  }
  const r = addWorktree(cwd, parsed);
  if (!r.ok) {
    console.error(`monolith worktree add: refused — ${r.reason}.`);
    return 2;
  }
  console.log(`Created independent worktree.\n  path:   ${r.path}\n  branch: ${r.branch}\n  base:   ${r.base}`);
  console.log('\nNext: start your session with this directory as its working directory (e.g. `cd` there and launch the agent, or switch the host into it).');
  console.log('Its first controlled write enrols its OWN Mission. The Mission, branch and files of the checkout you ran this from are unchanged, and nothing was handed off.');
  return 0;
}
