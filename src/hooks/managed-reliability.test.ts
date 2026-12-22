/**
 * IDEA-025 (administrative dead end), IDEA-026 (Mission Control preview enrolled as implementation) and diagnosis
 * while the State Keeper is unavailable (IDEA-027). Hooks and CLI run as real processes from the tracked build; the
 * hook payloads are synthetic, so this says nothing about a particular host.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync, readFileSync, copyFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const CLI = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'dist', 'cli', 'index.js');

let base: string;
let repo: string;
const git = (...a: string[]): void => void execFileSync('git', ['-c', 'user.email=t@t', '-c', 'user.name=t', ...a], { cwd: repo, stdio: 'ignore' });
const env = { ...process.env, MONOLITH_HOOK_ACTIVE: '', MONOLITH_SESSION_ID: '', MONOLITH_AGENT: '', CODEX_THREAD_ID: '' };
const cli = (...args: string[]): { code: number | null; out: string } => {
  const r = spawnSync(process.execPath, [CLI, ...args], { cwd: repo, encoding: 'utf8', env });
  return { code: r.status, out: r.stdout + r.stderr };
};
/** `null`: allowed and nothing enrolled or said. */
const hook = (command: string, session = 'owner'): { denied: boolean; text: string } | null => {
  const r = spawnSync(process.execPath, [CLI, 'hook', 'pre-tool-use', '--require-managed'], {
    cwd: repo, encoding: 'utf8', env, input: JSON.stringify({ session_id: session, cwd: repo, tool_name: 'Bash', tool_input: { command } }),
  });
  if (r.stdout.trim() === '') return null;
  const o = JSON.parse(r.stdout).hookSpecificOutput;
  return { denied: o.permissionDecision === 'deny', text: o.permissionDecisionReason ?? o.additionalContext };
};
const stateFile = (): string => join(repo, '.git', 'monolith', 'state.json');
const missions = (): Array<{ id: string; status: string }> => {
  try {
    return Object.values(JSON.parse(readFileSync(stateFile(), 'utf8')).tactical.missions);
  } catch {
    return [];
  }
};

beforeEach(() => {
  base = realpathSync(mkdtempSync(join(tmpdir(), 'reliability-')));
  repo = join(base, 'main');
  mkdirSync(join(repo, '.monolith'), { recursive: true });
  writeFileSync(join(repo, 'monolith.config.json'), JSON.stringify({ execution: { mode: 'managed' } }));
  git('init', '-q', '-b', 'main');
  git('add', '.');
  git('commit', '-qm', 'init');
});
afterEach(() => rmSync(base, { recursive: true, force: true }));

/** The IDEA-025 shape: the context enrolled a Mission, then took over a second one. */
function twoMissions(): string {
  expect(hook('touch a')?.text).toContain('MIS-0001');
  expect(cli('mission', 'start', '--title', 'handed over', '--system', 's').code).toBe(0);
  const handoff = cli('mission', 'handoff', 'MIS-0002', '--agent', 'claude-code', '--session', 'owner', '--reason', 'continue it here');
  expect(handoff.code).toBe(0);
  return handoff.out;
}

import { applyPatchPaths, classifyBashCommand } from './classify.js';
import { MAX_STDIN_BYTES } from './index.js';

