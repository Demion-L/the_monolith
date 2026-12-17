/**
 * What MONOLITH can honestly say about Managed Execution for a project (read-only, host-neutral inputs).
 *
 * It never claims that enforcement "works": it reports the configured mode and whether the project's own Claude Code
 * settings contain the PreToolUse hook. User-level (global) settings are NOT inspected, so a missing project hook is
 * reported as "not found in project settings", never as proof that no hook exists anywhere.
 */

import { readProjectFile } from '../root/index.js';
import { readExecutionConfig, type ExecutionConfig } from '../coordinatorium/execution-config.js';

export type HookInstallation = 'found' | 'not-found' | 'unreadable' | 'not-applicable';

export interface ExecutionStatus {
  config: ExecutionConfig;
  hook: { installation: HookInstallation; where: string | null; note: string };
  /** One-line honest summary for humans. */
  enforcement: 'inactive-off' | 'configured-hook-found' | 'configured-hook-not-found' | 'config-problem';
  summary: string;
  /** The project hook carries `--require-managed`: the owner declared managed mode mandatory. */
  requiresManaged: boolean;
}

const SETTINGS_FILES = ['.claude/settings.json', '.claude/settings.local.json', '.codex/hooks.json', '.qwen/settings.json', '.kiro/hooks/monolith.json'];
const KIRO_HOOKS_FILE = '.kiro/hooks/monolith.json';
/** Codex runs a project hook only after the owner reviewed it in `/hooks`; that approval lives in the user's config and is NOT checked here. */
const CODEX_HOOKS_FILE = '.codex/hooks.json';
const HOOK_MARK = 'monolith hook pre-tool-use';
const REQUIRE_MARK = 'monolith hook pre-tool-use --require-managed';

function settingsHasHook(text: string, mark: string = HOOK_MARK): boolean | null {
  try {
    const raw: unknown = JSON.parse(text);
    // Kiro standalone hook file: { version, hooks: [ { trigger: "PreToolUse", action: { command } } ] }
    if (typeof raw === 'object' && raw !== null && Array.isArray((raw as { hooks?: unknown }).hooks)) {
      return ((raw as { hooks: Array<{ trigger?: unknown; action?: { command?: unknown } }> }).hooks).some((h) => h?.trigger === 'PreToolUse' && typeof h.action?.command === 'string' && h.action.command.includes(mark));
    }
    const parsed = raw as { hooks?: { PreToolUse?: Array<{ hooks?: Array<{ command?: unknown }> }> } };
    const groups = parsed.hooks?.PreToolUse;
    if (!Array.isArray(groups)) return false;
    return groups.some((g) => Array.isArray(g?.hooks) && g.hooks.some((h) => typeof h?.command === 'string' && h.command.includes(mark)));
  } catch {
    return null;
  }
}

export function findPreToolUseHook(projectRoot: string): ExecutionStatus['hook'] {
  let unreadable = false;
  for (const rel of SETTINGS_FILES) {
    const r = readProjectFile(projectRoot, rel, { allowEmpty: true });
    if (!r.ok) {
      if (r.code !== 'FILE_MISSING') unreadable = true;
      continue;
    }
    const has = settingsHasHook('content' in r ? r.content : '');
    if (has === null) unreadable = true;
    else if (has) return { installation: 'found', where: rel, note: rel === KIRO_HOOKS_FILE ? `PreToolUse hook found in ${rel} (EXPERIMENTAL: Kiro CLI V3 behaviour was not verified against a real agent; the workspace must be trusted)` : rel === '.qwen/settings.json' ? `PreToolUse hook found in ${rel} (EXPERIMENTAL: Qwen Code behaviour was not verified against a real agent; it runs project hooks only after approval)` : rel === CODEX_HOOKS_FILE ? `PreToolUse hook found in ${rel} (Codex runs it only after the owner approved it in /hooks and trusted the project; that approval is not verified here)` : `PreToolUse hook found in ${rel}` };
  }
  return unreadable
    ? { installation: 'unreadable', where: null, note: 'a project Claude Code settings file could not be read; the hook cannot be confirmed' }
    : { installation: 'not-found', where: null, note: 'no PreToolUse hook found in .claude/settings.json, .claude/settings.local.json or .codex/hooks.json, .qwen/settings.json, .kiro/hooks/monolith.json (user-level settings are not inspected)' };
}

function projectRequiresManaged(projectRoot: string): boolean {
  for (const rel of SETTINGS_FILES) {
    const r = readProjectFile(projectRoot, rel, { allowEmpty: true });
    if (r.ok && settingsHasHook('content' in r ? r.content : '', REQUIRE_MARK) === true) return true;
  }
  return false;
}

export function buildExecutionStatus(projectRoot: string): ExecutionStatus {
  const config = readExecutionConfig(projectRoot);
  const requiresManaged = projectRequiresManaged(projectRoot);
  const base = buildBase(projectRoot, config);
  if (requiresManaged && config.mode !== 'managed') {
    return { ...base, enforcement: 'config-problem', requiresManaged, summary: `Managed Execution is REQUIRED by the project hook (--require-managed) but the configuration does not say "managed" (${config.status === 'unreadable' ? 'monolith.config.json is unreadable or invalid JSON' : config.status === 'invalid' ? 'an invalid execution value' : `mode: ${config.mode}`}); controlled implementation is DENIED until monolith.config.json is fixed.` };
  }
  return { ...base, requiresManaged };
}

function buildBase(projectRoot: string, config: ExecutionConfig): Omit<ExecutionStatus, 'requiresManaged'> {
  if (config.status !== 'ok' && config.mode === 'managed') {
    return { config, hook: findPreToolUseHook(projectRoot), enforcement: 'config-problem', summary: `Managed Execution is declared but the configuration has a problem (${config.detail}); the hook still enforces with onEnrollmentFailure "deny". Fix monolith.config.json.` };
  }
  if (config.status !== 'ok') {
    return { config, hook: { installation: 'not-applicable', where: null, note: 'not checked' }, enforcement: 'config-problem', summary: `Execution mode could not be determined (${config.detail}); NOT managed until the configuration is fixed.` };
  }
  if (config.mode === 'off') {
    return { config, hook: { installation: 'not-applicable', where: null, note: 'managed mode is off' }, enforcement: 'inactive-off', summary: 'Managed Execution: off (no enrolment is required; missions are registered manually).' };
  }
  const hook = findPreToolUseHook(projectRoot);
  if (hook.installation === 'found') {
    return { config, hook, enforcement: 'configured-hook-found', summary: `Managed Execution: configured (on enrolment failure: ${config.onEnrollmentFailure}); ${hook.note}. Covers only the file tools and Bash calls the host routes through the hook.` };
  }
  return { config, hook, enforcement: 'configured-hook-not-found', summary: `Managed Execution is configured but ENFORCEMENT IS NOT CONFIRMED: ${hook.note}. Without the hook nothing enrols or blocks anything. Generate it with \`monolith hook print-config --managed\` (Claude Code) \`monolith hook install --host codex --managed\` (Codex), or \`monolith hook install --host qwen-code|kiro --managed\` (experimental).` };
}
