/** A fresh instance ignores the finalization lock, so a killed `finalize` cannot make recovery evidence dirty. */
import { execFileSync } from 'child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { scaffoldInstance } from './scaffold.js';

const dirs: string[] = [];
afterEach(() => {
  vi.restoreAllMocks();
  while (dirs.length) rmSync(dirs.pop()!, { recursive: true, force: true });
});

describe('init: finalization lock', () => {
  it.each(['.monolith', 'custom-root'])('git ignores a left-behind lock under %s and nothing else', async (root) => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    const dir = mkdtempSync(join(tmpdir(), 'monolith-lockignore-'));
    dirs.push(dir);
    const git = (...a: string[]): string => execFileSync('git', a, { cwd: dir, encoding: 'utf8' });
    git('init', '-q');
    await scaffoldInstance(dir, { projectName: 'p', language: 'typescript', packageManager: 'pnpm', aiTool: 'claude', finalizationProtocol: 'finalize-story', protocols: ['finalize-story'], monolithRoot: root });
    writeFileSync(join(dir, root, 'memory/working/finalize.lock'), 'x');
    writeFileSync(join(dir, root, 'memory/working/finalize.lock.recovery'), 'x');
    writeFileSync(join(dir, root, 'memory/working/other.lock'), 'x');
    const untracked = git('status', '--porcelain', '--untracked-files=all');
    expect(untracked).not.toContain('finalize.lock');
    expect(untracked).toContain('other.lock');
    expect(untracked).toContain(`${root}/memory/working/.gitignore`);
  });
});
