/**
 * ADR-029: retroactive finalization that preserves the active Story.
 */
import { afterEach, describe, expect, it } from 'vitest';
import * as fs from 'fs';
import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { scaffoldInstance } from '../init/scaffold.js';
import type { ProjectConfig } from '../init/types.js';
import type { AssessedEvidence } from '../handover/evidence.js';
import { applyFinalization, planFinalization } from './core.js';
import { parseProposal, type ExpectedCurrentStory, type FinalizationProposal } from './proposal.js';
import { applyCampaign, parseManifest, planCampaign, type CampaignDeps, type CampaignManifest } from './campaign.js';

const dirs: string[] = [];
afterEach(() => { while (dirs.length) rmSync(dirs.pop()!, { recursive: true, force: true }); });

const CONFIG: ProjectConfig = { projectName: 'keep', language: 'typescript', packageManager: 'pnpm', aiTool: 'claude', finalizationProtocol: 'finalize-story', protocols: ['finalize-story'], monolithRoot: '.monolith' };
const ACTIVE = '.monolith/memory/working/active.md';
// Deliberately irregular bytes: trailing spaces, no blank line before the field, a comment, a tab.
const SECTION = '## Current Story\n**Story:** BETA-1 — open work   \n<!-- note: do not touch -->\n\n\tindented line\n\n';

const read = (d: string, rel: string): string => readFileSync(join(d, rel), 'utf8');
const write = (d: string, rel: string, s: string): void => writeFileSync(join(d, rel), s);
const currentSection = (s: string): string => /## Current Story[\s\S]*?(?=\r?\n(?:## |---))/.exec(s)![0];

