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
  /** A MONOLITH command only the owner may run, in their own terminal: an enrolled Mission does not permit it. */
  operatorOnly?: boolean;
}

/** `state lock recover` removes another process's lock on the operator's word; an agent's word is not that. */
const isOperatorOnly = (args: string[]): boolean => args[0] === 'state' && args[1] === 'lock' && args[2] === 'recover';

/**
 * The same command inside a line this layer cannot analyse, found where a command can start. A guard, not a parser.
 * Only horizontal space follows the separator: `\s*` there rescans every run of newlines from each of them, which is
 * quadratic and can outlast the hook timeout.
 */
const OPERATOR_COMMAND = /(?:^|[;&|(\n]|\b(?:env|nohup|exec|command)\s)[ \t]*(?:monolith|node\s+\S*cli\/index\.js)["']?\s+["']?state["']?\s+["']?lock["']?\s+["']?recover\b/;

/**
 * Analysis walks paths and tokens, partly once per path component. Input beyond these sizes is not analysed (and so
 * needs a Mission): a hook that outlasts the host's timeout refuses nothing.
 */
const MAX_ANALYSED_COMMAND = 64 * 1024;
const MAX_ANALYSED_PATH = 4096;
const MAX_ANALYSED_DEPTH = 64;
const MAX_PATCH_PATHS = 1000;
const isAnalysablePath = (p: string): boolean => p.length <= MAX_ANALYSED_PATH && p.split('/').length <= MAX_ANALYSED_DEPTH;

const FILE_WRITE_TOOLS = new Set(['Write', 'Edit', 'MultiEdit', 'NotebookEdit']);
const READ_TOOLS = new Set([
  'Read', 'Glob', 'Grep', 'LS', 'WebFetch', 'WebSearch', 'TodoWrite', 'Task', 'Agent', 'ToolSearch', 'AskUserQuestion',
  'EnterPlanMode', 'ExitPlanMode', 'BashOutput', 'KillShell', 'TaskOutput', 'TaskStop', 'NotebookRead', 'ListMcpResourcesTool', 'ReadMcpResourceTool',
]);

/** Programs that cannot modify files when used as `prog args...` without any shell metacharacter. */
const READ_ONLY_PROGRAMS = new Set(['ls', 'cat', 'head', 'tail', 'wc', 'pwd', 'echo', 'grep', 'rg', 'which', 'whoami', 'stat', 'file', 'tree', 'diff', 'basename', 'dirname', 'realpath', 'uname', 'id', 'true', 'false', 'printf', 'test', 'type',
  // Process diagnostics: procps `ps` and `pgrep` have no option that writes a file or runs a program.
  'ps', 'pgrep']);
/** Programs some of whose flags write, run a program or move a ref. */
const FLAG_CHECKED = new Set(['find', 'tree', 'file', 'rg', 'git', 'printf', 'test']);
/** `git branch` / `git remote` in their listing forms only: a name, or any other flag, can create, move or delete. */
const BRANCH_LIST_FLAGS = new Set(['-a', '--all', '-r', '--remotes', '-v', '-vv', '--verbose', '--show-current']);
/**
 * `git ls-remote` reads the remote and writes no ref, so it is how to look without `git fetch`. Only the conventional
 * remote names and these flags: a URL or path can select a transport that runs a command, and so does `--upload-pack`.
 */
const LS_REMOTE_WORDS = new Set(['--heads', '--branches', '--tags', '--refs', 'origin', 'upstream']);
const DISCARDED_OUTPUT = ['2>&1', '2>/dev/null', '1>/dev/null', '>/dev/null'];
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
 * reinterpreted by the shell. `2>&1` as a whole word only merges stderr into stdout, and a whole-word redirection into
 * `/dev/null` only discards a stream; both are dropped.
 */
interface Lexed {
  chain: string[][][];
  /** Segments (argument vectors) that used quoting. */
  quoted: Set<string[]>;
}

function lex(command: string): Lexed | null {
  const chain: string[][][] = [[[]]];
  const quotedSegments = new Set<string[]>();
  let word: string | null = null;
  let dropped: string | undefined;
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
      quotedSegments.add(segment());
      i = end;
    } else if (word === null && (dropped = discardedAt(command, i)) !== undefined) {
      i += dropped.length - 1;
    } else if (c === '=' && word !== null && segment()[0] === 'ps') {
      // `ps -o pid=,cmd=`: inside a word `=` expands nothing. Elsewhere it stays unanalysed.
      word += c;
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
  return chain.some((pipeline) => pipeline.some((s) => s.length === 0)) ? null : { chain, quoted: quotedSegments };
}

/** The discarding redirection that starts at `i` and ends at a word boundary, if any. */
function discardedAt(command: string, i: number): string | undefined {
  return DISCARDED_OUTPUT.find((r) => command.startsWith(r, i) && /^(?:$|[ \t;|]|&&)/.test(command.slice(i + r.length, i + r.length + 2)));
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

/** Programs whose quoted arguments are plain data they never evaluate: quoting them hides nothing. */
const QUOTABLE_FILTERS = new Set(['grep', 'head', 'tail', 'wc', 'cat', 'ps', 'pgrep']);

export interface BashContext {
  /** Directory the command starts in; needed to resolve a relative script or `cd` path. */
  cwd?: string;
  /** The governed worktree: `cd` may only lead into it. */
  worktree?: string;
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
  // `printf -v` assigns a shell variable (PATH included) and, like `test -v`, evaluates an array subscript.
  if ((prog === 'printf' || prog === 'test') && rest.some((t) => t.startsWith('-v'))) return false;
  // Where a `cd` may lead is checked by the caller (`cdStaysInside`), which knows the worktree.
  if (prog === 'cd') return true;
  // Flags are compared as literal text, but the shell globs: `[-]delete`, or zsh's `-dele^x`, can turn into a file
  // named like one. `HEAD^` stays readable: `^` matters only where a word starts or a flag is being spelled.
  if (FLAG_CHECKED.has(prog) && rest.some((t) => t.includes('[') || t.startsWith('^') || (t.startsWith('-') && t.includes('^')))) return false;
  // Allowlisted programs that execute or write through their own flags (rg --pre/--hostname-bin run a command, tree -o and file -C write a file).
  if (prog === 'rg' && rest.some((t) => t.startsWith('--pre') || t.startsWith('--hostname-bin'))) return false;
  // `-o` writes the listing to a file; `-R` writes `00Tree.html` files into the directories.
  if (prog === 'tree' && rest.some((t) => /^-[A-Za-z]*[oR]/.test(t))) return false;
  // Long options may be abbreviated (`--comp`), so every `--c…` is taken for `--compile`.
  if (prog === 'file' && rest.some((t) => t.startsWith('--c') || /^-[A-Za-z]*C/.test(t))) return false;
  if (prog === 'git' && rest[0] === 'worktree') return rest[1] === 'list' && rest.slice(2).every((t) => WORKTREE_LIST_FLAGS.has(t));
  if (prog === 'git' && rest[0] === 'branch') return rest.slice(1).every((t) => BRANCH_LIST_FLAGS.has(t));
  if (prog === 'git' && rest[0] === 'remote') return rest.slice(1).every((t) => t === '-v' || t === '--verbose');
  if (prog === 'git' && rest[0] === 'stash') return rest.length === 2 && rest[1] === 'list';
  if (prog === 'git' && rest[0] === 'ls-remote') return rest.slice(1).every((t) => LS_REMOTE_WORDS.has(t));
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

/**
 * `cd` is harmless only while it stays inside the governed worktree: elsewhere an "allowlisted" `git status` runs that
 * repository's own configuration (fsmonitor), and `monolith` would act as that directory's context. A relative path
 * without `./` or `../` could be redirected by CDPATH, so it is not accepted.
 */
function cdStaysInside(words: string[], context: BashContext, moved: boolean): boolean {
  const [, target, ...extra] = words;
  // `[` and `^` are glob syntax: the shell would go somewhere else than the literal path checked here.
  if (target === undefined || extra.length > 0 || target.startsWith('-') || /[\[\]^]/.test(target) || !isAnalysablePath(target) || context.worktree === undefined) return false;
  if (!isAbsolute(target) && (moved || context.cwd === undefined || !/^\.\.?(\/|$)/.test(target))) return false;
  const from = context.cwd ?? context.worktree;
  return isInsideWorktree(target, from, context.worktree) && !entersNestedRepository(resolve(from, target), context.worktree);
}

/** Another repository or worktree below this one (`.claude/worktrees/*`, submodules) has its own context and config. */
function entersNestedRepository(target: string, worktree: string): boolean {
  for (let dir = realpathOfNearestAncestor(target); dir !== worktree && dirname(dir) !== dir; dir = dirname(dir)) {
    if (existsSync(resolve(dir, '.git'))) return true;
  }
  return false;
}

/** One pipeline of simple commands. A governed `monolith` command may only START the pipeline; the filters after it must be allowlisted read-only. */
function classifyPipeline(segments: string[][], context: BashContext, movedByCd: boolean, quoted: Set<string[]>): Classification {
  const [first, ...filters] = segments;
  const args = monolithArgs(first, context, movedByCd);
  // Quoting is for prose arguments of MONOLITH; the worktree bootstrap keeps its exact unquoted shape (IDEA-006).
  const mayQuote = (words: string[]): boolean => {
    if (args?.[0] === 'worktree') return false;
    return (words === first && args !== null) || QUOTABLE_FILTERS.has(words[0]);
  };
  const quotingRefused = segments.some((s) => quoted.has(s) && !mayQuote(s));
  if (quotingRefused) return { action: 'implementation', reason: 'quoting outside a MONOLITH command and plain-data filters is not analysed (conservative)' };
  if (segments.some((s) => s[0] === 'cd' && !cdStaysInside(s, context, movedByCd))) {
    return { action: 'implementation', reason: 'cd out of the worktree, or to a target this layer cannot resolve (conservative)' };
  }
  if (args !== null) {
    if (!isGovernedMonolith(args)) {
      return {
        action: 'implementation',
        reason: 'MONOLITH subcommand that can modify project files or run arbitrary commands (e.g. init, update, evidence run, state adopt): not governed',
        ...(isOperatorOnly(args) ? { operatorOnly: true } : {}),
      };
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
  const operator = OPERATOR_COMMAND.test(c) ? { operatorOnly: true } : {};
  if (c.length > MAX_ANALYSED_COMMAND) return { action: 'implementation', reason: 'command too long to analyse (conservative)', ...operator };
  const lexed = lex(c);
  if (lexed === null) return { action: 'implementation', reason: 'shell syntax this layer does not analyse (conservative)', ...operator };
  let movedByCd = false;
  const results: Classification[] = [];
  for (const pipeline of lexed.chain) {
    results.push(classifyPipeline(pipeline, context, movedByCd, lexed.quoted));
    movedByCd ||= pipeline.some((s) => s[0] === 'cd');
  }
  const bad = results.find((r) => r.action === 'implementation');
  if (bad !== undefined) return { ...bad, ...(results.some((r) => r.operatorOnly === true) ? { operatorOnly: true } : operator) };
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
 * Codex accepts a header line with surrounding Unicode space, so the path must be read from the trimmed line: a header
 * this layer skips drops its file from the verdict. NEL is space to Codex (Rust) but not to `\s`.
 */
const PATCH_LINE_PADDING = /^[\s\u0085]+|(?<![\s\u0085])[\s\u0085]+$/g;

/**
 * Paths named by an OpenAI Codex `apply_patch` envelope (`*** Add File:`, `*** Update File:`, `*** Delete File:`,
 * `*** Move to:`). Null when the text is not a recognisable patch or names no path (the caller then stays conservative).
 */
export function applyPatchPaths(patch: string): string[] | null {
  const paths: string[] = [];
  for (const line of patch.split(/\r?\n/)) {
    const m = /^\*\*\* (?:Add File|Update File|Delete File|Move to): (.+)$/s.exec(line.replace(PATCH_LINE_PADDING, ''));
    if (m !== null) paths.push(m[1]);
  }
  return /^\*\*\* Begin Patch/m.test(patch) && paths.length > 0 ? paths : null;
}

export function classifyToolUse(toolName: string | undefined, toolInput: unknown, cwd: string, worktree: string): Classification {
  if (typeof toolName !== 'string' || toolName === '') return { action: 'uncontrolled', reason: 'no tool name in the hook input' };
  const input = typeof toolInput === 'object' && toolInput !== null ? (toolInput as Record<string, unknown>) : {};
  if (FILE_WRITE_TOOLS.has(toolName)) {
    const p = input.file_path ?? input.notebook_path;
    if (typeof p !== 'string' || p === '' || !isAnalysablePath(p)) return { action: 'implementation', reason: `${toolName} without a readable path (conservative)` };
    return isInsideWorktree(p, cwd, worktree)
      ? { action: 'implementation', reason: `${toolName} inside the worktree` }
      : { action: 'external', reason: `${toolName} outside the worktree` };
  }
  if (toolName === 'apply_patch') {
    // Codex's file-editing tool: the patch text is in `tool_input.command` (observed on codex-cli 0.167.2).
    const patch = typeof input.command === 'string' ? input.command : typeof input.input === 'string' ? input.input : undefined;
    const paths = patch === undefined ? null : applyPatchPaths(patch);
    if (paths !== null && (paths.length > MAX_PATCH_PATHS || !paths.every(isAnalysablePath))) return { action: 'implementation', reason: 'apply_patch too large to analyse (conservative)' };
    if (paths === null) return { action: 'implementation', reason: 'apply_patch without a readable patch (conservative)' };
    return paths.every((p) => !isInsideWorktree(p, cwd, worktree))
      ? { action: 'external', reason: 'apply_patch entirely outside the worktree' }
      : { action: 'implementation', reason: 'apply_patch touching the worktree' };
  }
  if (toolName === 'Bash') {
    return typeof input.command === 'string' ? classifyBashCommand(input.command, { cwd, worktree }) : { action: 'implementation', reason: 'Bash without a readable command (conservative)' };
  }
  if (READ_TOOLS.has(toolName)) return { action: 'read', reason: `${toolName} does not modify the project` };
  return { action: 'uncontrolled', reason: `tool "${toolName.slice(0, 60)}" is not understood by this layer` };
}
