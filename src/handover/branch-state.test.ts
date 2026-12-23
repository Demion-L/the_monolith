import { execFileSync } from 'child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { readBranchStates } from './git.js';

describe('readBranchStates', () => {
  let dir: string;
  const git = (...args: string[]) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.invalid', '-c', 'commit.gpgsign=false', ...args], { cwd: dir, stdio: 'ignore' });
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'mono-branches-'));
    git('init', '-q', '-b', 'main');
    git('commit', '-q', '--allow-empty', '-m', 'one');
    git('branch', 'merged');
    git('checkout', '-q', '-b', 'ahead');
    git('commit', '-q', '--allow-empty', '-m', 'two');
  });
  afterAll(() => rmSync(dir, { recursive: true, force: true }));

  it('counts commits not in the base and reports the checked-out worktree as dirty', () => {
    writeFileSync(join(dir, 'new.txt'), 'x');
    const s = readBranchStates(dir, ['ahead', 'merged', 'gone']);
    expect(s.get('ahead')).toEqual({ base: 'main', exists: true, unmerged: 1, uncommitted: true });
    expect(s.get('merged')).toEqual({ base: 'main', exists: true, unmerged: 0, uncommitted: null });
    expect(s.get('gone')).toMatchObject({ exists: false, unmerged: null });
  });
  it('treats an option-like name as a missing branch and a non-repository as unknown', () => {
    expect(readBranchStates(dir, ['--all']).get('--all')).toMatchObject({ exists: false });
    const plain = mkdtempSync(join(tmpdir(), 'mono-plain-'));
    expect(readBranchStates(plain, ['main']).get('main')).toEqual({ base: null, exists: null, unmerged: null, uncommitted: null });
    rmSync(plain, { recursive: true, force: true });
  });
});
