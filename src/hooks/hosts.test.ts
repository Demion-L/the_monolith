/** Multi-agent expansion: Qwen Code and Kiro host boundaries (synthetic payloads built from vendor documentation; NOT a real-agent run). */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { handlePreToolUse, handleSessionEnd, hostOfArgs, runHookCommand, type HookInput } from './index.js';
import { classifyToolUse } from './classify.js';
import { buildExecutionStatus } from './execution-status.js';
import { KIRO_PRETOOL_MATCHER, kiroHooksSnippet, normalizeToolCall, qwenHooksSnippet, renderForHost } from './hosts.js';
import { resolveStateLocation, stateReadTargetOf } from '../coordinatorium/state-location.js';
import { listMissions } from '../coordinatorium/mission.js';

let base: string;
let main: string;
let wtB: string;
const git = (cwd: string, ...a: string[]): void => void execFileSync('git', ['-c', 'user.email=t@t', '-c', 'user.name=t', ...a], { cwd, stdio: 'ignore' });
const missions = async (dir: string) => listMissions(stateReadTargetOf(resolveStateLocation(dir)));
const qwenWrite = (dir: string, file: string, session = 'q1'): HookInput => ({ session_id: session, cwd: dir, hook_event_name: 'PreToolUse', tool_name: 'write_file', tool_input: { file_path: file, content: 'x' } });
const kiroWrite = (dir: string, file: string, session = 'k1'): HookInput => ({ session_id: session, cwd: dir, hook_event_name: 'PreToolUse', tool_name: 'fs_write', tool_input: { command: 'create', path: file, file_text: 'x' } });

beforeEach(() => {
  base = realpathSync(mkdtempSync(join(tmpdir(), 'hosts-')));
  main = join(base, 'main');
  mkdirSync(main);
  git(main, 'init', '-q', '-b', 'main');
  writeFileSync(join(main, 'monolith.config.json'), JSON.stringify({ execution: { mode: 'managed' } }));
  git(main, 'add', '.');
  git(main, 'commit', '-qm', 'init');
  wtB = join(base, 'wt-b');
  git(main, 'worktree', 'add', '-q', '-b', 'feature-b', wtB);
});
afterEach(() => rmSync(base, { recursive: true, force: true }));

describe('tool-name normalisation', () => {
  it('maps Qwen and Kiro tool ids and path fields onto the shared classifier', () => {
    const cls = (h: string, n: string, i: unknown) => { const x = normalizeToolCall(h, n, i); return classifyToolUse(x.name, x.input, main, main).action; };
    expect(cls('qwen-code', 'write_file', { file_path: 'a.ts' })).toBe('implementation');
    expect(cls('qwen-code', 'write_file', { file_path: join(base, 'scratch') })).toBe('external');
    expect(cls('qwen-code', 'run_shell_command', { command: 'ls' })).toBe('read');
    expect(cls('qwen-code', 'run_shell_command', { command: 'npm test' })).toBe('implementation');
    expect(cls('qwen-code', 'read_file', { absolute_path: 'a.ts' })).toBe('read');
    expect(cls('kiro', 'fs_write', { command: 'create', path: 'a.ts' })).toBe('implementation');
    expect(cls('kiro', 'str_replace', { path: join(base, 'x') })).toBe('external');
    expect(cls('kiro', 'execute_bash', { command: 'rm -rf x' })).toBe('implementation');
    expect(cls('kiro', 'fs_read', { operations: [] })).toBe('read');
  });
  it('a write tool without a readable path stays conservative; unknown tools are uncontrolled (documented gap)', () => {
    const x = normalizeToolCall('kiro', 'fs_write', {});
    expect(classifyToolUse(x.name, x.input, main, main).action).toBe('implementation');
    const u = normalizeToolCall('qwen-code', 'mystery_tool', {});
    expect(classifyToolUse(u.name, u.input, main, main).action).toBe('uncontrolled');
  });
  it('every Kiro tool id the PreToolUse matcher fires on is understood (none falls through to uncontrolled)', () => {
    const ids = KIRO_PRETOOL_MATCHER.slice(2, -2).split('|');
    for (const id of ids) {
      const x = normalizeToolCall('kiro', id, { command: 'Remove-Item a', path: 'a.ts' });
      expect(classifyToolUse(x.name, x.input, main, main).action, id).toBe('implementation');
    }
  });
  it('does not touch Claude Code or Codex names', () => {
    expect(normalizeToolCall('claude-code', 'write_file', { path: 'x' })).toEqual({ name: 'write_file', input: { path: 'x' } });
    expect(normalizeToolCall('codex', 'apply_patch', { command: 'p' }).name).toBe('apply_patch');
  });
});

