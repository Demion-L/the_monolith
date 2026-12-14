/**
 * MONOLITH Core's own project-scoped hook (`.claude/settings.json`), run exactly as Claude Code runs it: the literal
 * command through `sh -c`, host JSON on stdin, `CLAUDE_PROJECT_DIR` set. It pins that the hook executes the repository's
 * own tracked build (`dist/`) and never a `monolith` found on PATH, and that a missing build fails closed.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { execFileSync, spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { resolveStateLocation } from '../coordinatorium/state-location.js';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
type Group = { matcher?: string; hooks: Array<{ command: string }> };
const SETTINGS = JSON.parse(readFileSync(join(ROOT, '.claude', 'settings.json'), 'utf8')) as { hooks: Record<string, Group[]> };
const PRE = SETTINGS.hooks.PreToolUse[0].hooks[0].command;
const PRE_NO_MARKER = PRE.replace(' --require-managed', '');
const CLI = join(ROOT, 'dist', 'cli', 'index.js');

let base: string;
let proj: string;
let decoy: string;
let marker: string;
const NODE_DIR = dirname(process.execPath);

function host(command: string, input: object, env: { projectDir?: string | null; path?: string } = {}) {
  const e: NodeJS.ProcessEnv = { ...process.env, PATH: env.path ?? `${decoy}:${NODE_DIR}:/usr/bin:/bin` };
  delete e.MONOLITH_HOOK_ACTIVE;
  delete e.CLAUDE_PROJECT_DIR;
  if (env.projectDir !== null) e.CLAUDE_PROJECT_DIR = env.projectDir ?? proj;
  const r = spawnSync('/bin/sh', ['-c', command], { cwd: proj, input: JSON.stringify({ hook_event_name: 'PreToolUse', cwd: proj, session_id: 's1', ...input }), encoding: 'utf8', env: e, timeout: 60_000 });
  return { exit: r.status, stdout: r.stdout.trim(), stderr: r.stderr.trim() };
}
const write = { tool_name: 'Write', tool_input: { file_path: '' } };
const w = () => ({ ...write, tool_input: { file_path: join(proj, 'a.ts'), content: 'x' } });
const decision = (s: string): string | undefined => (JSON.parse(s) as { hookSpecificOutput?: { permissionDecision?: string } }).hookSpecificOutput?.permissionDecision;

beforeEach(() => {
  expect(existsSync(join(ROOT, 'dist', 'cli', 'index.js')), 'dist/cli/index.js must be built (tracked)').toBe(true);
  base = realpathSync(mkdtempSync(join(tmpdir(), 'core-hook-')));
  proj = join(base, 'proj');
  mkdirSync(join(proj, '.claude'), { recursive: true });
  execFileSync('git', ['init', '-q', '-b', 'main'], { cwd: proj });
  writeFileSync(join(proj, 'monolith.config.json'), JSON.stringify({ execution: { mode: 'managed' } }));
  writeFileSync(join(proj, '.claude', 'settings.json'), readFileSync(join(ROOT, '.claude', 'settings.json')));
  symlinkSync(join(ROOT, 'dist'), join(proj, 'dist'));
  // A stale "global" monolith that records any use and would allow everything.
  decoy = join(base, 'decoy');
  marker = join(base, 'decoy-used');
  mkdirSync(decoy);
  writeFileSync(join(decoy, 'monolith'), `#!/bin/sh\necho used >> "${marker}"\nexit 0\n`);
  chmodSync(join(decoy, 'monolith'), 0o755);
});
afterEach(() => rmSync(base, { recursive: true, force: true }));

describe('Core project hook (.claude/settings.json)', () => {
  it('runs the repository build, not a monolith on PATH: enrolls a write, with a stale decoy first on PATH', () => {
    const r = host(PRE, w());
    expect(r.exit).toBe(0);
    expect(r.stdout).toContain('registered this implementation work as mission');
    expect(existsSync(marker)).toBe(false);
  });

  it('works with no monolith on PATH at all (independent of any global install)', () => {
    const r = host(PRE, w(), { path: `${NODE_DIR}:/usr/bin:/bin` });
    expect(r.stdout).toContain('registered this implementation work as mission');
  });

  it('a read-only Bash call and a Read-class call register nothing', () => {
    expect(host(PRE, { tool_name: 'Bash', tool_input: { command: 'git status' } })).toMatchObject({ exit: 0, stdout: '' });
    expect(host(PRE, { tool_name: 'Read', tool_input: { file_path: join(proj, 'a.ts') } })).toMatchObject({ exit: 0, stdout: '' });
    const list = spawnSync(process.execPath, [join(ROOT, 'dist', 'cli', 'index.js'), 'mission', 'list'], { cwd: proj, encoding: 'utf8' });
    expect(list.stdout).toContain('No missions');
  });

  it('a displaced session is denied by the repository build (session attribution intact)', () => {
    expect(host(PRE, w()).stdout).toContain('registered');
    spawnSync(process.execPath, [CLI, 'hook', 'session-end'], { cwd: proj, input: JSON.stringify({ session_id: 's1', cwd: proj }), encoding: 'utf8' });
    expect(host(PRE, { ...w(), session_id: 's2' }).stdout).toContain('resumed mission');
    expect(decision(host(PRE, { ...w(), session_id: 's1' }).stdout)).toBe('deny');
  });

  it('a missing build fails closed with the remedy, instead of allowing the write', () => {
    rmSync(join(proj, 'dist'));
    const r = host(PRE, w());
    expect(r.exit).toBe(2);
    expect(r.stderr).toContain('pnpm build');
  });

  it('an unset CLAUDE_PROJECT_DIR fails closed', () => {
    expect(host(PRE, w(), { projectDir: null }).exit).toBe(2);
  });

  it('a crashing build blocks the write', () => {
    rmSync(join(proj, 'dist'));
    mkdirSync(join(proj, 'dist', 'cli'), { recursive: true });
    writeFileSync(join(proj, 'dist', 'cli', 'index.js'), 'process.exit(1);\n');
    const r = host(PRE, w());
    expect(r.exit).toBe(2);
    expect(r.stderr).toContain('blocked');
  });

  it('`hook status` recognises the project hook form', () => {
    const r = spawnSync(process.execPath, [join(ROOT, 'dist', 'cli', 'index.js'), 'hook', 'status'], { cwd: proj, encoding: 'utf8' });
    expect(r.stdout).toContain('hook: found');
  });

  it('every hook entry uses the repository build and has no machine-specific absolute path', () => {
    const all = Object.values(SETTINGS.hooks).flatMap((gs) => gs.flatMap((g) => g.hooks.map((h) => h.command)));
    expect(all).toHaveLength(5);
    for (const c of all) {
      expect(c).toContain('CLAUDE_PROJECT_DIR');
      expect(c).not.toMatch(/\/home\/|\/Users\/|[A-Z]:\\/);
    }
  });

  it('the session hooks are soft: with no build they stay silent and exit 0', () => {
    rmSync(join(proj, 'dist'));
    for (const ev of ['SessionStart', 'Stop', 'PreCompact', 'SessionEnd']) expect(host(SETTINGS.hooks[ev][0].hooks[0].command, {}).exit).toBe(0);
  });

  it('the project hook declares the marker; a copy without it does not', () => {
    expect(PRE).toContain('monolith hook pre-tool-use --require-managed ||');
    expect(PRE_NO_MARKER).not.toContain('--require-managed');
  });

  it('an explicit handoff from the displaced session works through the repository build', () => {
    host(PRE, w());
    spawnSync(process.execPath, [CLI, 'hook', 'session-end'], { cwd: proj, input: JSON.stringify({ session_id: 's1', cwd: proj }), encoding: 'utf8' });
    host(PRE, { ...w(), session_id: 's2' });
    expect(decision(host(PRE, { ...w(), session_id: 's1' }).stdout)).toBe('deny');
    const h = spawnSync(process.execPath, [CLI, 'mission', 'handoff', 'MIS-0001', '--agent', 'claude-code', '--session', 's1', '--reason', 'test'], { cwd: proj, encoding: 'utf8' });
    expect(h.status).toBe(0);
    expect(host(PRE, { ...w(), session_id: 's1' })).toMatchObject({ exit: 0, stdout: '' });
  });

  it('an enrollment failure is denied (state unwritable), with the marker present', () => {
    const loc = resolveStateLocation(proj);
    mkdirSync(loc.stateDir, { recursive: true });
    writeFileSync(loc.statePath, '{ corrupt');
    const r = host(PRE, w());
    expect(decision(r.stdout)).toBe('deny');
    expect(r.stdout).toContain('could not be enrolled');
  });
});

describe('--require-managed marker: configuration matrix (the literal project command)', () => {
  type Setup = (dir: string) => void;
  const cfg = (v: string): Setup => (d) => writeFileSync(join(d, 'monolith.config.json'), v);
  const SECRET = 'sk-secret-token-123';
  const CASES: Array<[string, Setup, 'enforce' | 'deny' | 'warn' | 'silent']> = [
    ['managed', cfg('{"execution":{"mode":"managed"}}'), 'enforce'],
    ['managed + invalid policy', cfg('{"execution":{"mode":"managed","onEnrollmentFailure":"alow"}}'), 'enforce'],
    ['invalid JSON', cfg(`{oops ${SECRET}`), 'deny'],
    ['unreadable (a directory)', (d) => { rmSync(join(d, 'monolith.config.json')); mkdirSync(join(d, 'monolith.config.json')); }, 'deny'],
    ['unknown mode', cfg(`{"execution":{"mode":"${SECRET}"}}`), 'deny'],
    ['off', cfg('{"execution":{"mode":"off"}}'), 'deny'],
    ['absent', (d) => rmSync(join(d, 'monolith.config.json')), 'deny'],
  ];
  const NO_MARKER: Array<[string, Setup, 'enforce' | 'warn' | 'silent']> = [
    ['managed', cfg('{"execution":{"mode":"managed"}}'), 'enforce'],
    ['off', cfg('{"execution":{"mode":"off"}}'), 'silent'],
    ['absent', (d) => rmSync(join(d, 'monolith.config.json')), 'silent'],
    ['invalid JSON', cfg('{oops'), 'warn'],
    ['unknown mode', cfg('{"execution":{"mode":"mnaged"}}'), 'warn'],
  ];

  it.each(CASES)('with the marker, %s', (_n, setup, expected) => {
    setup(proj);
    const r = host(PRE, w());
    if (expected === 'enforce') {
      expect(r.exit).toBe(0);
      expect(r.stdout).toContain('registered this implementation work');
    } else {
      expect(decision(r.stdout)).toBe('deny');
      expect(r.stdout).toContain('REQUIRED');
      expect(r.stdout).toContain('Recovery');
      expect(r.stdout).not.toContain(SECRET); // no configuration content is echoed
      expect(r.stdout).not.toContain('oops');
      // reads and MONOLITH diagnostics stay possible
      expect(host(PRE, { tool_name: 'Read', tool_input: { file_path: join(proj, 'a.ts') } })).toMatchObject({ exit: 0, stdout: '' });
      expect(host(PRE, { tool_name: 'Bash', tool_input: { command: 'git status' } })).toMatchObject({ exit: 0, stdout: '' });
      expect(host(PRE, { tool_name: 'Bash', tool_input: { command: 'monolith hook status' } })).toMatchObject({ exit: 0, stdout: '' });
      expect(host(PRE, { tool_name: 'Edit', tool_input: { file_path: join(base, 'outside.ts') } })).toMatchObject({ exit: 0, stdout: '' }); // not a project write
      const st = spawnSync(process.execPath, [CLI, 'hook', 'status'], { cwd: proj, encoding: 'utf8' });
      expect(st.status).toBe(2);
      expect(st.stdout).toContain('REQUIRED');
      expect(st.stdout).not.toContain(SECRET);
    }
  });

  it.each(NO_MARKER)('without the marker, %s keeps the existing behaviour', (_n, setup, expected) => {
    setup(proj);
    const r = host(PRE_NO_MARKER, w());
    expect(r.exit).toBe(0);
    if (expected === 'enforce') expect(r.stdout).toContain('registered this implementation work');
    else if (expected === 'warn') {
      expect(decision(r.stdout)).toBeUndefined();
      expect(r.stdout).toContain('NOT governed');
    } else expect(r.stdout).toBe('');
  });

  it('the marker is read only from the hook command line: stdin, tool input and transcript text cannot set it', () => {
    writeFileSync(join(proj, 'monolith.config.json'), '{"execution":{"mode":"off"}}');
    const forged = { require_managed: true, requireManaged: true, args: ['--require-managed'], transcript_path: '--require-managed', tool_name: 'Write', tool_input: { file_path: join(proj, 'a.ts'), content: '--require-managed' } };
    expect(host(PRE_NO_MARKER, forged)).toMatchObject({ exit: 0, stdout: '' });
    expect(host(PRE_NO_MARKER, { tool_name: 'Bash', tool_input: { command: 'echo --require-managed' } })).toMatchObject({ exit: 0, stdout: '' });
    // and with the marker in the command line it is honoured
    expect(decision(host(PRE, forged).stdout)).toBe('deny');
  });

  it('`print-config --managed --require-managed` generates the marker; the default snippet does not', () => {
    const gen = (...a: string[]) => spawnSync(process.execPath, [CLI, 'hook', 'print-config', ...a], { encoding: 'utf8' }).stdout;
    expect(gen('--managed', '--require-managed')).toContain('hook pre-tool-use --require-managed');
    expect(gen('--managed')).not.toContain('--require-managed');
    expect(gen('--require-managed')).not.toContain('PreToolUse'); // only meaningful with --managed
  });
});

describe('repository-local `monolith` for agent commands (SessionStart + CLAUDE_ENV_FILE)', () => {
  it('SessionStart defines a monolith function bound to this build, safe for paths with quotes and spaces', () => {
    const odd = join(base, "it's a proj");
    mkdirSync(join(odd, 'dist', 'cli'), { recursive: true });
    writeFileSync(join(odd, 'dist', 'cli', 'index.js'), 'console.log("LOCAL", process.argv.slice(2).join(" "));\n');
    const envFile = join(base, 'envfile');
    const cmd = SETTINGS.hooks.SessionStart[0].hooks[0].command;
    const r = spawnSync('/bin/sh', ['-c', cmd], { cwd: odd, input: '{}', encoding: 'utf8', env: { ...process.env, PATH: `${decoy}:${NODE_DIR}:/usr/bin:/bin`, CLAUDE_PROJECT_DIR: odd, CLAUDE_ENV_FILE: envFile } });
    expect(r.status).toBe(0);
    const used = spawnSync('/bin/bash', ['-c', `. "${envFile}"; monolith mission current`], { encoding: 'utf8', env: { ...process.env, PATH: `${decoy}:${NODE_DIR}:/usr/bin:/bin` } });
    expect(used.stdout.trim()).toBe('LOCAL mission current');
    expect(existsSync(marker)).toBe(false); // the stale PATH monolith was shadowed
  });
});
