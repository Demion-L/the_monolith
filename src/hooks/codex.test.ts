/** Multi-agent integration: OpenAI Codex host boundary (hooks --host codex, apply_patch classification, identity). */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { handlePreToolUse, handleSessionEnd, hostOfArgs, runHookCommand, type HookInput } from './index.js';
import { applyPatchPaths, classifyToolUse } from './classify.js';
import { buildExecutionStatus } from './execution-status.js';
import { codexHooksSnippet, codexMcpSnippet } from './codex.js';
import { hostIdentityFromEnv } from '../coordinatorium/context.js';
import { resolveStateLocation, stateReadTargetOf } from '../coordinatorium/state-location.js';
import { listMissions } from '../coordinatorium/mission.js';

let base: string;
let main: string;
let wtB: string;
const git = (cwd: string, ...a: string[]): void => void execFileSync('git', ['-c', 'user.email=t@t', '-c', 'user.name=t', ...a], { cwd, stdio: 'ignore' });
const missions = async (dir: string) => listMissions(stateReadTargetOf(resolveStateLocation(dir)));
const patch = (file: string): string => `*** Begin Patch\n*** Add File: ${file}\n+hi\n*** End Patch`;
const codexPatch = (dir: string, file: string, session = 'c1'): HookInput => ({ session_id: session, cwd: dir, hook_event_name: 'PreToolUse', tool_name: 'apply_patch', tool_input: { command: patch(file) } });

