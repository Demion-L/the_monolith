/** IDEA-006 — `monolith worktree add`: real git in isolated repositories, plus the argument shape the hook lets through. */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { addWorktree, mainCheckoutOf } from './index.js';
import { isValidBaseRef, isValidWorktreeName, parseWorktreeAddArgs } from './validate.js';
import { classifyBashCommand } from '../hooks/classify.js';
import { handlePreToolUse, handleSessionEnd } from '../hooks/index.js';
import { listMissions } from '../coordinatorium/mission.js';
import { resolveStateLocation, stateReadTargetOf } from '../coordinatorium/state-location.js';

let base: string;
let repo: string;
const git = (cwd: string, ...a: string[]): string => execFileSync('git', ['-c', 'user.email=t@t', '-c', 'user.name=t', ...a], { cwd, encoding: 'utf8' }).trim();
const write = (dir: string, session: string, file = 'a.ts') => ({ session_id: session, cwd: dir, tool_name: 'Write', tool_input: { file_path: join(dir, file), content: 'x' } });

beforeEach(() => {
  base = realpathSync(mkdtempSync(join(tmpdir(), 'wt-add-')));
  repo = join(base, 'the_monolith');
  mkdirSync(repo);
  git(repo, 'init', '-q', '-b', 'main');
  writeFileSync(join(repo, 'monolith.config.json'), JSON.stringify({ execution: { mode: 'managed' } }));
  git(repo, 'add', '.');
  git(repo, 'commit', '-qm', 'init');
});
afterEach(() => rmSync(base, { recursive: true, force: true }));

describe('argument validation', () => {
  it('accepts plain names and refs only', () => {
    for (const n of ['a', 'idea-006', 'x.y_z', 'A1']) expect(isValidWorktreeName(n)).toBe(true);
    for (const n of ['', '.x', '-x', '../x', 'a/b', 'a b', 'a;b', '$(id)', 'a..b', 'x.lock', 'a'.repeat(65), 'a\nb', "a'b"]) expect(isValidWorktreeName(n)).toBe(false);
    for (const r of ['main', 'release/0.2', 'abc123', 'v1.0.0']) expect(isValidBaseRef(r)).toBe(true);
    for (const r of ['', '-f', '--force', 'a..b', 'a b', 'HEAD~1', 'a^', 'a:b', 'a@{1}', 'a//b', 'a/', 'x.lock']) expect(isValidBaseRef(r)).toBe(false);
  });
  it('parses exactly add <name> [--base <ref>]', () => {
    expect(parseWorktreeAddArgs(['add', 'x'])).toEqual({ name: 'x' });
    expect(parseWorktreeAddArgs(['add', 'x', '--base', 'main'])).toEqual({ name: 'x', base: 'main' });
    for (const a of [['add'], ['remove', 'x'], ['move', 'x'], ['prune'], ['add', 'x', '--force'], ['add', '-f', 'x'], ['add', 'x', 'y'], ['add', 'x', '--base'], ['add', 'x', '--base', '-f'], ['add', 'x', '--base', 'a', 'b']]) {
      expect(parseWorktreeAddArgs(a)).toBeNull();
    }
  });
  it('the hook classifier lets through only that shape', () => {
    expect(classifyBashCommand('monolith worktree add idea-006').action).toBe('governed');
    expect(classifyBashCommand('monolith worktree add idea-006 --base main').action).toBe('governed');
    expect(classifyBashCommand('monolith worktree --help').action).toBe('governed');
    for (const c of ['monolith worktree', 'monolith worktree remove x', 'monolith worktree add ../x', 'monolith worktree add x --force', 'monolith worktree add x; touch y', 'monolith worktree add "x"', 'monolith worktree add x | tee y', 'monolith worktree add $(id)', 'monolith worktree add x > f', 'git worktree remove --force x', 'git worktree add x']) {
      expect(classifyBashCommand(c).action, c).toBe('implementation');
    }
  });
});

