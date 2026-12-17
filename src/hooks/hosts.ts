/* eslint-disable no-console */
/**
 * Qwen Code and Kiro CLI host boundaries (EXPERIMENTAL: built from the vendors' documentation, never run against the real
 * agent in this repository's environment — Qwen Code is not installed, kiro-cli 1.22.0 is installed but not logged in).
 * Everything else (context, Missions, ownership, evidence) is host-neutral Core reached through `monolith hook ... --host <name>`.
 *
 * Documented facts relied on (sources in docs/reference/supported-agents.md); each is UNVERIFIED against a live run:
 *   Qwen Code  - `.qwen/settings.json` `hooks.<Event>[{matcher,hooks:[{type:"command",command,timeout(s)}]}]`; payload has
 *                session_id, cwd, hook_event_name, tool_name, tool_input; deny = exit 2 (stderr to the model) or
 *                `{hookSpecificOutput:{hookEventName,permissionDecision:"deny",permissionDecisionReason}}`; project hooks need approval.
 *   Kiro CLI   - `.kiro/hooks/<id>.json` `{version:"v1",hooks:[{name,trigger,matcher,action:{type:"command",command},timeout(s)}]}`;
 *                stdin carries hook_event_name, cwd, session_id (+ tool_name, tool_input for tool events); exit 0 stdout is added to the
 *                agent context as PLAIN TEXT; any other exit code on PreToolUse blocks (stderr goes to the agent); SessionEnd is CLI V3 only.
 * The hook files below are written only when absent; MONOLITH never edits a user's existing settings.
 */

import { existsSync, lstatSync, mkdirSync, writeFileSync } from 'fs';
import { join } from 'path';
import { resolveWorktreeRoot } from '../coordinatorium/context.js';

export type NonClaudeHost = 'qwen-code' | 'kiro';

/** Host tool ids -> the names the shared classifier understands (Claude Code names). Unknown ids stay unchanged (=> "uncontrolled"). */
const QWEN_TOOLS: Record<string, string> = {
  run_shell_command: 'Bash', write_file: 'Write', edit: 'Edit', replace: 'Edit',
  read_file: 'Read', grep_search: 'Grep', glob: 'Glob', list_directory: 'LS',
};
const KIRO_TOOLS: Record<string, string> = {
  execute_bash: 'Bash', execute_pwsh: 'Bash', shell: 'Bash', execute_cmd: 'Bash', fs_write: 'Write', fs_append: 'Write', str_replace: 'Edit', delete_file: 'Edit',
  read_file: 'Read', fs_read: 'Read', list_directory: 'LS', file_search: 'Glob', grep_search: 'Grep', grep: 'Grep', glob: 'Glob',
};

/** Rewrites a host tool call into the shape `classifyToolUse` expects (name + `file_path`/`command`). Never invents a path. */
export function normalizeToolCall(host: string, name: string | undefined, input: unknown): { name: string | undefined; input: unknown } {
  if (name === undefined || (host !== 'qwen-code' && host !== 'kiro')) return { name, input };
  const mapped = (host === 'kiro' ? KIRO_TOOLS : QWEN_TOOLS)[name] ?? name;
  const obj = typeof input === 'object' && input !== null ? (input as Record<string, unknown>) : {};
  if (mapped === 'Bash') return { name: mapped, input: obj };
  if ((mapped === 'Write' || mapped === 'Edit') && typeof obj.file_path !== 'string') {
    const p = typeof obj.path === 'string' ? obj.path : typeof obj.absolute_path === 'string' ? obj.absolute_path : undefined;
    return { name: mapped, input: p === undefined ? obj : { ...obj, file_path: p } };
  }
  return { name: mapped, input: obj };
}

/** How a handler result is delivered to the host. JSON for Claude/Codex/Qwen; plain text + exit codes for Kiro. */
export interface Rendered { stdout?: string; stderr?: string; exit: number }

type Out = { hookSpecificOutput?: { permissionDecision?: string; permissionDecisionReason?: string; additionalContext?: string }; systemMessage?: string };

export function renderForHost(host: string, event: 'session-start' | 'pre-tool-use' | 'stop', out: object | null): Rendered {
  if (out === null) return { exit: 0 };
  if (host !== 'kiro') return { stdout: JSON.stringify(out), exit: 0 };
  const o = out as Out;
  const h = o.hookSpecificOutput;
  if (event === 'pre-tool-use' && h?.permissionDecision === 'deny') return { stderr: h.permissionDecisionReason ?? 'MONOLITH Managed Execution denied this call.', exit: 2 };
  const text = [h?.additionalContext, o.systemMessage].filter((s): s is string => typeof s === 'string' && s !== '').join('\n');
  return text === '' ? { exit: 0 } : { stdout: text, exit: 0 };
}

const cmd = (sub: string, host: NonClaudeHost, extra = ''): string => `command -v monolith >/dev/null 2>&1 && monolith hook ${sub} --host ${host}${extra} || true`;
const strictCmd = (host: NonClaudeHost, requireManaged: boolean): string =>
  "command -v monolith >/dev/null 2>&1 || { echo 'MONOLITH Managed Execution: the monolith CLI was not found, so this write cannot be enrolled in a mission. Install it or remove this hook.' >&2; exit 2; }; " +
  `monolith hook pre-tool-use${requireManaged ? ' --require-managed' : ''} --host ${host} || { echo 'MONOLITH Managed Execution: the hook failed; this write was blocked.' >&2; exit 2; }`;

