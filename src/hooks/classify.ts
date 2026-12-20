/**
 * Conservative classification of a host tool call (Claude Code PreToolUse) for Managed Execution.
 *
 * This is NOT a shell parser. File tools are classified by name; a Bash command is "read-only" only when it is a
 * single simple command (or a plain `|` pipeline, or a `;` / `&&` chain, of them, each element checked on its own) made of tokens that can be checked by exact comparison
 * against a short allowlist. Anything else — redirections, substitutions, `&&`, `;`, quoting, environment prefixes,
 * unknown programs — is UNCLASSIFIED and, in managed mode, treated as a potential write. False positives merely
 * enrol a Mission earlier; a false negative is never produced for the shapes handled here.
 *
 * Boundary: only calls the host routes through the hook are classified. A write made by a program that a command
 * runs (a build, a test run, an editor) is invisible to this layer; it is why such commands count as unclassified.
 */

import { existsSync, realpathSync } from 'fs';
import { dirname, isAbsolute, relative, resolve } from 'path';
import { parseWorktreeAddArgs } from '../worktree/validate.js';

export type ActionClass =
  /** Modifies (or may modify) the project: requires enrolment in managed mode. */
  | 'implementation'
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
}

const FILE_WRITE_TOOLS = new Set(['Write', 'Edit', 'MultiEdit', 'NotebookEdit']);
const READ_TOOLS = new Set([
  'Read', 'Glob', 'Grep', 'LS', 'WebFetch', 'WebSearch', 'TodoWrite', 'Task', 'Agent', 'ToolSearch', 'AskUserQuestion',
  'EnterPlanMode', 'ExitPlanMode', 'BashOutput', 'KillShell', 'TaskOutput', 'TaskStop', 'NotebookRead', 'ListMcpResourcesTool', 'ReadMcpResourceTool',
]);

