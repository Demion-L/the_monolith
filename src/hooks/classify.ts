/**
 * Conservative classification of a host tool call (Claude Code PreToolUse) for Managed Execution.
 *
 * This is NOT a shell parser. File tools are classified by name; a Bash command is "read-only" only when it is a
 * single simple command (or a plain `|` pipeline, or a `;` / `&&` chain, of them, each element checked on its own) made of tokens that can be checked by exact comparison
 * against a short allowlist. Literal quotes are accepted only in a pipeline that starts with `monolith` (mission
 * summaries and reasons are prose; without them no mission could be finished with a summary). Anything else —
 * redirections, substitutions, `||`, `&`, subshells, environment prefixes, unknown programs — is UNCLASSIFIED and, in
 * managed mode, treated as a potential write. False positives merely
 * enrol a Mission earlier; a false negative is never produced for the shapes handled here.
 *
 * Boundary: only calls the host routes through the hook are classified. A write made by a program that a command
 * runs (a build, a test run, an editor) is invisible to this layer; it is why such commands count as unclassified.
 */

import { existsSync, realpathSync } from 'fs';
import { dirname, isAbsolute, relative, resolve } from 'path';
import { fileURLToPath } from 'url';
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
/** Unquoted, any of these makes a command un-analysable here. */
const META = /[<>$`\\\n\r(){}*?~!#=]/;
/** Inside double quotes these still expand (or escape). Inside single quotes nothing does. */
const LIVE_IN_DOUBLE_QUOTES = /[$`\\!]/;

/**
 * Split a command into a chain (`;`, `&&`) of pipelines (`|`) of literal argument vectors — exactly the words the
 * programs would receive — or `null` when anything could be expanded, redirected, backgrounded or otherwise
 * reinterpreted by the shell. `2>&1` as a whole word only merges stderr into stdout and is dropped.
 */
interface Lexed {
  chain: string[][][];
  /** Pipelines (by their segment arrays) that used quoting anywhere. */
  quoted: Set<string[][]>;
}

function lex(command: string): Lexed | null {
  const chain: string[][][] = [[[]]];
  const quotedPipelines = new Set<string[][]>();
  let word: string | null = null;
  const segment = (): string[] => {
    const pipeline = chain[chain.length - 1];
    return pipeline[pipeline.length - 1];
  };
  const endWord = (): void => {
    if (word !== null) segment().push(word);
    word = null;
  };
  for (let i = 0; i < command.length; i++) {
    const c = command[i];
    if (c === ' ' || c === '\t') {
      endWord();
    } else if (c === "'" || c === '"') {
      const end = command.indexOf(c, i + 1);
      if (end < 0) return null;
      const body = command.slice(i + 1, end);
      if (c === '"' && LIVE_IN_DOUBLE_QUOTES.test(body)) return null;
      word = (word ?? '') + body;
      quotedPipelines.add(chain[chain.length - 1]);
      i = end;
    } else if (word === null && command.startsWith('2>&1', i) && (i + 4 === command.length || command[i + 4] === ' ' || command[i + 4] === '\t')) {
      i += 3;
    } else if (c === ';' || (c === '&' && command[i + 1] === '&')) {
      endWord();
      chain.push([[]]);
      if (c === '&') i++;
    } else if (c === '|') {
      if (command[i + 1] === '|') return null;
      endWord();
      chain[chain.length - 1].push([]);
    } else if (c === '&' || META.test(c)) {
      return null;
    } else {
      word = (word ?? '') + c;
    }
  }
  endWord();
  return chain.some((pipeline) => pipeline.some((s) => s.length === 0)) ? null : { chain, quoted: quotedPipelines };
}

/** The CLI of the build this code belongs to: the one `monolith` entry point that is known by identity, not by name. */
const OWN_CLI = resolve(dirname(fileURLToPath(import.meta.url)), '..', 'cli', 'index.js');

const realOrNull = (p: string): string | null => {
  try {
    return realpathSync(p);
  } catch {
    return null;
  }
};

export interface BashContext {
  /** Directory the command starts in; needed to resolve a relative script path. */
  cwd?: string;
  /** Test seam: the CLI treated as this build's own. */
  ownCli?: string;
}