/** `.qwen/settings.json` content (hooks only). Qwen runs project hooks only after approval / folder trust: not written by MONOLITH. */
export function qwenHooksSnippet(managed: boolean, requireManaged: boolean): string {
  const hooks: Record<string, unknown> = {
    SessionStart: [{ hooks: [{ type: 'command', command: cmd('session-start', 'qwen-code'), timeout: 20 }] }],
    Stop: [{ hooks: [{ type: 'command', command: cmd('stop', 'qwen-code'), timeout: 20 }] }],
    SessionEnd: [{ hooks: [{ type: 'command', command: cmd('session-end', 'qwen-code'), timeout: 5 }] }],
  };
  if (managed) hooks.PreToolUse = [{ matcher: 'run_shell_command|write_file|edit|replace', hooks: [{ type: 'command', command: strictCmd('qwen-code', requireManaged), timeout: 30 }] }];
  return JSON.stringify({ hooks }, null, 2) + '\n';
}

/** `.kiro/hooks/monolith.json` content (standalone hook file, CLI V3 / IDE format). */
export const KIRO_PRETOOL_MATCHER = '^(execute_bash|execute_pwsh|shell|execute_cmd|fs_write|fs_append|str_replace|delete_file)$';

export function kiroHooksSnippet(managed: boolean, requireManaged: boolean): string {
  const h = (name: string, trigger: string, command: string, timeout: number, matcher?: string): object =>
    ({ name, trigger, ...(matcher !== undefined ? { matcher } : {}), action: { type: 'command', command }, timeout });
  const hooks: object[] = [
    h('monolith-session-start', 'SessionStart', cmd('session-start', 'kiro'), 20),
    h('monolith-stop', 'Stop', cmd('stop', 'kiro'), 20),
    h('monolith-session-end', 'SessionEnd', cmd('session-end', 'kiro'), 5),
  ];
  if (managed) hooks.push(h('monolith-managed-execution', 'PreToolUse', strictCmd('kiro', requireManaged), 30, KIRO_PRETOOL_MATCHER));
  return JSON.stringify({ version: 'v1', hooks }, null, 2) + '\n';
}

export const QWEN_NOTE =
  '# EXPERIMENTAL / UNVERIFIED: built from Qwen Code documentation, not run against a real Qwen Code. Qwen Code runs project hooks only after approval/folder trust (approvals live in ~/.qwen); MONOLITH writes neither. ' +
  'Qwen Code reads QWEN.md (AGENTS.md is not documented as read): point QWEN.md at AGENTS.md. Its shell does not export MONOLITH_SESSION_ID, so for `monolith mission handoff` pass --agent and --session explicitly.';
export const KIRO_NOTE =
  '# EXPERIMENTAL / UNVERIFIED: built from Kiro documentation, not run against a real Kiro (kiro-cli must be logged in; the verification environment was not). Needs Kiro CLI V3 (`--v3`) for SessionEnd and PreToolUse in headless runs; the workspace must be trusted. ' +
  'Kiro auto-loads AGENTS.md. Its shell does not export MONOLITH_SESSION_ID, so for `monolith mission handoff` pass --agent and --session explicitly.';

/** `monolith hook install --host qwen-code|kiro [--managed [--require-managed]]`: creates the file only when absent, never edits an existing one. */
export function runHostInstall(args: string[], cwd: string, host: NonClaudeHost): number {
  const managed = args.includes('--managed');
  const req = managed && args.includes('--require-managed');
  const root = resolveWorktreeRoot(cwd);
  const [dirRel, fileRel, body, note] = host === 'qwen-code'
    ? ['.qwen', 'settings.json', qwenHooksSnippet(managed, req), QWEN_NOTE]
    : ['.kiro/hooks', 'monolith.json', kiroHooksSnippet(managed, req), KIRO_NOTE];
  const dir = join(root, dirRel);
  const file = join(dir, fileRel);
  try {
    for (const p of host === 'kiro' ? [join(root, '.kiro'), dir] : [dir]) {
      const st = lstatSync(p, { throwIfNoEntry: false });
      if (st !== undefined && (st.isSymbolicLink() || !st.isDirectory())) throw new Error(`${p} is not a plain directory`);
    }
    mkdirSync(dir, { recursive: true });
    if (existsSync(file) || lstatSync(file, { throwIfNoEntry: false }) !== undefined) {
      console.log(`${file} already exists and was NOT modified, so the MONOLITH hooks are NOT installed unless it already contains them (\`monolith hook status\` shows whether the PreToolUse hook is found). Merge this by hand:\n${body}`);
    } else {
      writeFileSync(file, body, { flag: 'wx' });
      console.log(`Created ${file} (${managed ? 'managed: SessionStart, Stop, SessionEnd + PreToolUse' : 'SessionStart, Stop, SessionEnd'}). Remove the file to undo.`);
    }
  } catch (err) {
    console.error(`Could not install ${dirRel}/${fileRel}: ${err instanceof Error ? err.message : String(err)}. Nothing was changed; use \`monolith hook print-config --host ${host}\`.`);
    return 1;
  }
  if (managed) console.log('Managed Execution also needs "execution": { "mode": "managed" } in monolith.config.json.');
  console.log(note);
  return 0;
}
