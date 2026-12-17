import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { MONOLITH_VERSION, UNKNOWN_VERSION } from './version.js';

describe('MONOLITH_VERSION (IDEA-011)', () => {
  it('equals the package.json version and is not duplicated in source', () => {
    const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
    expect(MONOLITH_VERSION).toBe(pkg.version);
    expect(MONOLITH_VERSION).not.toBe(UNKNOWN_VERSION);
    const src = readFileSync(new URL('./version.ts', import.meta.url), 'utf8');
    expect(src).not.toMatch(/['"][1-9]\d*\.\d+\.\d+(-[\w.]+)?['"]|['"]0\.[1-9]\d*\.\d+(-[\w.]+)?['"]/);
  });
});
