import { configDefaults, defineConfig } from 'vitest/config';

// An explicit list, not an exclude list: this repository keeps Git worktrees inside its own directory
// (`.claude/worktrees/`, `worktrees/`, or wherever `monolith worktree add` is pointed), and each is a full copy of the
// tests. Only this checkout's own roots are collected. The Vue dashboard (ui/) has its own config (`test:ui`).
// `scripts/test-roots.test.mjs` fails if a tracked test file falls outside these roots.
export default defineConfig({
  test: {
    include: ['src/**/*.test.ts', 'scripts/**/*.test.mjs'],
    exclude: [...configDefaults.exclude],
  },
});