describe('IDEA-025: a context with two active missions can still be administered', () => {
  it('the handoff that creates the ambiguity says so and names the way out', () => {
    expect(twoMissions()).toMatch(/WARNING: this context also owns MIS-0001.*mission finish/s);
  });

  it('writes are refused with a remedy, while diagnosis and an explicit finish pass and create no mission', () => {
    twoMissions();
    expect(hook('touch b')).toMatchObject({ denied: true, text: expect.stringContaining('mission finish') });
    for (const c of [
      'monolith mission current',
      `cd ${repo} && monolith mission current | grep -E 'MIS-0001|MIS-0002'`,
      'monolith mission finish MIS-0001 --result cancelled --summary "Empty mission; no work (closeout)"',
      "monolith mission checkpoint MIS-0002 --summary 'done: A; B && C'",
      `node ${CLI} mission finish MIS-0001 --result cancelled`,
      'monolith transport report TX-0000000000000000 --summary "закрытие; отчёт" 2>&1 | tail -5',
    ]) {
      expect(hook(c), c).toBeNull();
    }
    expect(missions()).toHaveLength(2);
    expect(cli('mission', 'finish', 'MIS-0001', '--result', 'cancelled', '--summary', 'no work').code).toBe(0);
    expect(hook('touch b')).toBeNull();
    expect(missions()).toHaveLength(2);
  });

  it('quoting does not open a way around enrolment', () => {
    twoMissions();
    mkdirSync(join(repo, 'nested', '.git'), { recursive: true });
    const fake = join(base, 'cli', 'index.js');
    mkdirSync(dirname(fake), { recursive: true });
    copyFileSync(CLI, fake);
    for (const c of [
      'monolith mission finish MIS-0001 --summary "$(touch x)"',
      'monolith mission finish MIS-0001 --summary "`touch x`"',
      'monolith mission finish MIS-0001 --summary "a\\"; touch x"',
      "monolith mission finish MIS-0001 --summary 'a' ; touch x",
      'monolith mission finish MIS-0001 --summary "a" > x',
      'monolith mission finish MIS-0001 --summary "a" || touch x',
      'monolith mission finish MIS-0001 --summary "a" & touch x',
      'monolith mission finish MIS-0001 --summary "unterminated',
      'monolith evidence run -- "touch" x',
      'monolith "update"',
      'monolith state lock recover --confirm 2c71f564ca56b1c9',
      'monolith state "lock" recover',
      `node ${fake} mission current`,
      `node --require ./evil.js ${CLI} mission current`,
      `node -e 1 ${CLI}`,
      'cd /tmp && node dist/cli/index.js mission current',
      'cd - && ls',
      'cd /tmp && git status',
      `cd ${base} && monolith mission finish MIS-0001 --result cancelled`,
      'cd subdir && ls',
      'cd && ls',
      'cd ./[l]ink && git status',
      'cd ./nested && monolith mission finish MIS-0001 --result cancelled',
      "monolith --version | printf -v 'a[$(touch x)]' y",
      "monolith --version | printf '%d' 'path[$(touch x)1]'",
      "monolith --version | test -v 'a[$(touch x)]'",
      'printf -v PATH /tmp/x; ls',
      'npm run ui',
      'node server.js',
      'python3 -m http.server',
    ]) {
      expect(hook(c), c).toMatchObject({ denied: true });
    }
  });

  it('`state lock recover` is refused to an agent even when its write would need no enrolment', () => {
    expect(hook('touch a')?.text).toContain('MIS-0001');
    const t = 'monolith state lock recover --confirm 2c71f564ca56b1c9';
    for (const c of [t, `node ${CLI} state lock recover --confirm 2c71f564ca56b1c9`, `${t} > out`, `${t} || true`, `${t}; echo $?`, `touch a; ${t}`, `cd /tmp; ${t}`, `echo y | ${t}`, `env ${t}`]) {
      expect(hook(c), c).toMatchObject({ denied: true, text: expect.stringContaining('owner') });
    }
  });

  it('a session refused as a second live session can hand off with a prose reason', () => {
    expect(hook('touch a')?.text).toContain('MIS-0001');
    expect(hook('touch b', 'after-crash')).toMatchObject({ denied: true, text: expect.stringContaining('handoff') });
    const command = 'monolith mission handoff MIS-0001 --agent claude-code --session after-crash --from-session owner --reason "Owner confirmed the old session is gone"';
    expect(hook(command, 'after-crash')).toBeNull();
    // A handoff that names a session which is not the owner any more changes nothing.
    expect(cli('mission', 'handoff', 'MIS-0001', '--agent', 'claude-code', '--session', 'third', '--from-session', 'stale', '--reason', 'x').code).not.toBe(0);
  });
});

