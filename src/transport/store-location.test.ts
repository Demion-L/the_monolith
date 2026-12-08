import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, realpathSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { initializeDurable, openDurable } from '../durable/cli.js';
import { TransportService } from './service.js';
import { buildInboxLines } from './inbox.js';
import { transportProjectDir } from './store-location.js';
import { runTransport } from './cli.js';

const git = (cwd: string, ...a: string[]): string => execFileSync('git', a, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
let base: string;
let main: string;
let wt: string;

function repo(dir: string): void {
  mkdirSync(dir, { recursive: true });
  git(dir, 'init', '-q', '-b', 'main');
  git(dir, 'config', 'user.email', 't@t'); git(dir, 'config', 'user.name', 't');
  writeFileSync(join(dir, 'monolith.config.json'), '{}');
  writeFileSync(join(dir, 'f'), '1');
  git(dir, 'add', '-A'); git(dir, 'commit', '-qm', 'i');
}

beforeEach(() => {
  base = realpathSync(mkdtempSync(join(tmpdir(), 'store-loc-')));
  main = join(base, 'main');
  wt = join(base, 'wt');
  repo(main);
  git(main, 'worktree', 'add', '-q', '-b', 'feat', wt);
});
afterEach(() => rmSync(base, { recursive: true, force: true }));

async function approvedTaskInMain(): Promise<string> {
  initializeDurable(main);
  const s = new TransportService(openDurable(main));
  const id = (await s.publish({ title: 'SHARED READY', instructions: 'x', publisher: 'chatgpt' })).task.taskId;
  await s.approve(id, 'owner');
  return id;
}

describe('transport store across worktrees', () => {
  it('a linked worktree without its own store resolves to the main checkout, and the inbox and CLI see the same task', async () => {
    const id = await approvedTaskInMain();
    expect(transportProjectDir(wt)).toBe(main);
    expect((await buildInboxLines(wt)).join('\n')).toContain(id);
    let out = '';
    expect(await runTransport(['get', id], { cwd: wt, out: (s) => { out += s; }, err: () => {} })).toBe(0);
    expect(JSON.parse(out).status).toBe('approved');
    expect(existsSync(join(wt, '.monolith', 'durable'))).toBe(false); // nothing was created in the worktree
  });

  it('an explicit local store in the worktree wins and is isolated from main', async () => {
    await approvedTaskInMain();
    initializeDurable(wt);
    expect(transportProjectDir(wt)).toBe(wt);
    expect(await buildInboxLines(wt)).toEqual([]);
  });

  it('another repository never falls back to this one, and nothing is resolved without a store', async () => {
    await approvedTaskInMain();
    const other = join(base, 'other');
    repo(other);
    expect(transportProjectDir(other)).toBe(other);
    expect(await buildInboxLines(other)).toEqual([]);
    const plain = join(base, 'plain');
    mkdirSync(plain);
    expect(transportProjectDir(plain)).toBe(plain);
  });

  it('a task approved later is visible from the worktree (shared, no copy)', async () => {
    initializeDurable(main);
    const s = new TransportService(openDurable(main));
    const id = (await s.publish({ title: 'LATER', instructions: 'x', publisher: 'p' })).task.taskId;
    expect(await buildInboxLines(wt)).toEqual([]); // published, not approved
    await s.approve(id, 'owner');
    expect((await buildInboxLines(wt)).join('\n')).toContain(id);
  });
});
