/**
 * IDEA-006 — a new session started in a worktree whose Mission belongs to another LIVE session must still be able to
 * diagnose (read-only commands, help, simple chains) and to bootstrap its own independent worktree, while every write
 * and every un-analysable shell shape stays denied.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { handlePreToolUse, type HookInput } from './index.js';
import { classifyBashCommand } from './classify.js';

let base: string;
let main: string;
const git = (cwd: string, ...a: string[]): void => void execFileSync('git', ['-c', 'user.email=t@t', '-c', 'user.name=t', ...a], { cwd, stdio: 'ignore' });
const bash = (command: string, session = 'intruder'): HookInput => ({ session_id: session, cwd: main, hook_event_name: 'PreToolUse', tool_name: 'Bash', tool_input: { command } });
const isDenied = (r: object | null): boolean => (r as { hookSpecificOutput?: { permissionDecision?: string } } | null)?.hookSpecificOutput?.permissionDecision === 'deny';

beforeEach(async () => {
  base = realpathSync(mkdtempSync(join(tmpdir(), 'idea006-')));
  main = join(base, 'main');
  mkdirSync(main);
  git(main, 'init', '-q', '-b', 'main');
  writeFileSync(join(main, 'monolith.config.json'), JSON.stringify({ execution: { mode: 'managed' } }));
  git(main, 'add', '.');
  git(main, 'commit', '-qm', 'init');
  // a live session owns this worktree's Mission
  await handlePreToolUse({ session_id: 'live', cwd: main, hook_event_name: 'PreToolUse', tool_name: 'Write', tool_input: { file_path: join(main, 'a.ts'), content: 'x' } });
});
afterEach(() => rmSync(base, { recursive: true, force: true }));

describe('IDEA-006: diagnostics for a session that does not own the worktree Mission', () => {
  const allowed = [
    'monolith transport --help',
    'monolith mission current',
    'monolith mission current | head',
    'monolith transport --help 2>&1 | head -40',
    'git worktree list',
    'git worktree list --porcelain',
    'git status',
    'type monolith',
    'type monolith; monolith transport --help 2>&1 | head -40; monolith mission current 2>&1 | head',
    'git status && git worktree list',
  ];
  for (const command of allowed) {
    it(`is not denied: ${command}`, async () => {
      expect(isDenied(await handlePreToolUse(bash(command)))).toBe(false);
    });
  }

  const stillBlocked = [
    'git worktree add ../x',
    'git worktree add -f ../x',
    'git worktree remove ../x',
    'git worktree move a b',
    'git worktree prune',
    'git worktree list > out.txt',
    'git status; rm -rf x',
    'git status && npm test',
    'monolith mission list | tee out.txt',
    'cat x | monolith mission finish MIS-0001',
    'echo hi > out.txt',
    'monolith transport --help $(touch x)',
    'monolith evidence run -- touch x',
    'monolith init --help; touch x',
    'monolith worktree add x; touch y',
    'monolith worktree add $(id)',
    'rg --pre sh x',
    'rg --hostname-bin=x y',
    'ls && rg --pre sh x',
    'monolith brief | rg --pre sh x',
    'tree -o /tmp/x',
    'tree -do /tmp/x',
    'file -C -m /tmp/x',
    'file --compile x',
    'ls\u00a02>&1',
    'ls 2>&1>f',
    'monolith worktree add ../escape',
    'monolith worktree remove x',
  ];
  for (const command of stillBlocked) {
    it(`stays an implementation action: ${command}`, async () => {
      expect(classifyBashCommand(command).action).toBe('implementation');
      expect(isDenied(await handlePreToolUse(bash(command)))).toBe(true);
    });
  }

  it('a write by the intruder session stays denied and the owner keeps the Mission', async () => {
    const r = await handlePreToolUse({ session_id: 'intruder', cwd: main, tool_name: 'Write', tool_input: { file_path: join(main, 'b.ts'), content: 'x' } });
    expect(isDenied(r)).toBe(true);
  });
});