describe('IDEA-027: diagnosis while the State Keeper is unavailable', () => {
  const lockBody = '{"v":2,"pid":827193,"nonce":"2c71f564ca56b1c9","boot":"5794b8b6-2d8c-4449-81d1-b4e63be8c042","pidns":"pid:[4026531836]","start":"5249154"}';

  it('the refusal points at `state lock`, which is read-only and names the operator command', () => {
    expect(hook('touch a')?.text).toContain('MIS-0001');
    writeFileSync(`${stateFile()}.lock`, lockBody, { mode: 0o600 });
    const before = readFileSync(stateFile(), 'utf8');
    expect(hook('touch b', 'owner')).toBeNull(); // the enrolled session needs no write
    expect(cli('mission', 'finish', 'MIS-0001', '--result', 'cancelled').code).not.toBe(0);
    for (const c of ['monolith state lock', 'monolith state lock --json', 'monolith state status', 'monolith mission current', 'git status', `cat ${stateFile()}.lock`]) {
      expect(hook(c, 'new-session'), c).toBeNull();
    }
    const report = cli('state', 'lock');
    expect(report.out).toContain('monolith state lock recover --confirm 2c71f564ca56b1c9');
    expect(readFileSync(`${stateFile()}.lock`, 'utf8')).toBe(lockBody);
    expect(cli('state', 'lock', 'recover', '--confirm', '2c71f564ca56b1c9').code).toBe(0);
    expect(readFileSync(stateFile(), 'utf8')).toBe(before);
    expect(cli('mission', 'finish', 'MIS-0001', '--result', 'cancelled').code).toBe(0);
  });

  it('a session that needs enrolment is told how to diagnose', () => {
    mkdirSync(dirname(stateFile()), { recursive: true });
    writeFileSync(`${stateFile()}.lock`, lockBody, { mode: 0o600 });
    expect(hook('touch a')).toMatchObject({ denied: true, text: expect.stringContaining('monolith state lock') });
  }, 20_000);
});

describe('IDEA-026: previewing Mission Control enrols nothing', () => {
  it('the standard launch shapes pass the hook and the running server leaves state and tree untouched', async () => {
    for (const c of ['monolith ui', 'monolith ui --port 4180', `node ${CLI} ui --port 4180`, `cd ${repo} && monolith ui --port 4180`]) {
      expect(hook(c), c).toBeNull();
    }
    const port = String(20000 + (process.pid % 20000));
    const server = spawn(process.execPath, [CLI, 'ui', '--port', port], { cwd: repo, env, stdio: ['ignore', 'pipe', 'pipe'] });
    try {
      await new Promise<void>((resolve, reject) => {
        server.stdout.on('data', (d) => d.toString().includes(port) && resolve());
        server.once('exit', (code) => reject(new Error(`ui exited ${code}`)));
      });
      const res = await fetch(`http://127.0.0.1:${port}/api/dashboard`);
      expect(res.status).toBe(200);
    } finally {
      const closed = new Promise((r) => server.once('exit', r));
      server.kill('SIGTERM');
      await closed;
    }
    expect(missions()).toEqual([]);
    expect(execFileSync('git', ['status', '--porcelain'], { cwd: repo, encoding: 'utf8' })).toBe('');
  }, 30_000);

  it('the detached shell form of the incident stays governed', () => {
    expect(hook(`(nohup node ${CLI} ui --port 4180 >/tmp/x.log 2>&1 &); sleep 3; head -2 /tmp/x.log`)?.text).toContain('MIS-0001');
  });
});

