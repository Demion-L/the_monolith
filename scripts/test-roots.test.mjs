// The root test run must collect every tracked test of this checkout and nothing from another worktree.
import { describe, expect, it } from 'vitest';
import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

describe('test roots', () => {
  it('collects this checkout only, not nested worktrees', () => {
    const dir = mkdtempSync(join(tmpdir(), 'test-roots-'));
    try {
      cpSync(join(root, 'vitest.config.ts'), join(dir, 'vitest.config.ts'));
      writeFileSync(join(dir, 'package.json'), '{"type":"module"}');
      symlinkSync(join(root, 'node_modules'), join(dir, 'node_modules'), 'dir');
      const own = ['src/a.test.ts', 'scripts/b.test.mjs'];
      const foreign = ['.claude/worktrees/x/src/c.test.ts', 'worktrees/y/src/d.test.ts', 'elsewhere/z/scripts/e.test.mjs'];
      for (const f of [...own, ...foreign]) {
        mkdirSync(join(dir, dirname(f)), { recursive: true });
        writeFileSync(join(dir, f), 'export {};\n');
      }
      const out = execFileSync(process.execPath, [join(root, 'node_modules/vitest/vitest.mjs'), 'list', '--filesOnly'], { cwd: dir, encoding: 'utf8' });
      expect(out.trim().split('\n').sort()).toEqual([...own].sort());
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }, 60_000);

  it('covers every tracked test file outside the dashboard', () => {
    const tracked = execFileSync('git', ['ls-files', '*.test.*', '*.spec.*'], { cwd: root, encoding: 'utf8' }).split('\n').filter((f) => f && !f.startsWith('ui/'));
    expect(tracked.filter((f) => !/^src\/.*\.test\.ts$|^scripts\/.*\.test\.mjs$/.test(f))).toEqual([]);
  });
});