describe('output rendering per host', () => {
  const denyOut = { hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: 'because' } };
  it('Qwen keeps the Claude-shaped JSON on stdout with exit 0', () => {
    expect(renderForHost('qwen-code', 'pre-tool-use', denyOut)).toEqual({ stdout: JSON.stringify(denyOut), exit: 0 });
  });
  it('Kiro denies through exit 2 + stderr, and context goes out as plain text', () => {
    expect(renderForHost('kiro', 'pre-tool-use', denyOut)).toEqual({ stderr: 'because', exit: 2 });
    expect(renderForHost('kiro', 'session-start', { hookSpecificOutput: { hookEventName: 'SessionStart', additionalContext: 'ctx' } })).toEqual({ stdout: 'ctx', exit: 0 });
    expect(renderForHost('kiro', 'stop', { systemMessage: 'note' })).toEqual({ stdout: 'note', exit: 0 });
    expect(renderForHost('kiro', 'pre-tool-use', null)).toEqual({ exit: 0 });
  });
  it('a no-op stays silent', () => {
    expect(renderForHost('qwen-code', 'stop', null)).toEqual({ exit: 0 });
  });
});

describe('Managed Execution through Qwen and Kiro payloads', () => {
  it('enrols a mission owned by the host agent and reuses it', async () => {
    const r = (await handlePreToolUse(qwenWrite(main, 'a.ts'), main, { host: 'qwen-code' })) as { hookSpecificOutput: { additionalContext: string } };
    expect(r.hookSpecificOutput.additionalContext).toContain('MIS-0001');
    expect(await handlePreToolUse(qwenWrite(main, 'b.ts'), main, { host: 'qwen-code' })).toBeNull();
    const ms = await missions(main);
    expect(ms).toHaveLength(1);
    expect(ms[0].owner?.agent).toBe('qwen-code');
  });
  it('another agent in the same worktree never displaces a live owner (CONFLICT deny)', async () => {
    await handlePreToolUse(qwenWrite(main, 'a.ts'), main, { host: 'qwen-code' });
    const r = (await handlePreToolUse(kiroWrite(main, 'b.ts'), main, { host: 'kiro' })) as { hookSpecificOutput: { permissionDecision: string; permissionDecisionReason: string } };
    expect(r.hookSpecificOutput.permissionDecision).toBe('deny');
    expect(r.hookSpecificOutput.permissionDecisionReason).toContain('MIS-0001');
    expect(await missions(main)).toHaveLength(1);
    expect(renderForHost('kiro', 'pre-tool-use', r).exit).toBe(2);
  });
  it('after the owner session ends, the next agent in the same worktree continues the same mission; independent worktrees stay separate', async () => {
    await handlePreToolUse(qwenWrite(main, 'a.ts'), main, { host: 'qwen-code' });
    await handleSessionEnd({ session_id: 'q1', cwd: main }, main, 'qwen-code');
    await handlePreToolUse(kiroWrite(main, 'b.ts'), main, { host: 'kiro' });
    await handlePreToolUse(kiroWrite(wtB, 'c.ts', 'k2'), wtB, { host: 'kiro' });
    const ms = await missions(main);
    const inMain = ms.filter((m) => m.owner?.worktree === main);
    const inB = ms.filter((m) => m.owner?.worktree === wtB);
    expect(inB).toHaveLength(1);
    expect(inB[0].id).not.toBe(inMain[0].id);
    expect(inB[0].owner?.agent).toBe('kiro');
    expect(inMain.length).toBeGreaterThanOrEqual(1);
  });
  it('--require-managed denies a controlled write when the project is not managed; reads still pass', async () => {
    writeFileSync(join(main, 'monolith.config.json'), '{}');
    const d = (await handlePreToolUse(kiroWrite(main, 'a.ts'), main, { host: 'kiro', requireManaged: true })) as { hookSpecificOutput: { permissionDecision: string } };
    expect(d.hookSpecificOutput.permissionDecision).toBe('deny');
    expect(await handlePreToolUse({ session_id: 'k', cwd: main, tool_name: 'fs_read', tool_input: {} }, main, { host: 'kiro', requireManaged: true })).toBeNull();
  });
});