/**
 * The arguments of a MONOLITH invocation: `monolith ...`, or `node <this build's own cli/index.js> ...` (the documented
 * fallback when the shell function is absent). A script that merely has that name or path elsewhere is not one.
 */
function monolithArgs(words: string[], context: BashContext, movedByCd: boolean): string[] | null {
  if (words[0] === 'monolith') return words.slice(1);
  const script = words[1];
  if (words[0] !== 'node' || script === undefined || script.startsWith('-')) return null;
  if (!isAbsolute(script) && (context.cwd === undefined || movedByCd)) return null;
  const actual = realOrNull(isAbsolute(script) ? script : resolve(context.cwd as string, script));
  return actual !== null && actual === realOrNull(context.ownCli ?? OWN_CLI) ? words.slice(2) : null;
}

function isReadOnlySimple(tokens: string[]): boolean {
  const [prog, ...rest] = tokens;
  if (prog === undefined) return false;
  if (rest.some((t) => t.startsWith('--output'))) return false;
  // Changes only the shell's directory; whatever follows in the chain is checked on its own.
  if (prog === 'cd') return rest.length <= 1 && !rest.some((t) => t.startsWith('-'));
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
  state: new Set(['status']), // plus `state lock [--json]`, see isGovernedMonolith; `state lock recover` is the operator's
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
  if (sub === 'state' && op === 'lock') return args.length === 2 || (args.length === 3 && ['--json', '--help', '-h'].includes(args[2]));
  // Help only prints usage (it is handled before any state is touched), so it is available for every governed subcommand.
  if ((op === '--help' || op === '-h') && args.length === 2) return true;
  return op !== undefined && rule.has(op);
}

/** One pipeline of simple commands. A governed `monolith` command may only START the pipeline; the filters after it must be allowlisted read-only. */
function classifyPipeline(segments: string[][], context: BashContext, movedByCd: boolean, quoted: boolean): Classification {
  const [first, ...filters] = segments;
  const args = monolithArgs(first, context, movedByCd);
  // Quoting is for prose arguments of MONOLITH; the worktree bootstrap keeps its exact unquoted shape (IDEA-006).
  if (quoted && (args === null || args[0] === 'worktree')) return { action: 'implementation', reason: 'quoting outside a MONOLITH command is not analysed (conservative)' };
  if (args !== null) {
    if (!isGovernedMonolith(args)) {
      return { action: 'implementation', reason: 'MONOLITH subcommand that can modify project files or run arbitrary commands (e.g. init, update, evidence run, state adopt): not governed' };
    }
    return filters.every(isReadOnlySimple)
      ? { action: 'governed', reason: 'MONOLITH CLI: governed by its own contracts' }
      : { action: 'implementation', reason: 'a MONOLITH command may only be followed by allowlisted read-only filters (conservative)' };
  }
  if (segments.every(isReadOnlySimple)) return { action: 'read', reason: 'allowlisted read-only command' };
  return { action: 'implementation', reason: `command not on the read-only allowlist (${first[0]?.slice(0, 40) ?? '?'})` };
}

export function classifyBashCommand(command: string, context: BashContext = {}): Classification {
  const c = command.trim();
  if (c === '') return { action: 'read', reason: 'empty command' };
  // A chain (`;`, `&&`) is allowed only when EVERY element is, on its own, read-only or governed.
  const lexed = lex(c);
  if (lexed === null) return { action: 'implementation', reason: 'shell syntax this layer does not analyse (conservative)' };
  let movedByCd = false;
  const results: Classification[] = [];
  for (const pipeline of lexed.chain) {
    results.push(classifyPipeline(pipeline, context, movedByCd, lexed.quoted.has(pipeline)));
    movedByCd ||= pipeline.some((s) => s[0] === 'cd');
  }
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
    return typeof input.command === 'string' ? classifyBashCommand(input.command, { cwd }) : { action: 'implementation', reason: 'Bash without a readable command (conservative)' };
  }
  if (READ_TOOLS.has(toolName)) return { action: 'read', reason: `${toolName} does not modify the project` };
  return { action: 'uncontrolled', reason: `tool "${toolName.slice(0, 60)}" is not understood by this layer` };
}
