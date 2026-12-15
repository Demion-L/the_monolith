/**
 * Enforcement boundary of Mission enrollment, end to end.
 *
 * Runs the EXACT command `monolith hook print-config --managed` generates, in a real shell, with the host's stdin
 * JSON — the only boundary at which MONOLITH can stop an action. It pins what is enforced, what fails closed, and
 * what is not enforced at all (mode "off", no hook installed), so documentation cannot drift from behaviour.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { execFileSync, spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { hookConfigSnippet } from './index.js';
import { buildHandoverReport } from '../handover/check.js';
import { resolveStateLocation, stateReadTargetOf } from '../coordinatorium/state-location.js';
import { listMissions } from '../coordinatorium/mission.js';

const CLI = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', 'dist', 'cli', 'index.js');
const SNIPPET = JSON.parse(hookConfigSnippet(true)) as { hooks: { PreToolUse: Array<{ matcher: string; hooks: Array<{ command: string }> }> } };
const HOST_COMMAND = SNIPPET.hooks.PreToolUse[0].hooks[0].command;

let base: string;
let repo: string;
let shim: string;
const git = (cwd: string, ...a: string[]): void => void execFileSync('git', ['-c', 'user.email=t@t', '-c', 'user.name=t', ...a], { cwd, stdio: 'ignore' });
const missions = () => listMissions(stateReadTargetOf(resolveStateLocation(repo)));
const setExecution = (execution: object | undefined): void => writeFileSync(join(repo, 'monolith.config.json'), JSON.stringify(execution === undefined ? {} : { execution }));

function shimFor(dir: string, body: string): string {
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'monolith'), `#!/bin/sh\n${body}\n`);
  chmodSync(join(dir, 'monolith'), 0o755);
  return dir;
}

/** What Claude Code does for a PreToolUse hook: run the configured command via the shell, JSON on stdin. */
function host(input: object, env: { path?: string } = {}) {
  const e: NodeJS.ProcessEnv = { ...process.env, PATH: env.path ?? `${shim}:${process.env.PATH}` };
  delete e.MONOLITH_HOOK_ACTIVE;
  const r = spawnSync('/bin/sh', ['-c', HOST_COMMAND], { cwd: repo, input: JSON.stringify({ hook_event_name: 'PreToolUse', cwd: repo, session_id: 's1', ...input }), encoding: 'utf8', env: e, timeout: 60_000 });
  return { exit: r.status, stdout: r.stdout.trim(), stderr: r.stderr.trim() };
}
const write = (file = 'a.ts', session = 's1') => ({ session_id: session, tool_name: 'Write', tool_input: { file_path: join(repo, file), content: 'x' } });
const bash = (command: string) => ({ tool_name: 'Bash', tool_input: { command } });
const decision = (stdout: string): string | undefined => (JSON.parse(stdout) as { hookSpecificOutput?: { permissionDecision?: string } }).hookSpecificOutput?.permissionDecision;

beforeEach(() => {
  expect(existsSync(CLI), 'dist/cli/index.js must be built (tracked in this repository)').toBe(true);
  base = realpathSync(mkdtempSync(join(tmpdir(), 'boundary-')));
  repo = join(base, 'repo');
  mkdirSync(repo);
  git(repo, 'init', '-q', '-b', 'main');
  setExecution({ mode: 'managed' });
  git(repo, 'add', '.');
  git(repo, 'commit', '-qm', 'init');
  shim = shimFor(join(base, 'bin'), `exec "${process.execPath}" "${CLI}" "$@"`);
});
afterEach(() => rmSync(base, { recursive: true, force: true }));

describe('managed mode through the real host command (enforced)', () => {
  it('implementation: the first write is enrolled before it is allowed; repeats reuse the Mission silently', () => {
    const first = host(write());
    expect(first.exit).toBe(0);
    expect(first.stdout).toContain('registered this implementation work as mission MIS-0001');
    expect(decision(first.stdout)).toBeUndefined(); // never answers "allow": the host's own permission flow continues
    const again = host(write('b.ts'));
    expect(again).toMatchObject({ exit: 0, stdout: '' });
    return missions().then((m) => {
      expect(m).toHaveLength(1);
      expect(m[0].owner).toMatchObject({ agent: 'claude-code', worktree: repo, sessionId: 's1' });
    });
  });

  it('reading and discussion tools never create a Mission', async () => {
    expect(host(bash('git status'))).toMatchObject({ exit: 0, stdout: '' });
    expect(host(bash('ls | grep ts'))).toMatchObject({ exit: 0, stdout: '' });
    expect(host({ tool_name: 'Read', tool_input: { file_path: join(repo, 'monolith.config.json') } })).toMatchObject({ exit: 0, stdout: '' });
    expect(await missions()).toEqual([]);
  });

  it('enrolment unavailable (corrupt state): the controlled write is denied with an actionable reason, not allowed', async () => {
    const loc = resolveStateLocation(repo);
    mkdirSync(loc.stateDir, { recursive: true });
    writeFileSync(loc.statePath, '{ corrupt');
    const r = host(write());
    expect(r.exit).toBe(0);
    expect(decision(r.stdout)).toBe('deny');
    expect(r.stdout).toContain('could not be enrolled');
    expect(r.stdout).toContain('do not work around');
  });

  it('ownership conflict: a superseded session is denied with the handoff remedy and changes nothing', async () => {
    host(write('a.ts', 'sA'));
    spawnSync(process.execPath, [CLI, 'hook', 'session-end'], { cwd: repo, input: JSON.stringify({ session_id: 'sA', cwd: repo }), encoding: 'utf8' });
    host(write('b.ts', 'sB'));
    const r = host(write('c.ts', 'sA'));
    expect(decision(r.stdout)).toBe('deny');
    expect(r.stdout).toContain('monolith mission handoff MIS-0001');
    const m = await missions();
    expect(m).toHaveLength(1);
    expect(m[0].owner?.sessionId).toBe('sB');
  });

  it('fails closed (exit 2, message on stderr) when the CLI is missing or the hook itself fails', async () => {
    const missing = host(write(), { path: join(base, 'no-such-dir') });
    expect(missing.exit).toBe(2);
    expect(missing.stderr).toContain('the monolith CLI was not found');
    const broken = host(write(), { path: `${shimFor(join(base, 'bin-broken'), 'exit 1')}:${process.env.PATH}` });
    expect(broken.exit).toBe(2);
    expect(broken.stderr).toContain('the hook failed; this write was blocked');
    expect(await missions()).toEqual([]);
  });

  it('onEnrollmentFailure "allow" is NOT enforcement: the write proceeds with an explicit "NOT tracked" warning', () => {
    setExecution({ mode: 'managed', onEnrollmentFailure: 'allow' });
    const loc = resolveStateLocation(repo);
    mkdirSync(loc.stateDir, { recursive: true });
    writeFileSync(loc.statePath, '{ corrupt');
    const r = host(write());
    expect(r.exit).toBe(0);
    expect(decision(r.stdout)).toBeUndefined();
    expect(r.stdout).toContain('NOT tracked by a mission');
  });
});