/** Programs that cannot modify files when used as `prog args...` without any shell metacharacter. */
const READ_ONLY_PROGRAMS = new Set(['ls', 'cat', 'head', 'tail', 'wc', 'pwd', 'echo', 'grep', 'rg', 'which', 'whoami', 'stat', 'file', 'tree', 'diff', 'basename', 'dirname', 'realpath', 'uname', 'id', 'true', 'false', 'printf', 'test', 'type']);
const READ_ONLY_GIT = new Set(['status', 'log', 'diff', 'show', 'rev-parse', 'ls-files', 'blame', 'describe', 'shortlog', 'rev-list', 'cat-file', 'ls-tree', 'merge-base', 'name-rev']);
/** `git worktree list` only: the one worktree subcommand that cannot change Git metadata. add/remove/move/prune/lock/repair are NOT read-only. */
const WORKTREE_LIST_FLAGS = new Set(['--porcelain', '-v', '--verbose', '-z']);
const FIND_WRITE_FLAGS = new Set(['-delete', '-exec', '-execdir', '-ok', '-okdir', '-fprint', '-fprint0', '-fprintf', '-fls']);
/** Any of these makes a command un-analysable here. Quotes are included on purpose: no quoting rules are re-implemented. */
const META = /[;&<>$`\\\n\r(){}*?~"'!#=]/;

function isReadOnlySimple(tokens: string[]): boolean {
  const [prog, ...rest] = tokens;
  if (prog === undefined) return false;
  if (rest.some((t) => t.startsWith('--output'))) return false;
  // Allowlisted programs that execute or write through their own flags (rg --pre/--hostname-bin run a command, tree -o and file -C write a file).
  if (prog === 'rg' && rest.some((t) => t.startsWith('--pre') || t.startsWith('--hostname-bin'))) return false;
  if (prog === 'tree' && rest.some((t) => t === '-o' || /^-[A-Za-z]*o/.test(t))) return false;
  if (prog === 'file' && rest.some((t) => t === '--compile' || (/^-[A-Za-z]+$/.test(t) && t.includes('C')))) return false;
  if (prog === 'git' && rest[0] === 'worktree') return rest[1] === 'list' && rest.slice(2).every((t) => WORKTREE_LIST_FLAGS.has(t));
  if (prog === 'git') return rest[0] !== undefined && READ_ONLY_GIT.has(rest[0]);
  if (prog === 'find') return !rest.some((t) => FIND_WRITE_FLAGS.has(t));
  return READ_ONLY_PROGRAMS.has(prog);
}

/**
 * MONOLITH subcommands that are "governed": read-only, or writing only through their own contract (operational
 * state with ownership checks, idea records, owner-approved finalization, evidence statements). It is a POSITIVE
 * list on purpose: `evidence run` executes an arbitrary command, and `init`, `update`, `state adopt` rewrite
 * project files, so none of them may bypass enrolment by starting with `monolith`. Anything unknown is not governed.
 */
const GOVERNED_MONOLITH: Record<string, ReadonlySet<string> | true> = {
  mission: true, // operational state only; ownership-checked
  idea: new Set(['add', 'list', 'show']),
  finalize: new Set(['plan', 'apply']), // approval digest gates the writes
  evidence: new Set(['report']), // records a statement; `run` executes a command and is NOT governed
  brief: true,
  validate: true,
  governance: true,
  handover: true,
  hook: new Set(['status', 'print-config']),
  durable: new Set(['list', 'show', 'assess', 'packet', 'verify']),
  // Shared Agent Transport: executor-side operations on operational state only (ownership/lease-checked). Owner and
  // setup/reviewer operations (init, approve, feedback, accept, cancel, serve) are NOT governed, so an agent running them is enrolled.
  transport: new Set(['info', 'publish', 'get', 'list', 'claim', 'heartbeat', 'report', 'reports', 'review']),
  state: new Set(['status']),
  ui: true, // Mission Control is read-only
  // Bootstrap of an independent worktree (IDEA-006): ONLY the exact shape `worktree add <name> [--base <ref>]`, see isGovernedMonolith.
  worktree: new Set(['add']),
};

function isGovernedMonolith(args: string[]): boolean {
  const [sub, op] = args;
  if (sub === undefined || sub === '--version' || sub === '-v' || sub === '--help' || sub === '-h' || sub === 'help') return true;
  const rule = GOVERNED_MONOLITH[sub];
  if (rule === undefined) return false;
  if (sub === 'worktree') return parseWorktreeAddArgs(args.slice(1)) !== null || ((op === '--help' || op === '-h') && args.length === 2);
  if (rule === true) return true;
  // Help only prints usage (it is handled before any state is touched), so it is available for every governed subcommand.
  if ((op === '--help' || op === '-h') && args.length === 2) return true;
  return op !== undefined && rule.has(op);
}

/** One pipeline of simple commands (no `;` / `&&` left in it). A governed `monolith` command may only START the pipeline; the filters after it must be allowlisted read-only. */
function classifyPipeline(c: string): Classification {
  if (META.test(c)) return { action: 'implementation', reason: 'shell syntax this layer does not analyse (conservative)' };
  const segments = c.split('|').map((s) => s.trim());
  if (segments.some((s) => s === '')) return { action: 'implementation', reason: 'unparsable pipeline (conservative)' };
  const programs = segments.map((s) => s.split(/\s+/));
  if (programs[0][0] === 'monolith') {
    if (!isGovernedMonolith(programs[0].slice(1))) {
      return { action: 'implementation', reason: 'MONOLITH subcommand that can modify project files or run arbitrary commands (e.g. init, update, evidence run, state adopt): not governed' };
    }
    return programs.slice(1).every(isReadOnlySimple)
      ? { action: 'governed', reason: 'MONOLITH CLI: governed by its own contracts' }
      : { action: 'implementation', reason: 'a MONOLITH command may only be followed by allowlisted read-only filters (conservative)' };
  }
  if (programs.every(isReadOnlySimple)) return { action: 'read', reason: 'allowlisted read-only command' };
  return { action: 'implementation', reason: `command not on the read-only allowlist (${programs[0][0]?.slice(0, 40) ?? '?'})` };
}

/**
 * `2>&1` as a whole whitespace-delimited token only merges stderr into stdout: it names no file, so it is removed before
 * the metacharacter check. Any other redirection keeps failing that check.
 */
const STDERR_MERGE = /(^|[ \t])2>&1(?=[ \t]|$)/g;

export function classifyBashCommand(command: string): Classification {
  const c = command.trim();
  if (c === '') return { action: 'read', reason: 'empty command' };
  // A chain (`;`, `&&`) is allowed only when EVERY element is, on its own, read-only or governed. There is no quoting here
  // (quotes are metacharacters), so splitting on these separators is exact; a lone `&`, `||` or an empty element stays unclassified.
  const parts = c.replace(STDERR_MERGE, '$1').split(/;|&&/).map((p) => p.trim());
  if (parts.some((p) => p === '')) return { action: 'implementation', reason: 'unparsable command chain (conservative)' };
  const results = parts.map(classifyPipeline);
  const bad = results.find((r) => r.action === 'implementation');
  if (bad !== undefined) return bad;
  return results.some((r) => r.action === 'governed') ? { action: 'governed', reason: 'MONOLITH CLI: governed by its own contracts' } : { action: 'read', reason: 'allowlisted read-only command' };
}

function realpathOfNearestAncestor(p: string): string {
  let cur = p;
  for (let i = 0; i < 64; i++) {
    if (existsSync(cur)) {
      try {
        return resolve(realpathSync(cur), relative(cur, p));
      } catch {
        return p;
      }
    }
    const up = dirname(cur);
    if (up === cur) break;
    cur = up;
  }
  return p;
}

/** True when `target` (resolved against `cwd`) lies inside `worktree`. Symlinks of existing ancestors are resolved. */
export function isInsideWorktree(target: string, cwd: string, worktree: string): boolean {
  const abs = realpathOfNearestAncestor(isAbsolute(target) ? resolve(target) : resolve(cwd, target));
  const rel = relative(worktree, abs);
  return rel === '' || (!rel.startsWith('..') && !isAbsolute(rel));
}

/**
 * Paths named by an OpenAI Codex `apply_patch` envelope (`*** Add File:`, `*** Update File:`, `*** Delete File:`,
 * `*** Move to:`). Null when the text is not a recognisable patch or names no path (the caller then stays conservative).
 */
export function applyPatchPaths(patch: string): string[] | null {
  const paths: string[] = [];
  for (const line of patch.split(/\r?\n/)) {
    const m = /^\*\*\* (?:Add File|Update File|Delete File|Move to): (.+?)\s*$/.exec(line);
    if (m !== null) paths.push(m[1]);
  }
  return /^\*\*\* Begin Patch/m.test(patch) && paths.length > 0 ? paths : null;
}

export function classifyToolUse(toolName: string | undefined, toolInput: unknown, cwd: string, worktree: string): Classification {
  if (typeof toolName !== 'string' || toolName === '') return { action: 'uncontrolled', reason: 'no tool name in the hook input' };
  const input = typeof toolInput === 'object' && toolInput !== null ? (toolInput as Record<string, unknown>) : {};
  if (FILE_WRITE_TOOLS.has(toolName)) {
    const p = input.file_path ?? input.notebook_path;
    if (typeof p !== 'string' || p === '') return { action: 'implementation', reason: `${toolName} without a readable path (conservative)` };
    return isInsideWorktree(p, cwd, worktree)
      ? { action: 'implementation', reason: `${toolName} inside the worktree` }
      : { action: 'external', reason: `${toolName} outside the worktree` };
  }
  if (toolName === 'apply_patch') {
    // Codex's file-editing tool: the patch text is in `tool_input.command` (observed on codex-cli 0.167.2).
    const patch = typeof input.command === 'string' ? input.command : typeof input.input === 'string' ? input.input : undefined;
    const paths = patch === undefined ? null : applyPatchPaths(patch);
    if (paths === null) return { action: 'implementation', reason: 'apply_patch without a readable patch (conservative)' };
    return paths.every((p) => !isInsideWorktree(p, cwd, worktree))
      ? { action: 'external', reason: 'apply_patch entirely outside the worktree' }
      : { action: 'implementation', reason: 'apply_patch touching the worktree' };
  }
  if (toolName === 'Bash') {
    return typeof input.command === 'string' ? classifyBashCommand(input.command) : { action: 'implementation', reason: 'Bash without a readable command (conservative)' };
  }
  if (READ_TOOLS.has(toolName)) return { action: 'read', reason: `${toolName} does not modify the project` };
  return { action: 'uncontrolled', reason: `tool "${toolName.slice(0, 60)}" is not understood by this layer` };
}