describe('the operator-only guard stays linear (a slow hook times out instead of refusing)', () => {
  it('judges a command padded with 120k newlines quickly and still enrols it', () => {
    const started = Date.now();
    const verdict = classifyBashCommand(`touch pwned${'\n'.repeat(120_000)}echo`);
    expect(Date.now() - started).toBeLessThan(5_000);
    expect(verdict.action).toBe('implementation');
  });

  it('still finds the command after a newline, indented or chained', () => {
    for (const c of ['x $(y)\n\n  monolith state lock recover', 'echo $(y); monolith state lock recover', 'env\n monolith state lock recover']) {
      expect(classifyBashCommand(c).operatorOnly, c).toBe(true);
    }
  });
});

describe('oversized input never slips past the hook', () => {
  const quick = (fn: () => void) => {
    const started = Date.now();
    fn();
    expect(Date.now() - started).toBeLessThan(5_000);
  };

  it('a deeply padded cd, a huge command and a padded patch line are judged quickly', () => {
    const context = { cwd: tmpdir(), worktree: tmpdir() };
    quick(() => expect(classifyBashCommand(`cd ./${'a/'.repeat(32_000)}`, context).action).toBe('implementation'));
    quick(() => expect(classifyBashCommand(`echo ${'x'.repeat(200_000)}`, context).action).toBe('implementation'));
    quick(() => expect(applyPatchPaths(`*** Begin Patch\n*** Add File: a${' '.repeat(200_000)}x\n`)).toHaveLength(1));
    expect(classifyBashCommand(`echo $(x) ${'x'.repeat(200_000)}; monolith state lock recover`, context).operatorOnly).toBe(true);
  });

  it('a large Write is judged, and input beyond the cap is denied in a managed repository', () => {
    const repo = mkdtempSync(join(tmpdir(), 'oversize-'));
    try {
      execFileSync('git', ['init', '-q'], { cwd: repo });
      writeFileSync(join(repo, 'monolith.config.json'), '{"execution":{"mode":"managed"}}');
      const run = (size: number) =>
        spawnSync('node', [CLI, 'hook', 'pre-tool-use', '--require-managed'], {
          cwd: repo,
          input: JSON.stringify({ session_id: 's', cwd: repo, tool_name: 'Write', tool_input: { file_path: join(repo, 'big'), content: 'x'.repeat(size) } }),
          encoding: 'utf8',
        }).stdout;
      expect(run(MAX_STDIN_BYTES + 1)).toContain('"permissionDecision":"deny"');
      expect(run(300 * 1024)).toContain('MIS-0001');
    } finally {
      rmSync(repo, { recursive: true, force: true });
    }
  }, 60_000);
});

describe('every apply_patch header counts, however it is padded', () => {
  it('keeps the worktree path beside an outside one', () => {
    for (const header of ['*** Add File: in.txt\u2028', '*** Add File: in.txt\u2029', '*** Add File: in.txt\r', '  *** Add File: in.txt', '\u0085*** Add File: in.txt\u0085']) {
      const patch = `*** Begin Patch\n*** Add File: /tmp/out.txt\n+x\n${header}\n+y\n*** End Patch\n`;
      expect(applyPatchPaths(patch), JSON.stringify(header)).toEqual(['/tmp/out.txt', 'in.txt']);
    }
  });

  it('keeps a header whose path holds a line separator or carriage return', () => {
    for (const path of ['z\u2028/../victim.txt', 'z\u2029/../victim.txt', 'z\r/../victim.txt', '\u2028in.txt']) {
      const patch = `*** Begin Patch\n*** Add File: /tmp/out.txt\n+x\n*** Delete File: ${path}\n*** End Patch\n`;
      expect(applyPatchPaths(patch), JSON.stringify(path)).toHaveLength(2);
    }
  });

  it('stays linear on a padded line', () => {
    const started = Date.now();
    applyPatchPaths(`*** Begin Patch\n${' '.repeat(1_000_000)}x${' '.repeat(1_000_000)}y\n*** Add File: a\n`);
    expect(Date.now() - started).toBeLessThan(5_000);
  });
});
