import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { execFileSync } from 'child_process';
import { createHash } from 'crypto';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { DurableTasks, MemoryEventStore } from '../durable/index.js';
import { trustedDirectoryTarget } from '../coordinatorium/state-keeper.js';
import { startMission, finishMission } from '../coordinatorium/mission.js';
import { createCheckpoint } from '../coordinatorium/checkpoint.js';
import { TransportService } from './service.js';
import { handleMcpMessage, TOOLS } from './mcp.js';
import { ProjectInspector } from './inspect.js';
import { TodoTools } from './todo.js';

let dir: string;
let svc: TransportService;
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

**Acceptance Criteria:**
- it works

### BETA-002 — Beta story
**Date:** 2026-01-02
**Status:** IN PROGRESS
`;

beforeEach(async () => {
  dir = realpathSync(mkdtempSync(join(tmpdir(), 'observer-')));
  w('monolith.config.json', JSON.stringify({ project: { name: 'P' } }));
  w('.monolith/memory/working/story-index.md', INDEX);
  w('docs/adr/ADR-001-first.md', '---\nid: ADR-001\ntitle: First\nstatus: accepted\n---\n\n# ADR-001\n');
  w('docs/adr/ADR-003-open.md', '---\nid: ADR-003\ntitle: Open question\nstatus: proposed\n---\n\n# ADR-003\n');
  w('.env', 'SECRET=hunter2\n');
  w('.monolith/memory/long-term/verification/EVD-0001.json', JSON.stringify({
    schema: 1, id: 'EVD-0001', storyId: 'ALPHA-001', command: 'pnpm test', result: 'fail', exitCode: null, provenance: 'REPORTED',
    source: 'monolith evidence report', recordedAt: '2026-01-01T00:00:00.000Z', gitHead: null, dirty: null, note: 'broke', durationMs: null,
  }));
  git('init', '-q', '-b', 'main');
  git('add', '-A');
  git('commit', '-qm', 'init');
  // In a git repository the Mission state lives in <git-common-dir>/monolith (shared by worktrees).
  mkdirSync(join(dir, '.git', 'monolith'), { recursive: true });
  const target = trustedDirectoryTarget(join(dir, '.git', 'monolith'));
  await startMission(target, { title: 'First mission', system: 'cli', storyId: 'BETA-002' });
  await startMission(target, { title: 'Second mission', system: 'cli', storyId: 'BETA-002' });
  await startMission(target, { title: 'Old one', system: 'cli' });
  await createCheckpoint(target, 'MIS-0001', { summary: 'did half', remainingSteps: ['finish the rest'] });
  await finishMission(target, 'MIS-0003', { result: 'completed', summary: 'done' });
  svc = new TransportService(new DurableTasks({ store: new MemoryEventStore() }));
  await svc.publish({ title: 'Needs approval', instructions: 'x', clientRef: 'r1', publisher: 'chatgpt' });
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const call = async (name: string, args: unknown = {}, wired = true): Promise<{ isError?: boolean; data: any }> => {
  const r: any = await handleMcpMessage(svc, 'inst', { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } },
    wired ? new ProjectInspector(dir, undefined, svc) : undefined, wired ? new TodoTools(dir) : undefined);
  return { isError: r.result.isError, data: JSON.parse(r.result.content[0].text) };
};

function snapshot(root: string): Record<string, string> {
  const out: Record<string, string> = {};
  const walk = (d: string): void => {
    for (const n of readdirSync(d)) {
      if (n === '.git') continue;
      const p = join(d, n);
      if (statSync(p).isDirectory()) walk(p);
      else out[p.slice(root.length)] = createHash('sha256').update(readFileSync(p)).digest('hex');
    }
  };
  walk(root);
  return out;
}

describe('missions', () => {
  it('lists, filters and hides absolute paths', async () => {
    const all = (await call('list_missions')).data;
    expect(all.total).toBe(3);
    expect(all.items.map((m: any) => m.id)).toEqual(['MIS-0003', 'MIS-0002', 'MIS-0001'].sort().reverse());
    expect((await call('list_missions', { status: 'in_progress' })).data.total).toBe(2);
    expect((await call('list_missions', { storyId: 'BETA-002' })).data.items.map((m: any) => m.id).sort()).toEqual(['MIS-0001', 'MIS-0002']);
    expect((await call('list_missions', { limit: 1 })).data).toMatchObject({ truncated: true });
    expect((await call('list_missions', { status: 'bogus' })).data.error).toBe('INVALID_INPUT');
    expect(JSON.stringify(all)).not.toContain(dir);
  });
  it('gets one mission with checkpoints, transitions and historical remaining steps', async () => {
    const m = (await call('get_mission', { id: 'MIS-0001' })).data;
    expect(m).toMatchObject({ lifecycleState: 'in_progress', storyId: 'BETA-002', goal: null, checkpointCount: 1 });
    expect(m.remainingSteps).toMatchObject({ historical: true, steps: ['finish the rest'] });
    expect(m.transitions.map((t: any) => t.kind)).toEqual(['mission_started', 'checkpoint']);
    const done = (await call('get_mission', { id: 'MIS-0003' })).data;
    expect(done).toMatchObject({ lifecycleState: 'completed', remainingSteps: null, finalSummary: 'done' });
    expect((await call('get_mission', { id: 'MIS-9999' })).data.error).toBe('NOT_FOUND');
    for (const bad of ['../../.env', 'MIS-1; rm', '', 5]) expect((await call('get_mission', { id: bad })).data.error).toBe('INVALID_INPUT');
    expect(JSON.stringify(m)).not.toContain(dir);
  });
});

describe('blockers, activity, status', () => {
  it('separates blockers from attention and owner decisions, and reports unknowns', async () => {
    const b = (await call('get_blockers')).data;
    expect(Array.isArray(b.blockers)).toBe(true);
    expect(b.attention.failedEvidence.map((e: any) => e.id)).toEqual(['EVD-0001']);
    expect(b.attention.stateConflicts).toEqual([{ storyId: 'BETA-002', missionIds: ['MIS-0001', 'MIS-0002'], issue: expect.any(String) }]);
    expect(b.awaitingOwner.proposedAdrs.map((a: any) => a.id)).toEqual(['ADR-003']);
    expect(b.awaitingOwner.transportTasksAwaitingApproval).toHaveLength(1);
    expect(b.unfinishedAcceptanceCriteria.status).toBe('unknown');
    expect(b.blockers.every((x: any) => x.source === 'governance')).toBe(true);
    const noTransport = (await call('get_blockers')).data; // same inspector shape, checked below without transport
    expect(noTransport.observedAt).toBeDefined();
    const bare = new ProjectInspector(dir);
    expect(((await bare.getBlockers()) as any).awaitingOwner.transportTasksAwaitingApproval).toBe('unknown');
  });
  it('lists recent activity newest first with an explicit incompleteness note', async () => {
    const a = (await call('get_recent_activity')).data;
    const kinds = new Set(a.items.map((e: any) => e.kind));
    for (const k of ['mission_started', 'mission_checkpoint', 'mission_completed', 'evidence_recorded', 'transport_task_published']) expect(kinds.has(k), k).toBe(true);
    const times = a.items.map((e: any) => e.at);
    expect([...times].sort().reverse()).toEqual(times);
    expect(a.incomplete.join(' ')).toMatch(/Story transitions/);
    const future = (await call('get_recent_activity', { since: '2999-01-01T00:00:00Z' })).data;
    expect(future.total).toBe(0);
    expect((await call('get_recent_activity', { since: 'yesterday-ish' })).data.error).toBe('INVALID_INPUT');
    expect((await call('get_recent_activity', { limit: 2 })).data).toMatchObject({ truncated: true });
  });
  it('extends project status without dropping existing fields', async () => {
    const s = (await call('get_project_status')).data;
    expect(s).toMatchObject({ name: 'P', storiesInIndex: 2, storiesByStatus: { COMPLETED: 1, 'IN PROGRESS': 1 }, pendingAcceptance: 0, pendingOwnerApproval: 1 });
    expect(s.git).toMatchObject({ branch: 'main' });
    expect(s.activeMissionCount).toBe(2);
    expect(typeof s.knownBlockerCount).toBe('number');
    expect(s.dataAsOf).toBeDefined();
  });
});

describe('read-only guarantee and Agent Transport compatibility', () => {
  it('no read tool changes the project files or the Durable state', async () => {
    const before = snapshot(dir);
    const tasksBefore = JSON.stringify(await svc.list());
    for (const [n, a] of [['get_project_status', {}], ['list_missions', {}], ['get_mission', { id: 'MIS-0001' }], ['get_blockers', {}], ['get_recent_activity', {}],
      ['list_stories', {}], ['get_story', { id: 'ALPHA-001' }], ['list_evidence', {}], ['get_evidence', { id: 'EVD-0001' }], ['list_adrs', {}], ['get_git_state', {}], ['list_todos', {}]] as const) {
      expect((await call(n, a)).isError, n).toBeUndefined();
    }
    expect(snapshot(dir)).toEqual(before);
    expect(JSON.stringify(await svc.list())).toBe(tasksBefore);
  });
  it('declares create_todo as the only write tool among the new ones, and keeps every transport tool', () => {
    const ro = (n: string) => (TOOLS.find((t) => t.name === n) as any).annotations.readOnlyHint;
    expect(ro('create_todo')).toBe(false);
    for (const n of ['list_missions', 'get_mission', 'get_blockers', 'get_recent_activity', 'list_todos', 'get_todo']) expect(ro(n), n).toBe(true);
    const names = TOOLS.map((t) => t.name);
    for (const n of ['publish_task', 'get_task', 'list_tasks', 'get_report', 'get_report_history', 'get_review_state', 'submit_review_feedback', 'accept_report', 'instance_info']) expect(names).toContain(n);
  });
  it('transport tools still work with the extra tools wired', async () => {
    const p = await call('publish_task', { title: 'T', instructions: 'I', clientRef: 'again' });
    expect(p.isError).toBeUndefined();
    expect((await call('list_tasks')).data).toHaveLength(2);
  });
});

describe('TODO over MCP', () => {
  const args = (o: Record<string, unknown> = {}) => ({ operationId: 'op-1', title: 'Register Review Gate', description: 'Deferred work.', todoType: 'feature', priority: 'deferred', source: 'chatgpt', evidence: ['EVD-0001'], ...o });
  it('creates, reads, lists and repeats idempotently; it is a proposal and starts nothing', async () => {
    const missionsBefore = (await call('list_missions')).data.total;
    const tasksBefore = (await svc.list()).length;
    const c = await call('create_todo', args());
    expect(c.isError).toBeUndefined();
    expect(c.data).toMatchObject({ saved: true, created: true, proposal: true, status: 'inbox', todoType: 'feature', priority: 'deferred', evidence: ['EVD-0001'] });
    expect(c.data.note).toMatch(/not an approved/i);
    const id = c.data.id;
    expect((await call('get_todo', { id })).data).toMatchObject({ id, title: 'Register Review Gate', description: 'Deferred work.' });
    const l = (await call('list_todos')).data;
    expect(l.items.map((t: any) => t.id)).toEqual([id]);
    const again = await call('create_todo', args());
    expect(again.data).toMatchObject({ saved: true, created: false, id });
    expect((await call('list_todos')).data.total).toBe(1);
    expect((await call('list_todos', { priority: 'high' })).data.total).toBe(0);
    expect((await call('list_missions')).data.total).toBe(missionsBefore);
    expect((await svc.list()).length).toBe(tasksBefore);
    expect(JSON.stringify(c)).not.toContain(dir);
  });
  it('a repeat of a registered operationId succeeds even if the Evidence file is gone later', async () => {
    const first = await call('create_todo', args());
    rmSync(join(dir, '.monolith/memory/long-term/verification/EVD-0001.json'));
    const again = await call('create_todo', args());
    expect(again.data).toMatchObject({ saved: true, created: false, id: first.data.id });
    expect((await call('create_todo', args({ operationId: 'op-new' }))).data.error).toBe('INVALID_INPUT');
  });
  it('does not accept a corrupt or foreign Evidence file as existing', async () => {
    const ev = join(dir, '.monolith/memory/long-term/verification');
    writeFileSync(join(ev, 'EVD-0005.json'), 'not json at all');
    writeFileSync(join(ev, 'EVD-0006.json'), '{}');
    for (const id of ['EVD-0005', 'EVD-0006']) expect((await call('create_todo', args({ operationId: `op-${id}`, evidence: [id] }))).data.error, id).toBe('INVALID_INPUT');
    expect((await call('list_todos')).data.total).toBe(0);
  });
  it('hides the TODO tools from tools/list when they are not enabled', async () => {
    const listed = async (todos?: TodoTools) => ((await handleMcpMessage(svc, 'inst', { jsonrpc: '2.0', id: 1, method: 'tools/list' }, undefined, todos)) as any).result.tools.map((t: any) => t.name);
    expect(await listed()).not.toContain('create_todo');
    expect(await listed(new TodoTools(dir))).toContain('create_todo');
    expect(await listed()).toContain('publish_task');
  });
  it('refuses a reused operationId with different content', async () => {
    await call('create_todo', args());
    const r = await call('create_todo', args({ priority: 'high' }));
    expect(r).toMatchObject({ isError: true, data: { error: 'CONFLICT' } });
    expect((await call('list_todos')).data.total).toBe(1);
  });
  it('validates input and writes nothing on failure', async () => {
    const before = snapshot(dir);
    const bad: Array<[string, Record<string, unknown>]> = [
      ['unknown evidence', args({ evidence: ['EVD-9999'] })], ['bad evidence shape', args({ evidence: ['../../.env'] })], ['bad type', args({ todoType: 'epic' })],
      ['bad priority', args({ priority: 'asap' })], ['empty title', args({ title: ' ' })], ['bad operationId', args({ operationId: '../x' })],
      ['unknown argument (path)', { ...args(), path: '/etc/passwd' }], ['missing operationId', { ...args(), operationId: undefined }],
    ];
    for (const [n, a] of bad) {
      const r = await call('create_todo', a);
      expect(r.isError, n).toBe(true);
      expect(r.data.error, n).toBe('INVALID_INPUT');
      expect(JSON.stringify(r), n).not.toContain(dir);
    }
    expect(snapshot(dir)).toEqual(before);
  });
  it('get_todo rejects bad ids, hides ordinary ideas and unknown ids', async () => {
    for (const bad of ['../../.env', 'IDEA-1', 'MIS-0001', 7]) expect((await call('get_todo', { id: bad })).data.error, String(bad)).toBe('INVALID_INPUT');
    expect((await call('get_todo', { id: 'IDEA-999' })).data.error).toBe('NOT_FOUND');
    const { addIdea, ideaStore } = await import('../ideas/index.js');
    const plain = addIdea(ideaStore(dir), { title: 'plain', description: 'idea' }).idea.id;
    expect((await call('get_todo', { id: plain })).data.error).toBe('NOT_FOUND');
    expect((await call('list_todos')).data.total).toBe(0);
  });
  it('answers TODO_UNAVAILABLE when not wired and survives a restart (fresh tools instance)', async () => {
    expect((await call('create_todo', args(), false)).data.error).toBe('TODO_UNAVAILABLE');
    const id = (await call('create_todo', args())).data.id;
    expect(new TodoTools(dir).get({ id })).toMatchObject({ id });
  });
});