describe('addWorktree (real git)', () => {
  it('creates <repo-parent>/worktrees/<name> on a new branch and leaves the invoking checkout untouched', () => {
    const headBefore = git(repo, 'rev-parse', 'HEAD');
    const r = addWorktree(repo, { name: 'idea-006' });
    expect(r).toMatchObject({ ok: true, path: join(base, 'worktrees', 'idea-006'), branch: 'worktree/idea-006' });
    expect(existsSync(join(base, 'worktrees', 'idea-006', 'monolith.config.json'))).toBe(true);
    expect(git(join(base, 'worktrees', 'idea-006'), 'rev-parse', '--abbrev-ref', 'HEAD')).toBe('worktree/idea-006');
    expect(git(repo, 'rev-parse', 'HEAD')).toBe(headBefore);
    expect(git(repo, 'rev-parse', '--abbrev-ref', 'HEAD')).toBe('main');
    expect(git(repo, 'status', '--porcelain')).toBe('');
  });

  it('works from inside a linked worktree and still targets the main checkout parent', () => {
    const linked = join(base, 'linked');
    git(repo, 'worktree', 'add', '-q', '-b', 'other', linked);
    expect(mainCheckoutOf(linked)).toBe(repo);
    const r = addWorktree(linked, { name: 'child' });
    expect(r).toMatchObject({ ok: true, path: join(base, 'worktrees', 'child') });
  });

  it('honours --base', () => {
    git(repo, 'branch', 'rel');
    writeFileSync(join(repo, 'later.txt'), 'x');
    git(repo, 'add', '.');
    git(repo, 'commit', '-qm', 'later');
    const r = addWorktree(repo, { name: 'frombase', base: 'rel' });
    expect(r.ok).toBe(true);
    expect(existsSync(join(base, 'worktrees', 'frombase', 'later.txt'))).toBe(false);
  });

  it('refuses an occupied path, an existing branch, an unknown base, a non-repo, and a symlinked worktrees dir — changing nothing', () => {
    expect(addWorktree(repo, { name: 'one' }).ok).toBe(true);
    expect(addWorktree(repo, { name: 'one' })).toMatchObject({ ok: false });
    git(repo, 'branch', 'worktree/taken');
    expect(addWorktree(repo, { name: 'taken' })).toMatchObject({ ok: false, reason: expect.stringContaining('already exists') });
    expect(addWorktree(repo, { name: 'nob', base: 'nope' })).toMatchObject({ ok: false });
    expect(git(repo, 'branch', '--list', 'worktree/nob')).toBe('');
    expect(addWorktree(base, { name: 'x' })).toMatchObject({ ok: false });

    const elsewhere = join(base, 'elsewhere');
    mkdirSync(elsewhere);
    rmSync(join(base, 'worktrees'), { recursive: true, force: true });
    symlinkSync(elsewhere, join(base, 'worktrees'));
    expect(addWorktree(repo, { name: 'viasym' })).toMatchObject({ ok: false, reason: expect.stringContaining('symlink') });
    expect(existsSync(join(elsewhere, 'viasym'))).toBe(false);
  });
});

describe('end to end with Managed Execution (isolated repository)', () => {
  it('a blocked session bootstraps its own worktree and enrols its own Mission; the original owner and Mission are unchanged', async () => {
    await handlePreToolUse(write(repo, 'live'));
    const target = stateReadTargetOf(resolveStateLocation(repo));
    const before = JSON.stringify(await listMissions(target));
    expect(before).toContain('MIS-0001');

    // the intruder is denied a write in the occupied checkout, but the bootstrap command and diagnostics pass the hook
    const denied = (await handlePreToolUse(write(repo, 'newbie', 'b.ts'))) as { hookSpecificOutput: { permissionDecision: string; permissionDecisionReason: string } };
    expect(denied.hookSpecificOutput.permissionDecision).toBe('deny');
    expect(denied.hookSpecificOutput.permissionDecisionReason).toContain('monolith worktree add');
    const cmd = (command: string) => ({ session_id: 'newbie', cwd: repo, tool_name: 'Bash', tool_input: { command } });
    expect(await handlePreToolUse(cmd('monolith worktree add fresh'))).toBeNull();
    expect(await handlePreToolUse(cmd('git worktree list'))).toBeNull();

    const r = addWorktree(repo, { name: 'fresh' });
    if (!r.ok) throw new Error(r.reason);
    const created = (await handlePreToolUse(write(r.path, 'newbie', 'c.ts'))) as { hookSpecificOutput: { additionalContext: string } };
    expect(created.hookSpecificOutput.additionalContext).toContain('MIS-0002');

    const after = await listMissions(target);
    const original = after.find((m) => m.id === 'MIS-0001');
    expect(original?.owner?.sessionId).toBe('live');
    expect(original?.owner?.worktree).toBe(repo);
    expect(after.find((m) => m.id === 'MIS-0002')?.owner?.worktree).toBe(r.path);
    // the live owner continues unhindered
    expect(await handlePreToolUse(write(repo, 'live', 'd.ts'))).toBeNull();
    await handleSessionEnd({ session_id: 'live', cwd: repo });
    expect(readFileSync(join(repo, 'monolith.config.json'), 'utf8')).toContain('managed');
  });
});

