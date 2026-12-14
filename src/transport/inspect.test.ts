import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { execFileSync } from 'child_process';
import { mkdirSync, mkdtempSync, readdirSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { DurableTasks, MemoryEventStore } from '../durable/index.js';
import { TransportService } from './service.js';
import { handleMcpMessage } from './mcp.js';
import { ProjectInspector, MAX_CONTENT_CHARS } from './inspect.js';

let dir: string;
const w = (rel: string, text: string): void => {
  mkdirSync(join(dir, rel, '..'), { recursive: true });
  writeFileSync(join(dir, rel), text);
};
const git = (...a: string[]): string => execFileSync('git', a, { cwd: dir, encoding: 'utf8', env: { ...process.env, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' } });

const INDEX = `# Stories

## Phase 1 — First

### ALPHA-001 — Alpha story
**Date:** 2026-01-01
**Status:** COMPLETED

Description of alpha.

**Acceptance Criteria:**
- it works

### ALPHA-001-b — Prefix sibling
**Status:** DRAFT

SIBLING-BODY

### BETA-002 — Beta story
**Date:** 2026-01-02
**Status:** IN PROGRESS
`;

beforeEach(() => {
  dir = realpathSync(mkdtempSync(join(tmpdir(), 'inspect-')));
  w('monolith.config.json', JSON.stringify({ project: { name: 'P' } }));
  w('.monolith/memory/working/story-index.md', INDEX);
  w('docs/adr/ADR-001-first.md', '---\nid: ADR-001\ntitle: First\nstatus: accepted\n---\n\n# ADR-001 First\n\nBody.\n');
  w('docs/adr/ADR-002-big.md', `---\nid: ADR-002\ntitle: Big\nstatus: accepted\n---\n\n${'x'.repeat(MAX_CONTENT_CHARS + 500)}\n`);
  w('.env', 'SECRET=hunter2\n');
  w('.monolith/memory/long-term/verification/EVD-0001.json', JSON.stringify({
    schema: 1, id: 'EVD-0001', storyId: 'ALPHA-001', command: 'pnpm test', result: 'fail', exitCode: null, provenance: 'REPORTED',
    source: 'monolith evidence report', recordedAt: '2026-01-01T00:00:00.000Z', gitHead: null, dirty: null, note: 'broke', durationMs: null,
  }));
  git('init', '-q', '-b', 'main');
  git('add', '-A');
  git('commit', '-qm', 'init');
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const ins = (): ProjectInspector => new ProjectInspector(dir);

describe('ProjectInspector', () => {
  it('lists and reads stories without inventing fields', () => {
    const l = ins().listStories({}) as any;
    expect(l.items.map((s: any) => s.id)).toEqual(['ALPHA-001', 'ALPHA-001-b', 'BETA-002']);
    expect(l.items[0]).toMatchObject({ title: 'Alpha story', status: 'COMPLETED', statusProvenance: 'REPORTED', path: '.monolith/memory/working/story-index.md' });
    expect((ins().listStories({ status: 'progress' }) as any).items.map((s: any) => s.id)).toEqual(['BETA-002']);
    expect((ins().listStories({ limit: 1 }) as any)).toMatchObject({ total: 3, truncated: true });
    const s = ins().getStory({ id: 'ALPHA-001' }) as any;
    expect(s.description).toContain('Description of alpha.');
    expect(s.description).not.toContain('Beta story');
    expect(s.description).not.toContain('SIBLING-BODY');
    expect(s.acceptanceCriteria).toContain('it works');
    expect(s.dependencies).toBeNull();
    expect(s.sourcePath).toBe('.monolith/memory/working/story-index.md');
  });

  it('lists and reads ADRs; truncates large content and flags it', () => {
    expect((ins().listAdrs({}) as any).items.map((a: any) => a.id)).toEqual(['ADR-001', 'ADR-002']);
    const a = ins().getAdr({ id: 'ADR-001' }) as any;
    expect(a).toMatchObject({ id: 'ADR-001', sourcePath: 'docs/adr/ADR-001-first.md', truncated: false });
    expect(a.content).toContain('Body.');
    const big = ins().getAdr({ id: 'ADR-002' }) as any;
    expect(big.truncated).toBe(true);
    expect(big.content.length).toBe(MAX_CONTENT_CHARS);
    expect(big.totalChars).toBeGreaterThan(MAX_CONTENT_CHARS);
  });

  it('rejects unknown and malformed ids, including traversal and absolute paths', () => {
    expect(() => ins().getStory({ id: 'NOPE-9' })).toThrow(/no such story/);
    expect(() => ins().getAdr({ id: 'ADR-999' })).toThrow(/no such ADR/);
    expect(() => ins().getEvidence({ id: 'EVD-9999' })).toThrow(/no such evidence/);
    for (const bad of ['../../.env', '/etc/passwd', 'ADR-001/../..', '..', '', 5, null, 'ADR-1.md']) {
      expect(() => ins().getAdr({ id: bad })).toThrow(/valid identifier/);
      expect(() => ins().getEvidence({ id: bad })).toThrow(/valid identifier/);
    }
    for (const bad of ['../../.env', '/etc/passwd', 'a/b', '..']) expect(() => ins().getStory({ id: bad })).toThrow(/valid identifier/);
    expect(() => ins().listStories({ limit: 0 })).toThrow(/limit/);
  });

  it('never serves a symlinked ADR (symlink escape) or the .env file', () => {
    const outside = realpathSync(mkdtempSync(join(tmpdir(), 'inspect-out-')));
    try {
      writeFileSync(join(outside, 'secret.md'), '---\nid: ADR-003\ntitle: S\nstatus: x\n---\nTOP SECRET');
      symlinkSync(join(outside, 'secret.md'), join(dir, 'docs/adr/ADR-003-link.md'));
      const all = JSON.stringify([ins().listAdrs({}), ...['ADR-001', 'ADR-002'].map((id) => ins().getAdr({ id }))]);
      expect(all).not.toContain('TOP SECRET');
      expect(() => ins().getAdr({ id: 'ADR-003' })).toThrow(/no such ADR/);
      expect(all).not.toContain('hunter2');
    } finally {
      rmSync(outside, { recursive: true, force: true });
    }
  });

  it('shows evidence as recorded: REPORTED is not verification, failures are not hidden', () => {
    const l = ins().listEvidence({}) as any;
    expect(l.items[0]).toMatchObject({ id: 'EVD-0001', result: 'fail', provenance: 'REPORTED', independentlyVerified: false });
    expect(JSON.stringify(l)).not.toContain(dir);
    expect((ins().getEvidence({ id: 'EVD-0001' }) as any).note).toBe('broke');
    expect((ins().listEvidence({ result: 'pass' }) as any).items).toEqual([]);
  });

  it('reports git state read-only, as aggregates, without file names or absolute paths', () => {
    w('untracked-secret-name.txt', 'x');
    const before = git('status', '--porcelain=v1');
    const g = ins().getGitState() as any;
    expect(g).toMatchObject({ available: true, branch: 'main', changes: { untracked: 1, tracked: 0, clean: false } });
    expect(g.head).toBe(git('rev-parse', 'HEAD').trim());
    const text = JSON.stringify(g);
    expect(text).not.toContain('untracked-secret-name');
    expect(text).not.toContain(dir);
    expect(git('status', '--porcelain=v1')).toBe(before); // nothing changed
    expect(readdirSync(dir)).toContain('untracked-secret-name.txt');
  });

  it('counts a rename once', () => {
    git('mv', 'docs/adr/ADR-001-first.md', 'docs/adr/ADR-001-renamed.md');
    expect((ins().getGitState() as any).changes).toMatchObject({ tracked: 1, staged: 1, untracked: 0 });
  });

  it('reports git as unavailable outside a repository', () => {
    const plain = realpathSync(mkdtempSync(join(tmpdir(), 'inspect-nogit-')));
    try {
      expect(new ProjectInspector(plain).getGitState()).toEqual({ available: false });
    } finally {
      rmSync(plain, { recursive: true, force: true });
    }
  });

  it('gives project status with governance counts', () => {
    const s = ins().getProjectStatus() as any;
    expect(s.name).toBe('P');
    expect(s.governance.counts).toBeDefined();
    expect(s.storiesInIndex).toBe(3);
  });
});

describe('MCP wiring', () => {
  const svc = new TransportService(new DurableTasks({ store: new MemoryEventStore() }));
  const call = async (name: string, args: unknown, inspector?: ProjectInspector): Promise<any> => {
    const r: any = await handleMcpMessage(svc, 'inst', { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }, inspector);
    return { isError: r.result.isError, data: JSON.parse(r.result.content[0].text) };
  };
  it('serves inspection tools and returns fixed error codes with no paths', async () => {
    expect((await call('list_stories', {}, ins())).data.total).toBe(3);
    const bad = await call('get_adr', { id: '../../.env' }, ins());
    expect(bad).toMatchObject({ isError: true, data: { error: 'INVALID_INPUT' } });
    expect(JSON.stringify(bad)).not.toContain(dir);
    expect(await call('get_story', { id: 'NOPE-1' }, ins())).toMatchObject({ isError: true, data: { error: 'NOT_FOUND' } });
  });
  it('answers INSPECTION_UNAVAILABLE when no inspector is configured', async () => {
    expect(await call('get_git_state', {})).toMatchObject({ isError: true, data: { error: 'INSPECTION_UNAVAILABLE' } });
  });
  it('advertises every inspection tool as read-only', async () => {
    const r: any = await handleMcpMessage(svc, 'inst', { jsonrpc: '2.0', id: 1, method: 'tools/list' });
    const names = ['get_project_status', 'list_stories', 'get_story', 'list_adrs', 'get_adr', 'list_evidence', 'get_evidence', 'get_git_state'];
    for (const n of names) expect(r.result.tools.find((t: any) => t.name === n)?.annotations.readOnlyHint).toBe(true);
  });
});
