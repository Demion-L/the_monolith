import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createHash } from 'crypto';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { addIdea, addTodo, getIdea, getTodo, ideaStore, listIdeas, listTodos } from './store.js';
import { parseIdea, serializeIdea } from './format.js';
import { IdeaError } from './types.js';

let base: string;
let project: string;
let ideasDir: string;

beforeEach(() => {
  base = mkdtempSync(join(tmpdir(), 'monolith-todo-'));
  project = join(base, 'project');
  ideasDir = join(project, '.monolith', 'memory', 'long-term', 'ideas');
  mkdirSync(join(project, '.monolith'), { recursive: true });
});
afterEach(() => rmSync(base, { recursive: true, force: true }));

const todo = (over: Record<string, unknown> = {}) => ({
  title: 'Add Review Gate',
  description: 'Register the deferred Review Gate v1 work.',
  todo: { operationId: 'op-review-gate-1', todoType: 'feature' as const, priority: 'deferred' as const, source: 'chatgpt', evidence: ['EVD-0001'], ...over },
});
const code = (fn: () => unknown): string | undefined => {
  try { fn(); } catch (e) { return (e as IdeaError).code; }
  return undefined;
};

describe('TODO in the Idea Store', () => {
  it('creates a durable proposal record with all fields and reads it back through a fresh store', () => {
    const r = addTodo(ideaStore(project), todo());
    expect(r.created).toBe(true);
    expect(r.idea.id).toMatch(/^IDEA-\d{3,}$/);
    expect(r.idea.status).toBe('inbox');
    expect(r.idea.todo).toMatchObject({ todoType: 'feature', priority: 'deferred', source: 'chatgpt', evidence: ['EVD-0001'], proposal: true });
    const again = getTodo(ideaStore(project), r.idea.id); // new store instance: persisted on disk
    expect(again).toEqual(r.idea);
    expect(listTodos(ideaStore(project)).map((t) => t.id)).toEqual([r.idea.id]);
  });

  it('is idempotent: same operationId and content creates no second record', () => {
    const s = ideaStore(project);
    const a = addTodo(s, todo());
    const files = readdirSync(ideasDir).sort();
    const b = addTodo(s, todo({ evidence: ['EVD-0001'] }));
    expect(b.created).toBe(false);
    expect(b.idea.id).toBe(a.idea.id);
    expect(readdirSync(ideasDir).sort()).toEqual(files);
    expect(listTodos(s)).toHaveLength(1);
  });

  it('refuses the same operationId with different content and writes nothing', () => {
    const s = ideaStore(project);
    addTodo(s, todo());
    const before = readdirSync(ideasDir).sort();
    expect(code(() => addTodo(s, todo({ priority: 'high' })))).toBe('IDEA_CONFLICT');
    expect(code(() => addTodo(s, { ...todo(), title: 'Different' }))).toBe('IDEA_CONFLICT');
    expect(readdirSync(ideasDir).sort()).toEqual(before);
  });

  it('a different operationId creates a new record', () => {
    const s = ideaStore(project);
    const a = addTodo(s, todo());
    const b = addTodo(s, todo({ operationId: 'op-2' }));
    expect(b.created).toBe(true);
    expect(b.idea.id).not.toBe(a.idea.id);
  });

  it('creates nothing but the idea file, its id marker and its operation claim (no Mission, Story or state)', () => {
    addTodo(ideaStore(project), todo());
    expect(readdirSync(join(project, '.monolith')).sort()).toEqual(['memory']);
    expect(readdirSync(join(project, '.monolith', 'memory')).sort()).toEqual(['long-term']);
    expect(readdirSync(ideasDir).sort()).toEqual(['.ids', '.ops', 'IDEA-001.md']);
  });

  it('ordinary ideas are unchanged: no TODO keys, not listed as TODOs, getTodo says not found', () => {
    const s = ideaStore(project);
    const i = addIdea(s, { title: 'plain', description: 'just an idea' });
    expect(i.created).toBe(true);
    const text = readFileSync(join(ideasDir, 'IDEA-001.md'), 'utf8');
    expect(text).not.toMatch(/kind:|operationId|proposal/);
    expect(i.idea.todo).toBeUndefined();
    addTodo(s, todo());
    expect(listTodos(s).map((t) => t.id)).toEqual(['IDEA-002']);
    expect(listIdeas(s)).toHaveLength(2);
    expect(code(() => getTodo(s, 'IDEA-001'))).toBe('IDEA_NOT_FOUND');
    expect(getIdea(s, 'IDEA-002').todo?.operationId).toBe('op-review-gate-1');
  });

  it('serialization round-trips and an ordinary idea file parses unchanged', () => {
    const r = addTodo(ideaStore(project), { ...todo({ project: 'MONOLITH' }), context: 'ctx "quoted"' });
    expect(parseIdea(r.idea.id, serializeIdea(r.idea))).toEqual(r.idea);
  });

  it('validates input fixed-schema and writes nothing on failure', () => {
    const s = ideaStore(project);
    const bad: Array<Record<string, unknown>> = [
      { operationId: '' }, { operationId: '../etc/passwd' }, { operationId: 'x'.repeat(129) }, { operationId: 'has space' },
      { todoType: 'nope' }, { priority: 'urgent' }, { source: '' }, { source: 'a\nb' }, { source: 'x'.repeat(201) },
      { project: 'p\u0000' }, { evidence: ['../x'] }, { evidence: ['EVD-0001', 'EVD-0001'] }, { evidence: Array.from({ length: 21 }, (_, i) => `EVD-${String(i + 1).padStart(4, '0')}`) },
      { evidence: 'EVD-0001' },
    ];
    for (const o of bad) expect(code(() => addTodo(s, todo(o))), JSON.stringify(o)).toBe('IDEA_INVALID_INPUT');
    expect(code(() => addTodo(s, { title: ' ', description: 'd', todo: todo().todo }))).toBe('IDEA_INVALID_INPUT');
    expect(existsSync(ideasDir)).toBe(false);
  });

  it('an uninitialised project is refused, not invented', () => {
    expect(code(() => addTodo(ideaStore(base), todo()))).toBe('IDEA_NOT_INITIALIZED');
  });

  it('a corrupted TODO file is reported as corrupt, not silently accepted', () => {
    addTodo(ideaStore(project), todo());
    const f = join(ideasDir, 'IDEA-001.md');
    writeFileSync(f, readFileSync(f, 'utf8').replace('proposal: true', 'proposal: false'));
    expect(code(() => getTodo(ideaStore(project), 'IDEA-001'))).toBe('IDEA_CORRUPT');
    writeFileSync(f, readFileSync(f, 'utf8').replace('proposal: false', 'proposal: true').replace('todoType: feature', 'todoType: bogus'));
    expect(code(() => getTodo(ideaStore(project), 'IDEA-001'))).toBe('IDEA_CORRUPT');
  });

  it('ignores a foreign `kind` key: an ordinary idea with kind: note stays readable', () => {
    const s = ideaStore(project);
    addIdea(s, { title: 'plain', description: 'x' });
    const f = join(ideasDir, 'IDEA-001.md');
    writeFileSync(f, readFileSync(f, 'utf8').replace('status: inbox', 'kind: note\nstatus: inbox'));
    expect(getIdea(s, 'IDEA-001').todo).toBeUndefined();
  });

  it('a fresh claim without a record is refused with a retry message; a stale one is taken over', () => {
    const s = ideaStore(project);
    addTodo(s, todo({ operationId: 'seed' })); // creates .ops
    const marker = join(ideasDir, '.ops', createHash('sha256').update('op-dead').digest('hex').slice(0, 32));
    writeFileSync(marker, 'claimed\n');
    expect(code(() => addTodo(s, todo({ operationId: 'op-dead' })))).toBe('IDEA_CONFLICT');
    expect(listTodos(s)).toHaveLength(1);
    const old = new Date(Date.now() - 120_000);
    utimesSync(marker, old, old);
    const r = addTodo(s, todo({ operationId: 'op-dead' }));
    expect(r.created).toBe(true);
    expect(listTodos(s)).toHaveLength(2);
  });

  it('a claim whose mtime is in the future is also treated as stale', () => {
    const s = ideaStore(project);
    addTodo(s, todo({ operationId: 'seed' }));
    const marker = join(ideasDir, '.ops', createHash('sha256').update('op-future').digest('hex').slice(0, 32));
    writeFileSync(marker, 'claimed\n');
    const future = new Date(Date.now() + 3_600_000);
    utimesSync(marker, future, future);
    expect(addTodo(s, todo({ operationId: 'op-future' })).created).toBe(true);
    expect(readdirSync(join(ideasDir, '.ops')).filter((n) => n.includes('.stale.'))).toEqual([]);
  });
});