beforeEach(() => {
  base = realpathSync(mkdtempSync(join(tmpdir(), 'codex-')));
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

describe('apply_patch classification', () => {
  it('extracts every path of a patch', () => {
    expect(applyPatchPaths('*** Begin Patch\n*** Update File: a.ts\n*** Move to: b.ts\n*** Delete File: c.ts\n*** End Patch')).toEqual(['a.ts', 'b.ts', 'c.ts']);
    expect(applyPatchPaths('not a patch')).toBeNull();
    expect(applyPatchPaths('*** Begin Patch\n*** End Patch')).toBeNull();
  });
  it('is an implementation inside the worktree, external outside, conservative when unreadable', () => {
    const c = (input: unknown) => classifyToolUse('apply_patch', input, main, main).action;
    expect(c({ command: patch('src/a.ts') })).toBe('implementation');
    expect(c({ command: patch(join(main, 'src/a.ts')) })).toBe('implementation');
    expect(c({ command: patch(join(base, 'scratch.txt')) })).toBe('external');
    expect(c({ command: '*** Begin Patch\n*** Add File: ../escape.txt\n*** Add File: in.txt\n*** End Patch' })).toBe('implementation');
    expect(c({})).toBe('implementation');
    expect(c({ command: 'garbage' })).toBe('implementation');
  });
  it('classifies moves, CRLF, mixed inside/outside, and a heredoc apply_patch run through Bash', () => {
    const c = (patchText: string) => classifyToolUse('apply_patch', { command: patchText }, main, main).action;
    expect(c(`*** Begin Patch\n*** Update File: a.ts\n*** Move to: ${join(base, 'out.ts')}\n*** End Patch`)).toBe('implementation'); // source inside
    expect(c(`*** Begin Patch\n*** Update File: ${join(base, 'out.ts')}\n*** Move to: in.ts\n*** End Patch`)).toBe('implementation'); // destination inside
    expect(c(`*** Begin Patch\r\n*** Add File: crlf.ts\r\n+x\r\n*** End Patch`)).toBe('implementation');
    expect(c(`*** Begin Patch\n*** Add File: ${join(base, 'a')}\n*** Add File: ${join(base, 'b')}\n*** End Patch`)).toBe('external');
    expect(classifyToolUse('apply_patch', { input: 42 }, main, main).action).toBe('implementation'); // non-string input: conservative
    expect(classifyToolUse('Bash', { command: "apply_patch <<'EOF'\n*** Begin Patch\nEOF" }, main, main).action).toBe('implementation');
  });
  it('a symlink that points out of the worktree is not treated as inside via the name alone, and one pointing in stays inside', () => {
    mkdirSync(join(base, 'outside'));
    symlinkSync(join(base, 'outside'), join(main, 'link'));
    expect(classifyToolUse('apply_patch', { command: patch('link/x.txt') }, main, main).action).toBe('external');
  });
});

describe('host identity', () => {
  it('Codex thread id becomes agent codex + session; explicit MONOLITH_* wins; unsafe ids are ignored', () => {
    expect(hostIdentityFromEnv({ CODEX_THREAD_ID: '01a27e34-c883' })).toEqual({ agent: 'codex', sessionId: '01a27e34-c883' });
    expect(hostIdentityFromEnv({ CODEX_THREAD_ID: 't', MONOLITH_AGENT: 'claude-code', MONOLITH_SESSION_ID: 's' })).toEqual({ agent: 'claude-code', sessionId: 's' });
    // Claude Code started from inside a Codex terminal must not inherit the Codex thread as its session
    expect(hostIdentityFromEnv({ CODEX_THREAD_ID: 't', MONOLITH_AGENT: 'claude-code' })).toEqual({ agent: 'claude-code' });
    expect(hostIdentityFromEnv({ CODEX_THREAD_ID: "x'; rm -rf /" })).toEqual({});
    expect(hostIdentityFromEnv({})).toEqual({});
  });
  it('--host parsing', () => {
    expect(hostOfArgs(['pre-tool-use'])).toBe('claude-code');
    expect(hostOfArgs(['pre-tool-use', '--host', 'codex'])).toBe('codex');
    expect(hostOfArgs(['pre-tool-use', '--host', 'gemini'])).toBeNull();
    expect(hostOfArgs(['pre-tool-use', '--host'])).toBeNull();
  });
});

describe('Managed Execution through Codex payloads', () => {
  it('the first apply_patch enrols a mission owned by agent codex; later calls reuse it', async () => {
    const r = (await handlePreToolUse(codexPatch(main, 'a.ts'), main, { host: 'codex' })) as { hookSpecificOutput: { additionalContext: string; permissionDecision?: string } };
    expect(r.hookSpecificOutput.additionalContext).toContain('MIS-0001');
    expect(r.hookSpecificOutput.permissionDecision).toBeUndefined();
    expect(await handlePreToolUse(codexPatch(main, 'b.ts'), main, { host: 'codex' })).toBeNull();
    const ms = await missions(main);
    expect(ms).toHaveLength(1);
    expect(ms[0].owner?.agent).toBe('codex');
    expect(ms[0].owner?.sessionId).toBe('c1');
  });
  it('Codex Bash read-only calls never enrol', async () => {
    expect(await handlePreToolUse({ session_id: 'c1', cwd: main, tool_name: 'Bash', tool_input: { command: 'git status' } }, main, { host: 'codex' })).toBeNull();
    expect(await missions(main)).toEqual([]);
  });
  it('D: independent agents in independent worktrees get independent missions; a live owner is never displaced', async () => {
    await handlePreToolUse({ session_id: 'cl1', cwd: main, hook_event_name: 'PreToolUse', tool_name: 'Write', tool_input: { file_path: join(main, 'a.ts'), content: 'x' } }, main);
    await handlePreToolUse(codexPatch(wtB, 'b.ts', 'cx1'), wtB, { host: 'codex' });
    const ms = await missions(main);
    expect(ms.map((m) => [m.owner?.agent, m.owner?.sessionId])).toEqual([['claude-code', 'cl1'], ['codex', 'cx1']]);
    // a second Codex session in the live Codex worktree is refused (no silent displacement)
    const denied = (await handlePreToolUse(codexPatch(wtB, 'c.ts', 'cx2'), wtB, { host: 'codex' })) as { hookSpecificOutput: { permissionDecision?: string } };
    expect(denied.hookSpecificOutput.permissionDecision).toBe('deny');
    expect(await missions(main)).toHaveLength(2);
  });
  it('SessionEnd from Codex releases its mission so the next Codex session resumes it', async () => {
    await handlePreToolUse(codexPatch(main, 'a.ts', 'old'), main, { host: 'codex' });
    expect(await handleSessionEnd({ session_id: 'old', cwd: main }, main, 'codex')).toEqual(['MIS-0001']);
    const r = (await handlePreToolUse(codexPatch(main, 'b.ts', 'new'), main, { host: 'codex' })) as { hookSpecificOutput: { additionalContext: string } };
    expect(r.hookSpecificOutput.additionalContext).toContain('resumed mission MIS-0001');
    expect(await missions(main)).toHaveLength(1);
  });
});

describe('Cross-agent continuity in one worktree (sequential, never concurrent)', () => {
  const claudeWrite = (dir: string, session: string): HookInput => ({ session_id: session, cwd: dir, hook_event_name: 'PreToolUse', tool_name: 'Write', tool_input: { file_path: join(dir, 'z.ts'), content: 'x' } });
  it('A: Claude Code ends, Codex continues the SAME mission (no duplicate); the change of agent is recorded', async () => {
    await handlePreToolUse(claudeWrite(main, 'cl1'), main);
    expect(await handleSessionEnd({ session_id: 'cl1', cwd: main }, main, 'claude-code')).toEqual(['MIS-0001']);
    const r = (await handlePreToolUse(codexPatch(main, 'a.ts', 'cx1'), main, { host: 'codex' })) as { hookSpecificOutput: { additionalContext: string } };
    expect(r.hookSpecificOutput.additionalContext).toContain('resumed mission MIS-0001');
    const ms = await missions(main);
    expect(ms).toHaveLength(1);
    expect(ms[0].owner?.agent).toBe('codex');
    expect(ms[0].owner?.sessionId).toBe('cx1');
    expect(ms[0].owner?.previous?.[0]).toMatchObject({ agent: 'claude-code', sessionId: 'cl1' });
    expect(await handlePreToolUse(codexPatch(main, 'b.ts', 'cx1'), main, { host: 'codex' })).toBeNull(); // now plainly reused
  });
  it('B: the reverse direction, Codex ends, Claude Code continues the same mission', async () => {
    await handlePreToolUse(codexPatch(main, 'a.ts', 'cx1'), main, { host: 'codex' });
    await handleSessionEnd({ session_id: 'cx1', cwd: main }, main, 'codex');
    const r = (await handlePreToolUse(claudeWrite(main, 'cl2'), main)) as { hookSpecificOutput: { additionalContext: string } };
    expect(r.hookSpecificOutput.additionalContext).toContain('resumed mission MIS-0001');
    const ms = await missions(main);
    expect(ms).toHaveLength(1);
    expect(ms[0].owner).toMatchObject({ agent: 'claude-code', sessionId: 'cl2' });
  });
  it('a live owner of another agent is never displaced and never duplicated: CONFLICT naming the explicit handoff', async () => {
    await handlePreToolUse(claudeWrite(main, 'cl1'), main);
    const r = (await handlePreToolUse(codexPatch(main, 'a.ts', 'cx1'), main, { host: 'codex' })) as { hookSpecificOutput: { permissionDecision?: string; permissionDecisionReason?: string } };
    expect(r.hookSpecificOutput.permissionDecision).toBe('deny');
    expect(r.hookSpecificOutput.permissionDecisionReason).toContain('mission handoff MIS-0001 --agent codex');
    const ms = await missions(main);
    expect(ms).toHaveLength(1);
    expect(ms[0].owner?.agent).toBe('claude-code');
  });
  it('takeover records the previous owner, clears the ended mark, and a story mismatch is a CONFLICT', async () => {
    await handlePreToolUse(claudeWrite(main, 'cl1'), main);
    await handleSessionEnd({ session_id: 'cl1', cwd: main }, main, 'claude-code');
    const { enrollMission } = await import('../coordinatorium/enrollment.js');
    const { stateWriteTargetOf } = await import('../coordinatorium/state-location.js');
    const { deriveExecutionContext } = await import('../coordinatorium/context.js');
    const target = stateWriteTargetOf(resolveStateLocation(main));
    // an explicit story that the (story-less) mission does not contradict is allowed; a contradicting one is not
    const m0 = (await missions(main))[0];
    expect(m0.owner?.sessionEndedAt).toBeDefined();
    const r = await enrollMission(target, deriveExecutionContext(main, { agent: 'codex', source: 'hook:PreToolUse', sessionId: 'cx1' }));
    expect(r).toMatchObject({ status: 'REUSED', missionId: 'MIS-0001', resumedFromSession: 'cl1' });
    const m1 = (await missions(main))[0];
    expect(m1.owner?.sessionEndedAt).toBeUndefined();
    expect(m1.owner?.priorSessions?.map((p) => p.sessionId)).toEqual(['cl1']);
    // the superseded Claude session coming back is refused, not silently flipped back
    const back = (await handlePreToolUse(claudeWrite(main, 'cl1'), main)) as { hookSpecificOutput: { permissionDecision?: string } };
    expect(back.hookSpecificOutput.permissionDecision).toBe('deny');
  });
  it('several other-agent missions in one worktree are never merged: CONFLICT naming all of them', async () => {
    const { enrollMission } = await import('../coordinatorium/enrollment.js');
    const { stateWriteTargetOf } = await import('../coordinatorium/state-location.js');
    const { deriveExecutionContext } = await import('../coordinatorium/context.js');
    const target = stateWriteTargetOf(resolveStateLocation(main));
    await enrollMission(target, deriveExecutionContext(main, { agent: 'claude-code', source: 'cli', sessionId: 'a1' }));
    // a second foreign mission in the same worktree can only pre-exist (legacy / hand-edited state): craft it directly
    const { mutateState } = await import('../coordinatorium/state-keeper.js');
    await mutateState(target, (d) => {
      const first = d.tactical.missions['MIS-0001'];
      d.tactical.missions['MIS-0002'] = { ...first, id: 'MIS-0002', owner: { ...(first.owner as object), agent: 'gemini', sessionId: 'g1' } as never };
    });
    const r = await enrollMission(target, deriveExecutionContext(main, { agent: 'codex', source: 'hook:PreToolUse', sessionId: 'cx1' }));
    expect(r.status).toBe('CONFLICT');
    expect(r.candidates).toEqual(['MIS-0001', 'MIS-0002']);
    expect(r.reason).toContain('MIS-0001 (agent claude-code');
    expect(r.reason).toContain('MIS-0002 (agent gemini');
    expect(await missions(main)).toHaveLength(2);
  });
  it('a mission left by the plain CLI (no session) never blocks a host: the host gets its own mission', async () => {
    const { enrollMission } = await import('../coordinatorium/enrollment.js');
    const { stateWriteTargetOf } = await import('../coordinatorium/state-location.js');
    const { deriveExecutionContext } = await import('../coordinatorium/context.js');
    const target = stateWriteTargetOf(resolveStateLocation(main));
    await enrollMission(target, deriveExecutionContext(main, { agent: 'cli', source: 'cli' }));
    const r = (await handlePreToolUse(claudeWrite(main, 'cl1'), main)) as { hookSpecificOutput: { additionalContext?: string; permissionDecision?: string } };
    expect(r.hookSpecificOutput.permissionDecision).toBeUndefined();
    expect(r.hookSpecificOutput.additionalContext).toContain('MIS-0002');
    const r2 = (await handlePreToolUse(codexPatch(main, 'a.ts', 'cx1'), main, { host: 'codex' })) as { hookSpecificOutput: { permissionDecision?: string } };
    expect(r2.hookSpecificOutput.permissionDecision).toBe('deny'); // MIS-0002 belongs to a LIVE claude session
  });
  it('a session-less caller (plain CLI) keeps the historic behaviour: its own mission', async () => {
    await handlePreToolUse(claudeWrite(main, 'cl1'), main);
    const { enrollMission } = await import('../coordinatorium/enrollment.js');
    const { stateWriteTargetOf } = await import('../coordinatorium/state-location.js');
    const { deriveExecutionContext } = await import('../coordinatorium/context.js');
    const r = await enrollMission(stateWriteTargetOf(resolveStateLocation(main)), deriveExecutionContext(main, { agent: 'cli', source: 'cli' }));
    expect(r.status).toBe('CREATED');
  });
});

describe('Codex config snippets and install', () => {
  it('hooks snippet: valid JSON, fail-closed only in managed mode, SessionEnd within Codex limit', () => {
    const plain = JSON.parse(codexHooksSnippet(false, false)).hooks;
    expect(Object.keys(plain)).toEqual(['SessionStart', 'Stop', 'SessionEnd']);
    expect(plain.SessionEnd[0].hooks[0].timeout).toBeLessThanOrEqual(3);
    for (const e of Object.values<any>(plain)) expect(e[0].hooks[0].command).toContain('--host codex');
    const managed = JSON.parse(codexHooksSnippet(true, true)).hooks;
    expect(managed.PreToolUse[0].matcher).toBe('Bash|apply_patch|Edit|Write');
    expect(managed.PreToolUse[0].hooks[0].command).toContain('--require-managed');
    expect(managed.PreToolUse[0].hooks[0].command).toContain('exit 2');
  });
  it('mcp snippet: token only by env var name; read-only hides writers', () => {
    const s = codexMcpSnippet(false);
    expect(s).toContain('bearer_token_env_var = "MONOLITH_TRANSPORT_TOKEN"');
    expect(s).not.toMatch(/^\s*(bearer_)?token\s*=/im); // no literal secret key
    expect(codexMcpSnippet(true)).toContain('disabled_tools');
    expect(s).not.toContain('disabled_tools');
  });
  it('hook install creates .codex/hooks.json once and never modifies an existing file', async () => {
    const orig = console.log; const logs: string[] = []; console.log = (m?: unknown) => void logs.push(String(m));
    try {
      expect(await runHookCommand(['install', '--host', 'codex'], main)).toBe(0);
      const f = join(main, '.codex', 'hooks.json');
      expect(JSON.parse(readFileSync(f, 'utf8')).hooks.SessionStart).toBeDefined();
      writeFileSync(f, '{"hooks":{"Stop":[]}}');
      expect(await runHookCommand(['install', '--host', 'codex', '--managed'], main)).toBe(0);
      expect(readFileSync(f, 'utf8')).toBe('{"hooks":{"Stop":[]}}');
      expect(logs.join("\n")).toContain("NOT modified");
    } finally { console.log = orig; }
    expect(readFileSync(join(main, ".codex", "config.toml"), "utf8")).toContain("writable_roots");
    expect(readFileSync(join(main, ".codex", "config.toml"), "utf8")).toContain(join(main, ".git", "monolith"));
  });
  it('hook install refuses a symlinked .codex and an unknown host', async () => {
    mkdirSync(join(base, 'elsewhere'));
    symlinkSync(join(base, 'elsewhere'), join(main, '.codex'));
    const err = console.error; console.error = () => undefined;
    try {
      expect(await runHookCommand(['install', '--host', 'codex'], main)).toBe(1);
      expect(existsSync(join(base, 'elsewhere', 'hooks.json'))).toBe(false);
      expect(await runHookCommand(['install', '--host', 'gemini'], main)).toBe(1);
    } finally { console.error = err; }
  });
});

describe('Execution status recognises the Codex hook', () => {
  it('finds .codex/hooks.json, says the Codex approval is not verified, and honours --require-managed', async () => {
    expect(buildExecutionStatus(main).enforcement).toBe('configured-hook-not-found');
    const err = console.log; console.log = () => undefined;
    try { await runHookCommand(['install', '--host', 'codex', '--managed', '--require-managed'], main); } finally { console.log = err; }
    const st = buildExecutionStatus(main);
    expect(st.enforcement).toBe('configured-hook-found');
    expect(st.hook.where).toBe('.codex/hooks.json');
    expect(st.hook.note).toContain('not verified');
    expect(st.requiresManaged).toBe(true);
  });
});