describe('config snippets, install and status', () => {
  it('Qwen snippet parses; PreToolUse only when managed; matcher covers the write tools; exit 2 fail-closed wrapper', () => {
    const plain = JSON.parse(qwenHooksSnippet(false, false)) as { hooks: Record<string, unknown> };
    expect(Object.keys(plain.hooks).sort()).toEqual(['SessionEnd', 'SessionStart', 'Stop']);
    const m = JSON.parse(qwenHooksSnippet(true, true)) as { hooks: { PreToolUse: Array<{ matcher: string; hooks: Array<{ command: string }> }> } };
    expect(new RegExp(m.hooks.PreToolUse[0].matcher).test('write_file')).toBe(true);
    expect(m.hooks.PreToolUse[0].hooks[0].command).toContain('--require-managed --host qwen-code');
    expect(m.hooks.PreToolUse[0].hooks[0].command).toContain('exit 2');
  });
  it('Kiro snippet uses PascalCase triggers and the v1 file shape', () => {
    const k = JSON.parse(kiroHooksSnippet(true, false)) as { version: string; hooks: Array<{ trigger: string; action: { type: string; command: string }; matcher?: string }> };
    expect(k.version).toBe('v1');
    expect(k.hooks.map((h) => h.trigger)).toEqual(['SessionStart', 'Stop', 'SessionEnd', 'PreToolUse']);
    expect(k.hooks[3].matcher).toContain('fs_write');
    expect(k.hooks.every((h) => h.action.command.includes('--host kiro'))).toBe(true);
  });
  it('install creates the file only when absent and never overwrites; status then finds the hook', async () => {
    expect(hostOfArgs(['install', '--host', 'kiro'])).toBe('kiro');
    expect(await runHookCommand(['install', '--host', 'kiro', '--managed'], main)).toBe(0);
    const f = join(main, '.kiro/hooks/monolith.json');
    expect(existsSync(f)).toBe(true);
    writeFileSync(f, 'user content');
    expect(await runHookCommand(['install', '--host', 'kiro', '--managed'], main)).toBe(0);
    expect(readFileSync(f, 'utf8')).toBe('user content');
    writeFileSync(f, kiroHooksSnippet(true, false));
    expect(buildExecutionStatus(main).hook.installation).toBe('found');
    expect(buildExecutionStatus(main).hook.note).toContain('EXPERIMENTAL');
    expect(await runHookCommand(['install', '--host', 'qwen-code', '--managed'], wtB)).toBe(0);
    expect(buildExecutionStatus(wtB).hook.where).toBe('.qwen/settings.json');
  });
  it('install refuses a symlinked config directory', async () => {
    mkdirSync(join(base, 'elsewhere'));
    execFileSync('ln', ['-s', join(base, 'elsewhere'), join(main, '.qwen')]);
    expect(await runHookCommand(['install', '--host', 'qwen-code'], main)).toBe(1);
    expect(existsSync(join(base, 'elsewhere', 'settings.json'))).toBe(false);
  });
});