async function instance(section = SECTION, eol = '\n'): Promise<string> {
  const dir = mkdtempSync(join(tmpdir(), 'monolith-preserve-'));
  dirs.push(dir);
  await scaffoldInstance(dir, CONFIG);
  write(dir, 'monolith.config.json', JSON.stringify(CONFIG, null, 2));
  const next = read(dir, ACTIVE).replace(/## Current Story[\s\S]*?(?=\n---|\n## )/, () => section);
  write(dir, ACTIVE, next.replace(/\n/g, eol));
  const att = (k: string, id: string): string => `---\ntype: working\nid: ${k}\n---\n\n## Last\n\n**Status:** PASS\n**Date:** 2026-11-02\n**Story:** ${id} — x\n`;
  for (const k of ['integrity-result', 'governance-result']) write(dir, `.monolith/memory/working/${k}.md`, att(k, 'A-1'));
  return dir;
}

const raw = (id: string, expected: unknown): Record<string, unknown> => ({
  schemaVersion: 1,
  story: { id, title: `Story ${id}`, phase: 'phase-1', phaseHeading: 'Phase 1 — Test', slug: `story-${id.toLowerCase()}`, date: '2026-11-02' },
  expectedCurrentStory: expected,
  work: { objective: 'o', implementationSummary: 'i', filesChanged: ['a.ts'], tests: 't', keyDecisions: 'k', adrs: [], lessons: 'none' },
  summary: `Built ${id}.`,
  keyOutputs: ['src'],
  history: { phaseName: '1 — Test', decision: 'd', build: 'PASS' },
});
function proposal(id: string, expected: ExpectedCurrentStory = { preserve: 'BETA-1' }): FinalizationProposal {
  const parsed = parseProposal(raw(id, expected));
  if (!parsed.ok) throw new Error(parsed.errors.join('; '));
  return parsed.proposal;
}

function snapshot(dir: string): Record<string, string> {
  const out: Record<string, string> = {};
  const walk = (d: string): void => { for (const n of readdirSync(d)) { const p = join(d, n); if (statSync(p).isDirectory()) walk(p); else out[p.slice(dir.length)] = readFileSync(p, 'utf8'); } };
  walk(dir);
  return out;
}

describe('preserve: proposal', () => {
  it('accepts an exact other story id', () => {
    expect(proposal('A-1').expectedCurrentStory).toEqual({ preserve: 'BETA-1' });
  });

  it.each([
    ['the finalized story', { preserve: 'A-1' }],
    ['the finalized story in another case', { preserve: 'a-1' }],
    ['an empty id', { preserve: '' }],
    ['free text', { preserve: 'BETA-1 — open work' }],
    ['a non-string', { preserve: 1 }],
    ['a second key', { preserve: 'BETA-1', contains: 'A-1' }],
  ])('rejects %s', (_name, expected) => {
    expect(parseProposal(raw('A-1', expected)).ok).toBe(false);
  });
});

describe('preserve: single story', () => {
  it.each([['LF', '\n'], ['CRLF', '\r\n']])('keeps Current Story byte for byte (%s), writes Last Finalization, and repeats safely', async (_n, eol) => {
    const dir = await instance(SECTION, eol);
    const before = currentSection(read(dir, ACTIVE));
    const p = proposal('A-1');
    const plan = planFinalization(dir, p);
    expect(plan.status).toBe('READY');
    expect(plan.targets.find((t) => t.id === 'active')!.preview).toContain('## Current Story: unchanged (BETA-1 stays active)');
    expect((await applyFinalization(dir, p, plan.digest)).status).toBe('FINALIZED');
    const active = read(dir, ACTIVE);
    expect(currentSection(active)).toBe(before);
    expect(active).toContain('**Story:** A-1 — Story A-1');
    expect(read(dir, '.monolith/memory/working/story-index.md')).toContain('### A-1 — ');
    const snap = snapshot(dir);
    expect(planFinalization(dir, p).status).toBe('ALREADY_FINALIZED');
    expect((await applyFinalization(dir, p, 'anything')).status).toBe('ALREADY_FINALIZED');
    expect(snapshot(dir)).toEqual(snap);
  });

  it.each([
    ['another story is active', '## Current Story\n\n**Story:** OTHER-1 — x\n'],
    ['the id differs in case', '## Current Story\n\n**Story:** beta-1 — x\n'],
    ['the id is only a prefix', '## Current Story\n\n**Story:** BETA-10 — x\n'],
    ['the id is only in free text', '## Current Story\n\nWorking on BETA-1.\n'],
    ['the field is inside a comment', '## Current Story\n\n<!--\n**Story:** BETA-1 — x\n-->\n'],
    ['there is no active story', '## Current Story\n\nNo active story.\n'],
    ['two Story lines', '## Current Story\n\n**Story:** BETA-1 — x\n**Story:** OTHER-1 — y\n'],
    ['the field is an indented code block', '## Current Story\n\n    **Story:** BETA-1 — example only\n'],
    ['the field follows a tab', '## Current Story\n\n\t**Story:** BETA-1 — example only\n'],
    ['two Current Story sections', '## Current Story\n\n**Story:** BETA-1 — x\n\n## Current Story\n\n**Story:** BETA-1 — x\n'],
  ])('fails closed and writes nothing when %s', async (_name, section) => {
    const dir = await instance(section);
    const before = snapshot(dir);
    const plan = planFinalization(dir, proposal('A-1'));
    expect(plan.status).toBe('NOT_READY');
    expect(plan.checks.find((c) => c.id === 'expected-state')!.status).toBe('FAIL');
    expect((await applyFinalization(dir, proposal('A-1'), plan.digest)).status).toBe('REFUSED');
    expect(snapshot(dir)).toEqual(before);
  });

  it('refuses the old digest when the active story changes, or its section is edited, after plan', async () => {
    for (const change of [(s: string) => s.replace('BETA-1 —', 'BETA-2 —'), (s: string) => s.replace('open work', 'other work')]) {
      const dir = await instance();
      const plan = planFinalization(dir, proposal('A-1'));
      write(dir, ACTIVE, change(read(dir, ACTIVE)));
      const before = snapshot(dir);
      expect((await applyFinalization(dir, proposal('A-1'), plan.digest)).status).toBe('REFUSED');
      expect(snapshot(dir)).toEqual(before);
    }
  });

  it('checks the active story even when Last Finalization already names the story and other targets are pending', async () => {
    const dir = await instance();
    const index = '.monolith/memory/working/story-index.md';
    const clean = read(dir, index);
    const p = proposal('A-1');
    await applyFinalization(dir, p, planFinalization(dir, p).digest);
    write(dir, index, clean);
    const plan = planFinalization(dir, p);
    expect(plan.status).toBe('READY');
    write(dir, ACTIVE, read(dir, ACTIVE).replace('open work', 'other work'));
    expect((await applyFinalization(dir, p, plan.digest)).status).toBe('REFUSED');
    write(dir, ACTIVE, read(dir, ACTIVE).replace('BETA-1 —', 'OTHER-1 —'));
    expect(planFinalization(dir, p).status).toBe('NOT_READY');
    expect(read(dir, index)).toBe(clean);
  });

  it('refuses a write that would change how the preserved section reads', async () => {
    const dir = await instance();
    const s = read(dir, ACTIVE);
    const last = /## Last Finalization[\s\S]*?(?=\n(?:## |---))/.exec(s)![0];
    const moved = s.replace(last, '').replace('## Current Story', () => `${last}\n\n## Current Story`);
    write(dir, ACTIVE, moved);
    const p = proposal('A-1');
    p.story.title = 'open <!-- comment';
    const before = snapshot(dir);
    const plan = planFinalization(dir, p);
    expect(plan.status).toBe('NOT_READY');
    expect(plan.targets.find((t) => t.id === 'active')!.reason).toContain('preserved "## Current Story"');
    expect(snapshot(dir)).toEqual(before);
  });

  it('refuses a hand-built proposal that preserves the story it finalizes', async () => {
    const dir = await instance('## Current Story\n\n**Story:** A-1 — x\n');
    const p = { ...proposal('A-1'), expectedCurrentStory: { preserve: 'A-1' } };
    expect(planFinalization(dir, p).status).toBe('NOT_READY');
  });

  it('binds preserve into the digest and requires the approved digest', async () => {
    const dir = await instance();
    const a = planFinalization(dir, proposal('A-1'));
    const b = planFinalization(dir, proposal('A-1', { preserve: 'BETA-2' }));
    expect(a.digest).not.toBe(b.digest);
    const before = snapshot(dir);
    expect((await applyFinalization(dir, proposal('A-1'), b.digest)).status).toBe('REFUSED');
    expect((await applyFinalization(dir, proposal('A-1'), '')).status).toBe('REFUSED');
    expect(snapshot(dir)).toEqual(before);
  });

  it('a docUpdates entry cannot rewrite active.md around the guard', async () => {
    const dir = await instance();
    write(dir, 'monolith.config.json', JSON.stringify({ ...CONFIG, finalization: { allowedDocs: [ACTIVE] } }));
    const p = { ...proposal('A-1'), docUpdates: [{ path: ACTIVE, newContent: 'gone', reason: 'r' }] };
    expect(planFinalization(dir, p).status).toBe('NOT_READY');
  });

  // Each write after the first fails in turn (the n-th publish through link/rename), then plan + apply rolls forward.
  it.each([2, 3, 4])('an interruption at write %i leaves Current Story intact and rolls forward', async (n) => {
    const dir = await instance();
    const before = currentSection(read(dir, ACTIVE));
    const p = proposal('A-1');
    let writes = 0;
    const boom = (): void => { if (++writes === n) throw Object.assign(new Error('injected'), { code: 'EIO' }); };
    const r = await applyFinalization(dir, p, planFinalization(dir, p).digest, {
      ops: {
        linkSync: ((a: fs.PathLike, b: fs.PathLike) => { boom(); fs.linkSync(a, b); }) as typeof fs.linkSync,
        renameSync: ((a: fs.PathLike, b: fs.PathLike) => { boom(); fs.renameSync(a, b); }) as typeof fs.renameSync,
      },
    });
    expect(r.status).toBe('INCOMPLETE');
    expect(currentSection(read(dir, ACTIVE))).toBe(before);
    const again = planFinalization(dir, p);
    expect(again.status).toBe('READY');
    expect(again.partial).toBe(true);
    expect((await applyFinalization(dir, p, again.digest)).status).toBe('FINALIZED');
    expect(currentSection(read(dir, ACTIVE))).toBe(before);
    expect(read(dir, '.monolith/memory/working/story-index.md').match(/### A-1 — /g)).toHaveLength(1);
    expect(read(dir, '.monolith/memory/long-term/execution-history.md').match(/## A-1 — /g)).toHaveLength(1);
  });
});

const ev = (id: string): AssessedEvidence => ({
  record: { schema: 1, id, storyId: null, command: 'check', result: 'pass', exitCode: 0, provenance: 'OBSERVED', source: 'monolith evidence run', recordedAt: '2026-11-02T00:00:00.000Z', gitHead: 'a'.repeat(40), dirty: false, note: null, durationMs: 1 },
  freshness: 'REVISION_MATCH',
  reason: 'HEAD_MATCH_CLEAN',
  level: 'VERIFIED',
});
const deps: CampaignDeps = { evidence: () => [ev('EVD-0001'), ev('EVD-0002')], missions: async () => [], head: () => 'a'.repeat(40) };
function manifest(entries: Array<[string, ExpectedCurrentStory?]>): CampaignManifest {
  const ids = entries.map(([id]) => id);
  const r = parseManifest({
    schemaVersion: 1,
    campaign: { id: 'KEEP-1', title: 'Retroactive' },
    stories: entries.map(([id, e]) => ({ proposal: proposal(id, e) })),
    evidence: [{ kind: 'integrity', ids: ['EVD-0001'], covers: ids }, { kind: 'governance', ids: ['EVD-0002'], covers: ids }],
  });
  if (!r.ok) throw new Error(r.errors.join('; '));
  return r.manifest;
}
const three = (): CampaignManifest => manifest([['A-1'], ['B-1'], ['C-1']]);

describe('preserve: campaign', () => {
  it('finalizes every story around the active one, idempotently', async () => {
    const dir = await instance();
    const before = currentSection(read(dir, ACTIVE));
    const snap0 = snapshot(dir);
    const plan = await planCampaign(dir, three(), deps);
    expect(plan.status).toBe('READY');
    expect(snapshot(dir)).toEqual(snap0);
    const r = await applyCampaign(dir, three(), plan.digest, deps);
    expect(r.status).toBe('FINALIZED');
    expect(r.finalized).toEqual(['A-1', 'B-1', 'C-1']);
    expect(currentSection(read(dir, ACTIVE))).toBe(before);
    const snap = snapshot(dir);
    expect((await applyCampaign(dir, three(), plan.digest, deps)).status).toBe('ALREADY_FINALIZED');
    expect(snapshot(dir)).toEqual(snap);
  });

  it.each([
    ['preserve mixed with none', manifest([['A-1'], ['B-1', 'none']]), /incompatible expectations/],
    ['preserve mixed with contains', manifest([['A-1', { contains: 'A-1' }], ['B-1']]), /incompatible expectations/],
    ['two different preserved ids', manifest([['A-1'], ['B-1', { preserve: 'BETA-2' }]]), /incompatible expectations/],
    ['the preserved story is a campaign member', manifest([['A-1'], ['BETA-1', { preserve: 'OTHER-1' }]]), /story BETA-1 is declared preserved/],
  ])('is NOT_READY with %s', async (_name, m, re) => {
    const dir = await instance();
    const before = snapshot(dir);
    const plan = await planCampaign(dir, m, deps);
    expect(plan.status).toBe('NOT_READY');
    expect(plan.blockers.join('\n')).toMatch(re);
    expect((await applyCampaign(dir, m, plan.digest, deps)).status).toBe('REFUSED');
    expect(snapshot(dir)).toEqual(before);
  });

  it('refuses when the active story changed after plan, or without the approved digest', async () => {
    const dir = await instance();
    const plan = await planCampaign(dir, three(), deps);
    const untouched = snapshot(dir);
    expect((await applyCampaign(dir, three(), 'f'.repeat(64), deps)).status).toBe('REFUSED');
    expect(snapshot(dir)).toEqual(untouched);
    write(dir, ACTIVE, read(dir, ACTIVE).replace('BETA-1 —', 'BETA-2 —'));
    const before = snapshot(dir);
    expect((await applyCampaign(dir, three(), plan.digest, deps)).status).toBe('REFUSED');
    expect(snapshot(dir)).toEqual(before);
  });

  it('stops when the active story changes mid-campaign and rolls forward once it is restored', async () => {
    const dir = await instance();
    const original = currentSection(read(dir, ACTIVE));
    const plan = await planCampaign(dir, three(), deps);
    const r = await applyCampaign(dir, three(), plan.digest, { ...deps, afterStoryApplied: (id) => { if (id === 'A-1') write(dir, ACTIVE, read(dir, ACTIVE).replace('BETA-1 —', 'BETA-2 —')); } });
    expect(r.status).toBe('PARTIAL');
    expect(r.finalized).toEqual(['A-1']);
    expect(read(dir, ACTIVE)).toContain('**Story:** BETA-2 —');
    write(dir, ACTIVE, read(dir, ACTIVE).replace('BETA-2 —', 'BETA-1 —'));
    const again = await planCampaign(dir, three(), deps);
    expect(again.status).toBe('READY');
    expect(again.digest).not.toBe(plan.digest);
    const r2 = await applyCampaign(dir, three(), again.digest, deps);
    expect(r2.already).toEqual(['A-1']);
    expect(r2.finalized).toEqual(['B-1', 'C-1']);
    expect(currentSection(read(dir, ACTIVE))).toBe(original);
  });
});