describe('where nothing is enforced (the verified gap, by design: Managed Execution is opt-in)', () => {
  it.each([
    ['no execution key (the default and this repository\'s configuration)', undefined],
    ['execution.mode "off"', { mode: 'off' }],
  ])('%s: the same host command allows implementation and registers no Mission', async (_label, execution) => {
    setExecution(execution);
    const r = host(write());
    expect(r).toMatchObject({ exit: 0, stdout: '' });
    expect(host(bash('npm test'))).toMatchObject({ exit: 0, stdout: '' });
    expect(await missions()).toEqual([]);
  });

  it('an unreadable config governs nothing: the hook warns loudly and lets the write through', async () => {
    writeFileSync(join(repo, 'monolith.config.json'), '{oops');
    const r = host(write());
    expect(r.exit).toBe(0);
    expect(decision(r.stdout)).toBeUndefined();
    expect(r.stdout).toContain('NOT governed by Managed Execution');
    setExecution({ mode: 'managed' });
    expect(await missions()).toEqual([]); // nothing was registered

  });

  it('an explicit managed mode with an invalid sibling value stays enforced (strict), reads still pass', async () => {
    setExecution({ mode: 'managed', onEnrollmentFailure: 'alow' });
    const r = host(write());
    expect(r.exit).toBe(0);
    expect(r.stdout).toContain('stays enforced');
    expect(r.stdout).toContain('registered this implementation work');
    expect(host(bash('git status'))).toMatchObject({ exit: 0, stdout: '' });
    expect(await missions()).toHaveLength(1);
    setExecution({ mode: 'mnaged' }); // an unknown mode is not guessed: previous documented behaviour
    expect(host(write('b.ts')).stdout).toContain('NOT governed by Managed Execution');
  });

  it('handover does not evaluate untracked implementation when mode is off; in managed mode it does', () => {
    writeFileSync(join(repo, 'edited-by-an-agent.ts'), 'x'); // dirty tree, no Mission anywhere
    setExecution(undefined);
    expect(buildHandoverReport(repo).execution).toMatchObject({ mode: 'off', enforcement: 'inactive-off', untrackedImplementation: null });
    setExecution({ mode: 'managed' });
    expect(buildHandoverReport(repo).execution.untrackedImplementation).toBe(true);
  });

  it('without the host command installed nothing runs: `hook status` says so instead of claiming enforcement', () => {
    const run = (): { exit: number | null; stdout: string } => {
      const r = spawnSync(process.execPath, [CLI, 'hook', 'status'], { cwd: repo, encoding: 'utf8' });
      return { exit: r.status, stdout: r.stdout };
    };
    const noHook = run();
    expect(noHook.exit).toBe(2);
    expect(noHook.stdout).toContain('ENFORCEMENT IS NOT CONFIRMED');
    mkdirSync(join(repo, '.claude'));
    writeFileSync(join(repo, '.claude', 'settings.json'), hookConfigSnippet(true));
    expect(run()).toMatchObject({ exit: 0 });
    setExecution(undefined);
    expect(run().stdout).toContain('Managed Execution: off');
  });
});

describe('Mission Auto-Enrollment is independent of Managed Execution', () => {
  it('`mission enroll` registers and reuses a Mission in a project whose execution mode is off (exit 0)', async () => {
    setExecution(undefined);
    const enroll = () => spawnSync(process.execPath, [CLI, 'mission', 'enroll', '--agent', 'claude-code', '--session', 's1', '--json'], { cwd: repo, encoding: 'utf8' });
    const a = enroll();
    expect(a.status).toBe(0);
    expect(JSON.parse(a.stdout)).toMatchObject({ status: 'CREATED', missionId: 'MIS-0001' });
    expect(JSON.parse(enroll().stdout)).toMatchObject({ status: 'REUSED', missionId: 'MIS-0001' });
    expect(await missions()).toHaveLength(1);
  });
});
