import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { spawn } from 'child_process';
import { tmpdir } from 'os';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
import ts from 'typescript';

// Real, independent OS processes registering the SAME TODO operationId at the same time (same technique as
// ideas-concurrency.test.ts: sources transpiled once to .mjs, children need no loader).
const here = dirname(fileURLToPath(import.meta.url));
let work: string;
let modules: string;

function transpile(src: string, dest: string, rewrite: (code: string) => string): void {
  const out = ts.transpileModule(readFileSync(src, 'utf8'), { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 }, fileName: src }).outputText;
  writeFileSync(dest, rewrite(out), 'utf8');
}

beforeAll(() => {
  work = mkdtempSync(join(tmpdir(), 'monolith-todo-conc-'));
  modules = join(work, 'modules');
  mkdirSync(modules);
  const mjs = (code: string) => code.replace(/(from\s+')(\.\/[\w-]+)\.js(')/g, '$1$2.mjs$3').replace(/'\.\.\/root\/index\.js'/g, "'./root.mjs'");
  for (const m of ['types', 'format', 'store']) transpile(join(here, `${m}.ts`), join(modules, `${m}.mjs`), mjs);
  transpile(join(here, '..', 'root', 'index.ts'), join(modules, 'root.mjs'), mjs);
  transpile(join(here, '..', 'root', 'safe-write.ts'), join(modules, 'safe-write.mjs'), mjs);
  transpile(join(here, '..', 'root', 'write-artifacts.ts'), join(modules, 'write-artifacts.mjs'), mjs);
  writeFileSync(
    join(modules, 'child.mjs'),
    `import { ideaStore, addTodo } from './store.mjs';
const [dir, op, title] = process.argv.slice(2);
try {
  const r = addTodo(ideaStore(dir), { title, description: 'concurrent', todo: { operationId: op, todoType: 'chore', priority: 'low', source: 'test' } });
  console.log(JSON.stringify({ id: r.idea.id, created: r.created }));
} catch (e) { console.log(JSON.stringify({ error: e.code })); }
`,
    'utf8',
  );
});
afterAll(() => rmSync(work, { recursive: true, force: true }));

type Out = { id?: string; created?: boolean; error?: string };
function run(project: string, op: string, title: string): Promise<Out> {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [join(modules, 'child.mjs'), project, op, title]);
    let out = '';
    child.stdout.on('data', (d) => (out += d));
    child.on('close', () => resolve(JSON.parse(out.trim() || '{"error":"NO_OUTPUT"}') as Out));
  });
}

describe('concurrent TODO registration across processes', () => {
  it('one operationId from many processes creates exactly one record; all callers get the same id', async () => {
    const project = join(work, 'p1');
    mkdirSync(join(project, '.monolith'), { recursive: true });
    const results = await Promise.all(Array.from({ length: 10 }, () => run(project, 'op-same', 'T')));
    expect(results.every((r) => r.error === undefined), JSON.stringify(results)).toBe(true);
    expect(new Set(results.map((r) => r.id)).size).toBe(1);
    expect(results.filter((r) => r.created).length).toBe(1);
    const dir = join(project, '.monolith', 'memory', 'long-term', 'ideas');
    expect(readdirSync(dir).filter((f) => f.endsWith('.md'))).toEqual(['IDEA-001.md']);
  }, 60_000);

  it('same operationId with different content from racing processes: one record, the other side is a conflict', async () => {
    const project = join(work, 'p2');
    mkdirSync(join(project, '.monolith'), { recursive: true });
    const results = await Promise.all(['A', 'B', 'A', 'B', 'A', 'B'].map((t) => run(project, 'op-diff', t)));
    const dir = join(project, '.monolith', 'memory', 'long-term', 'ideas');
    expect(readdirSync(dir).filter((f) => f.endsWith('.md'))).toHaveLength(1);
    expect(results.filter((r) => r.created).length).toBe(1);
    expect(results.every((r) => r.id !== undefined || r.error === 'IDEA_CONFLICT'), JSON.stringify(results)).toBe(true);
  }, 60_000);

  it('distinct operationIds in parallel get distinct ids', async () => {
    const project = join(work, 'p3');
    mkdirSync(join(project, '.monolith'), { recursive: true });
    const results = await Promise.all(Array.from({ length: 8 }, (_, i) => run(project, `op-${i}`, `T${i}`)));
    expect(new Set(results.map((r) => r.id)).size).toBe(8);
    expect(results.every((r) => r.created)).toBe(true);
  }, 60_000);
});
