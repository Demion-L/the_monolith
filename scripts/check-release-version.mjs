#!/usr/bin/env node
// Release Version Consistency Gate (IDEA-011).
//
// Packs the REAL tarball, unpacks it into a temporary directory and checks that
// the package.json inside it, the `--version` printed by the packed CLI (run
// from an unrelated cwd), the source package.json and, optionally, the release
// tag all agree. Nothing is published; the repository is only read.
//
//   node scripts/check-release-version.mjs [root] [--tag vX.Y.Z]
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

/** Pure check. Returns an array of problem strings. */
export function compareVersions({ source, tarball, cli, runtime, tag }) {
  const problems = [];
  if (tarball !== source) problems.push(`tarball package.json is ${tarball}, source package.json is ${source}`);
  if (cli !== source) problems.push(`packed CLI --version prints ${cli}, package.json is ${source}`);
  if (runtime != null && runtime !== source) problems.push(`packed runtime MONOLITH_VERSION is ${runtime}, package.json is ${source}`);
  if (tag != null && tag !== `v${source}`) problems.push(`release tag ${tag} does not match v${source}`);
  return problems;
}

function main() {
  const args = process.argv.slice(2);
  const ti = args.indexOf('--tag');
  const tag = ti >= 0 ? args[ti + 1] : undefined;
  if (ti >= 0 && (tag === undefined || tag.startsWith('--'))) {
    console.error('Release Version Check: --tag needs a value, e.g. --tag v0.2.0-beta.6');
    process.exit(2);
  }
  const root = args.find((a, i) => !a.startsWith('--') && i !== ti + 1) ?? process.cwd();
  const work = mkdtempSync(join(tmpdir(), 'monolith-relver-'));
  try {
    const raw = execFileSync('npm', ['pack', '--json', '--ignore-scripts', '--pack-destination', work], {
      cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024,
    });
    const [info] = JSON.parse(raw);
    execFileSync('tar', ['xzf', join(work, info.filename), '-C', work]);
    const pkgDir = join(work, 'package');
    const source = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).version;
    const tarball = JSON.parse(readFileSync(join(pkgDir, 'package.json'), 'utf8')).version;
    const run = (code) =>
      execFileSync('node', code, { cwd: tmpdir(), encoding: 'utf8' }).trim();
    const cli = run([join(pkgDir, 'dist', 'cli', 'index.js'), '--version']);
    const runtime = run([
      '--input-type=module', '-e',
      `import(${JSON.stringify(join(pkgDir, 'dist', 'version.js'))}).then(m=>console.log(m.MONOLITH_VERSION))`,
    ]);
    const problems = compareVersions({ source, tarball, cli, runtime, tag });
    if (problems.length) {
      console.error(`Release Version Check: FAIL — ${problems.length} problem(s):`);
      for (const p of problems) console.error(`  - ${p}`);
      process.exit(1);
    }
    console.log(`Release Version Check: PASS — ${source} (package.json, tarball, CLI, runtime${tag ? ', tag' : ''} agree).`);
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) main();