describe('real process (needs `pnpm build`)', () => {
  const cli = join(process.cwd(), 'dist', 'cli', 'index.js');
  const env = (): NodeJS.ProcessEnv => {
    const e: NodeJS.ProcessEnv = { ...process.env };
    delete e.MONOLITH_HOOK_ACTIVE;
    delete e.MONOLITH_SESSION_ID;
    return e;
  };
  const hook = (cwd: string, session: string, tool_name: string, tool_input: object): string =>
    execFileSync(process.execPath, [cli, 'hook', 'pre-tool-use', '--require-managed'], { cwd, input: JSON.stringify({ session_id: session, cwd, tool_name, tool_input }), env: env(), encoding: 'utf8' });

  it('the host command lets the blocked session diagnose and bootstrap; `monolith worktree add` creates the worktree; writes stay denied', () => {
    hook(repo, 'live', 'Write', { file_path: join(repo, 'a.ts'), content: 'x' });
    expect(JSON.parse(hook(repo, 'newbie', 'Write', { file_path: join(repo, 'b.ts'), content: 'x' })).hookSpecificOutput.permissionDecision).toBe('deny');
    for (const command of ['monolith transport --help 2>&1 | head -40', 'type monolith; monolith mission current 2>&1 | head', 'git worktree list', 'monolith worktree add e2e']) {
      expect(hook(repo, 'newbie', 'Bash', { command }).trim(), command).toBe('');
    }
    for (const command of ['git worktree add ../x', 'monolith worktree add ../x', 'git worktree remove --force .']) {
      expect(JSON.parse(hook(repo, 'newbie', 'Bash', { command })).hookSpecificOutput.permissionDecision, command).toBe('deny');
    }
    const out = execFileSync(process.execPath, [cli, 'worktree', 'add', 'e2e'], { cwd: repo, env: env(), encoding: 'utf8' });
    expect(out).toContain(join(base, 'worktrees', 'e2e'));
    expect(git(join(base, 'worktrees', 'e2e'), 'rev-parse', '--abbrev-ref', 'HEAD')).toBe('worktree/e2e');
    // the new session enrols its own Mission through the real hook; the occupied checkout keeps its owner
    const enrolled = hook(join(base, 'worktrees', 'e2e'), 'newbie', 'Write', { file_path: join(base, 'worktrees', 'e2e', 'c.ts'), content: 'x' });
    expect(enrolled).toContain('MIS-0002');
    expect(JSON.parse(hook(repo, 'newbie', 'Write', { file_path: join(repo, 'd.ts'), content: 'x' })).hookSpecificOutput.permissionDecision).toBe('deny');
    expect(hook(repo, 'live', 'Write', { file_path: join(repo, 'e.ts'), content: 'x' }).trim()).toBe('');
    // refusals exit non-zero and change nothing
    expect(() => execFileSync(process.execPath, [cli, 'worktree', 'add', 'e2e'], { cwd: repo, env: env(), stdio: 'pipe' })).toThrow();
    expect(() => execFileSync(process.execPath, [cli, 'worktree', 'remove', 'e2e'], { cwd: repo, env: env(), stdio: 'pipe' })).toThrow();
    expect(existsSync(join(base, 'worktrees', 'e2e'))).toBe(true);
  });
});
