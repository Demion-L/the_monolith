import { describe, it, expect, afterEach } from 'vitest';
import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync, readFileSync, readdirSync, statSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { scaffoldInstance } from '../init/scaffold.js';
import type { ProjectConfig } from '../init/types.js';
import type { AssessedEvidence } from '../handover/evidence.js';
import type { Mission } from '../coordinatorium/types.js';
import { applyFinalization, planFinalization } from './core.js';
import { parseProposal, type FinalizationProposal } from './proposal.js';
import { applyCampaign, orderStories, parseManifest, planCampaign, type CampaignDeps, type CampaignManifest } from './campaign.js';
import { runFinalizeCommand } from './cli.js';

const dirs: string[] = [];
afterEach(() => { while (dirs.length) rmSync(dirs.pop()!, { recursive: true, force: true }); });

const CONFIG: ProjectConfig = { projectName: 'camp', language: 'typescript', packageManager: 'pnpm', aiTool: 'claude', finalizationProtocol: 'finalize-story', protocols: ['finalize-story'], monolithRoot: '.monolith' };

async function instance(): Promise<string> {
  const dir = mkdtempSync(join(tmpdir(), 'monolith-campaign-'));
  dirs.push(dir);
  await scaffoldInstance(dir, CONFIG);
  writeFileSync(join(dir, 'monolith.config.json'), JSON.stringify(CONFIG, null, 2));
  return dir;
}

function proposal(id: string, expected: FinalizationProposal['expectedCurrentStory'] = 'none'): FinalizationProposal {
  const parsed = parseProposal({
    schemaVersion: 1,
    story: { id, title: `Story ${id}`, phase: 'phase-1', phaseHeading: 'Phase 1 — Test', slug: `story-${id.toLowerCase()}`, date: '2026-11-02' },
    expectedCurrentStory: expected,
    work: { objective: 'o', implementationSummary: 'i', filesChanged: ['a.ts'], tests: 't', keyDecisions: 'k', adrs: [], lessons: 'none' },
    summary: `Built ${id}.`,
    keyOutputs: ['src'],
    history: { phaseName: '1 — Test', decision: 'd', build: 'PASS' },
  });
  if (!parsed.ok) throw new Error(parsed.errors.join('; '));
  return parsed.proposal;
}

const ev = (id: string, over: Partial<AssessedEvidence['record']> = {}, level: AssessedEvidence['level'] = 'VERIFIED'): AssessedEvidence => ({
  record: { schema: 1, id, storyId: null, command: 'pnpm exec vitest run', result: 'pass', exitCode: 0, provenance: 'OBSERVED', source: 'monolith evidence run', recordedAt: '2026-11-02T00:00:00.000Z', gitHead: 'a'.repeat(40), dirty: false, note: null, durationMs: 1, ...over },
  freshness: level === 'STALE' ? 'POTENTIALLY_STALE' : 'REVISION_MATCH',
  reason: level === 'STALE' ? 'HEAD_CHANGED' : 'HEAD_MATCH_CLEAN',
  level,
});
const mis = (id: string, status: Mission['status'], storyId?: string): Mission => ({ id, title: 't', system: 's', status, startedAt: 'x', updatedAt: 'x', summary: null, ...(storyId ? { storyId } : {}) });

function manifest(over: Partial<CampaignManifest> = {}): CampaignManifest {
  const r = parseManifest({
    schemaVersion: 1,
    campaign: { id: 'CAMP-1', title: 'Test campaign' },
    stories: [
      { proposal: proposal('A-1'), missions: ['MIS-0001'] },
      { proposal: proposal('B-1'), dependsOn: ['A-1'], missions: ['MIS-0002'] },
      { proposal: proposal('C-1') },
    ],
    evidence: [
      { kind: 'integrity', ids: ['EVD-0001', 'EVD-0002'], covers: ['A-1', 'B-1', 'C-1'] },
      { kind: 'governance', ids: ['EVD-0003'], covers: ['A-1', 'B-1', 'C-1'] },
    ],
  });
  if (!r.ok) throw new Error(r.errors.join('; '));
  return { ...r.manifest, ...over };
}

const goodDeps = (over: Partial<{ evidence: AssessedEvidence[]; missions: Mission[] }> = {}): CampaignDeps => ({
  evidence: () => over.evidence ?? [ev('EVD-0001'), ev('EVD-0002', { command: 'pnpm build' }), ev('EVD-0003', { command: 'monolith governance check' })],
  missions: async () => over.missions ?? [mis('MIS-0001', 'completed'), mis('MIS-0002', 'completed', 'B-1')],
  head: () => 'a'.repeat(40),
});

function snapshot(dir: string): Record<string, string> {
  const out: Record<string, string> = {};
  const walk = (d: string): void => { for (const n of readdirSync(d)) { const p = join(d, n); if (statSync(p).isDirectory()) walk(p); else out[p.slice(dir.length)] = readFileSync(p, 'utf8'); } };
  walk(dir);
  return out;
}
const index = (dir: string): string => readFileSync(join(dir, '.monolith/memory/working/story-index.md'), 'utf8');

describe('campaign finalization', () => {
  it('plans read-only, applies in dependency order with one digest, and is idempotent', async () => {
    const dir = await instance();
    const m = manifest();
    const before = snapshot(dir);
    const plan = await planCampaign(dir, m, goodDeps());
    expect(plan.status).toBe('READY');
    expect(plan.order).toEqual(['A-1', 'B-1', 'C-1']);
    expect(plan.stories.every((s) => s.status === 'READY' && s.simulatedDigest !== undefined)).toBe(true);
    expect(snapshot(dir)).toEqual(before); // planning (incl. simulation) wrote nothing

    const r = await applyCampaign(dir, m, plan.digest, goodDeps());
    expect(r.status).toBe('FINALIZED');
    expect(r.finalized).toEqual(['A-1', 'B-1', 'C-1']);
    for (const id of ['A-1', 'B-1', 'C-1']) expect(index(dir)).toContain(`### ${id} — `);
    // active.md's Last Finalization is a single slot: only the LAST Story is 'already finalized' for the single-Story flow;
    // the campaign still recognises the earlier ones (their other targets are done and a later Story was written).
    expect(planFinalization(dir, proposal('C-1')).status).toBe('ALREADY_FINALIZED');

    const again = await planCampaign(dir, m, goodDeps());
    expect(again.status).toBe('ALREADY_FINALIZED');
    const snap = snapshot(dir);
    const r2 = await applyCampaign(dir, m, 'whatever', goodDeps());
    expect(r2.status).toBe('ALREADY_FINALIZED');
    expect(snapshot(dir)).toEqual(snap);
  });

  it('a stale digest, or a changed document, is refused and writes nothing', async () => {
    const dir = await instance();
    const m = manifest();
    const plan = await planCampaign(dir, m, goodDeps());
    expect((await applyCampaign(dir, m, 'deadbeef', goodDeps())).status).toBe('REFUSED');
    writeFileSync(join(dir, '.monolith/memory/working/story-index.md'), index(dir) + '\nedited\n');
    const before = snapshot(dir);
    const r = await applyCampaign(dir, m, plan.digest, goodDeps());
    expect(r.status).toBe('REFUSED');
    expect(r.diagnostics[0]).toContain('STALE');
    expect(snapshot(dir)).toEqual(before);
  });

  it('blocks on missing, foreign, reported, failed and stale evidence', async () => {
    const dir = await instance();
    const m = manifest();
    const cases: Array<[string, AssessedEvidence[], RegExp]> = [
      ['missing record', [ev('EVD-0001'), ev('EVD-0003')], /EVD-0002: no such readable evidence record/],
      ['other story', [ev('EVD-0001', { storyId: 'Z-9' }), ev('EVD-0002'), ev('EVD-0003')], /EVD-0001: recorded for story Z-9/],
      ['reported', [ev('EVD-0001', { provenance: 'REPORTED' }), ev('EVD-0002'), ev('EVD-0003')], /EVD-0001: REPORTED, not OBSERVED/],
      ['failed', [ev('EVD-0001', { result: 'fail' }), ev('EVD-0002'), ev('EVD-0003')], /EVD-0001: result fail/],
      ['stale', [ev('EVD-0001'), ev('EVD-0002', {}, 'STALE'), ev('EVD-0003')], /EVD-0002: STALE/],
    ];
    for (const [name, evidence, re] of cases) {
      const plan = await planCampaign(dir, m, goodDeps({ evidence }));
      expect(plan.status, name).toBe('NOT_READY');
      expect(plan.blockers.join('\n'), name).toMatch(re);
      expect(plan.digest).toBe('');
    }
    const uncovered = manifest({ evidence: m.evidence.filter((g) => g.kind === 'integrity') });
    const p = await planCampaign(dir, uncovered, goodDeps());
    expect(p.blockers.join('\n')).toContain('cites no governance evidence');
  });

  it('shared evidence counts only for the stories it covers', async () => {
    const dir = await instance();
    const m = manifest({ evidence: [
      { kind: 'integrity', ids: ['EVD-0001'], covers: ['A-1'] },
      { kind: 'integrity', ids: ['EVD-0002'], covers: ['B-1', 'C-1'] },
      { kind: 'governance', ids: ['EVD-0003'], covers: ['A-1', 'B-1', 'C-1'] },
    ] });
    const plan = await planCampaign(dir, m, goodDeps());
    expect(plan.status).toBe('READY');
    const bad = manifest({ evidence: m.evidence.map((g) => (g.ids[0] === 'EVD-0001' ? { ...g, covers: ['B-1'] } : g)) });
    const p2 = await planCampaign(dir, bad, goodDeps());
    expect(p2.blockers.join('\n')).toContain('A-1 — evidence:integrity');
  });

  it('blocks on Missions that are not completed or belong to another story', async () => {
    const dir = await instance();
    const m = manifest();
    const a = await planCampaign(dir, m, goodDeps({ missions: [mis('MIS-0001', 'in_progress'), mis('MIS-0002', 'completed', 'B-1')] }));
    expect(a.blockers.join('\n')).toContain('MIS-0001: in_progress');
    const b = await planCampaign(dir, m, goodDeps({ missions: [mis('MIS-0001', 'completed'), mis('MIS-0002', 'completed', 'OTHER')] }));
    expect(b.blockers.join('\n')).toContain('MIS-0002: linked to story OTHER');
    const c = await planCampaign(dir, m, goodDeps({ missions: [mis('MIS-0001', 'completed')] }));
    expect(c.blockers.join('\n')).toContain('MIS-0002: not found');
  });

  it('detects dependency cycles and unmet external dependencies', async () => {
    const a = proposal('A-1');
    const b = proposal('B-1');
    const cyc = [{ proposal: a, dependsOn: ['B-1'], missions: [] }, { proposal: b, dependsOn: ['A-1'], missions: [] }];
    expect(orderStories(cyc).cycle).toEqual(['A-1', 'B-1']);
    const dir = await instance();
    const plan = await planCampaign(dir, manifest({ stories: cyc }), goodDeps());
    expect(plan.status).toBe('NOT_READY');
    expect(plan.blockers.join('\n')).toContain('dependency cycle');
    const ext = manifest({ stories: [{ proposal: a, dependsOn: ['NOT-DONE'], missions: [] }], evidence: [{ kind: 'integrity', ids: ['EVD-0001'], covers: ['A-1'] }, { kind: 'governance', ids: ['EVD-0003'], covers: ['A-1'] }] });
    const p2 = await planCampaign(dir, ext, goodDeps());
    expect(p2.blockers.join('\n')).toContain('NOT-DONE is outside the campaign and is not recorded');
  });

  it('the simulation reports a Story that the finalization itself would refuse (another story is active)', async () => {
    const dir = await instance();
    const f = join(dir, '.monolith/memory/working/active.md');
    writeFileSync(f, readFileSync(f, 'utf8').replace(/## Current Story[\s\S]*?(?=\n---|\n## )/, '## Current Story\n\n**Story:** OTHER-1 — somebody else\n'));
    const before = snapshot(dir);
    const plan = await planCampaign(dir, manifest(), goodDeps());
    expect(plan.status).toBe('NOT_READY');
    expect(plan.blockers.join('\n')).toContain('expected-state');
    expect(plan.stories.find((s) => s.storyId === 'B-1')!.status).toBe('NOT_EVALUATED');
    expect(snapshot(dir)).toEqual(before);
  });

  it('rolls forward after a partial run: a Story finalized on its own is skipped, the rest is finalized', async () => {
    const dir = await instance();
    const m = manifest();
    // A-1 finalized earlier through the single-Story flow (hand-written attestation)
    const att = (k: string): string => `---\ntype: working\nid: ${k}\n---\n\n## Last\n\n**Status:** PASS\n**Date:** 2026-11-02\n**Story:** A-1 — x\n`;
    writeFileSync(join(dir, '.monolith/memory/working/integrity-result.md'), att('integrity-result'));
    writeFileSync(join(dir, '.monolith/memory/working/governance-result.md'), att('governance-result'));
    const p = planFinalization(dir, proposal('A-1'));
    expect((await applyFinalization(dir, proposal('A-1'), p.digest)).status).toBe('FINALIZED');
    const plan = await planCampaign(dir, m, goodDeps());
    expect(plan.status).toBe('READY');
    expect(plan.stories[0].status).toBe('ALREADY_FINALIZED');
    const r = await applyCampaign(dir, m, plan.digest, goodDeps());
    expect(r.status).toBe('FINALIZED');
    expect(r.already).toEqual(['A-1']);
    expect(r.finalized).toEqual(['B-1', 'C-1']);
    expect(index(dir).match(/### A-1 — /g)).toHaveLength(1);
  });

  it('a write failure stops the campaign (PARTIAL), keeps what was finalized, and a re-run rolls the rest forward', async () => {
    if (process.getuid?.() === 0) return; // permission-based fault injection needs a non-root user
    const dir = await instance();
    const other = proposal('B-1');
    other.story.phase = 'phase-2';
    const m = manifest({ stories: [{ proposal: proposal('A-1'), dependsOn: [], missions: [] }, { proposal: other, dependsOn: ['A-1'], missions: [] }, { proposal: proposal('C-1'), dependsOn: ['B-1'], missions: [] }] });
    const phases = join(dir, '.monolith/memory/working/phases');
    mkdirSync(join(phases, 'phase-1/stories'), { recursive: true });
    const plan = await planCampaign(dir, m, goodDeps());
    expect(plan.status).toBe('READY');
    try {
      // the fault appears only after A-1 was finalized for real, so the simulation could not have seen it
      const r = await applyCampaign(dir, m, plan.digest, { ...goodDeps(), afterStoryApplied: (id) => { if (id === 'A-1') chmodSync(phases, 0o555); } });
      expect(r.status).toBe('PARTIAL');
      expect(r.finalized).toEqual(['A-1']);
      expect(r.failed?.storyId).toBe('B-1');
      expect(r.notAttempted).toEqual(['B-1', 'C-1']);
    } finally { chmodSync(phases, 0o755); }
    expect(index(dir)).toContain('### A-1 — ');
    expect(index(dir)).not.toContain('### B-1 — ');
    const again = await planCampaign(dir, m, goodDeps());
    expect(again.stories[0].status).toBe('ALREADY_FINALIZED');
    expect(again.status).toBe('READY');
    const r2 = await applyCampaign(dir, m, again.digest, goodDeps());
    expect(r2.status).toBe('FINALIZED');
    expect(r2.already).toEqual(['A-1']);
    expect(r2.finalized).toEqual(['B-1', 'C-1']);
    expect(index(dir).match(/### A-1 — /g)).toHaveLength(1);
  });

  it('a fault the simulation can see (unwritable target) refuses the whole apply before anything is written', async () => {
    if (process.getuid?.() === 0) return;
    const dir = await instance();
    const other = proposal('B-1');
    other.story.phase = 'phase-2';
    const m = manifest({ stories: [{ proposal: proposal('A-1'), dependsOn: [], missions: [] }, { proposal: other, dependsOn: ['A-1'], missions: [] }], evidence: manifest().evidence });
    const phases = join(dir, '.monolith/memory/working/phases');
    mkdirSync(join(phases, 'phase-1/stories'), { recursive: true });
    const plan = await planCampaign(dir, m, goodDeps());
    chmodSync(phases, 0o555);
    try {
      const before = snapshot(dir);
      const r = await applyCampaign(dir, m, plan.digest, goodDeps());
      expect(r.status).toBe('REFUSED');
      expect(snapshot(dir)).toEqual(before);
    } finally { chmodSync(phases, 0o755); }
  });

  it('a cycle next to an already finalized Story is never ALREADY_FINALIZED', async () => {
    const dir = await instance();
    const att = (k: string): string => `---\ntype: working\nid: ${k}\n---\n\n## Last\n\n**Status:** PASS\n**Date:** 2026-11-02\n**Story:** A-1 — x\n`;
    writeFileSync(join(dir, '.monolith/memory/working/integrity-result.md'), att('integrity-result'));
    writeFileSync(join(dir, '.monolith/memory/working/governance-result.md'), att('governance-result'));
    const p = planFinalization(dir, proposal('A-1'));
    await applyFinalization(dir, proposal('A-1'), p.digest);
    const m = manifest({ stories: [{ proposal: proposal('A-1'), dependsOn: [], missions: [] }, { proposal: proposal('B-1'), dependsOn: ['C-1'], missions: [] }, { proposal: proposal('C-1'), dependsOn: ['B-1'], missions: [] }] });
    const plan = await planCampaign(dir, m, goodDeps());
    expect(plan.status).toBe('NOT_READY');
    expect(plan.blockers.join('\n')).toContain('cycle');
  });

  it('manifest validation: unknown fields, duplicates, bad ids, evidence covering a foreign story', () => {
    const base = { schemaVersion: 1, campaign: { id: 'C', title: 't' }, stories: [{ proposal: proposal('A-1') }] };
    expect(parseManifest({ ...base, extra: 1 }).ok).toBe(false);
    expect(parseManifest({ ...base, stories: [{ proposal: proposal('A-1') }, { proposal: proposal('A-1') }] }).ok).toBe(false);
    expect(parseManifest({ ...base, stories: [{ proposal: proposal('A-1'), missions: ['bad'] }] }).ok).toBe(false);
    expect(parseManifest({ ...base, evidence: [{ kind: 'integrity', ids: ['EVD-0001'], covers: ['NOPE'] }] }).ok).toBe(false);
    expect(parseManifest({ ...base, evidence: [{ kind: 'other', ids: ['EVD-0001'], covers: ['A-1'] }] }).ok).toBe(false);
    expect(parseManifest({ ...base, stories: [{ proposal: proposal('A-1'), proposalFile: 'x.json' }] }).ok).toBe(false);
    expect(parseManifest({ ...base, stories: [{ proposal: proposal('A-1'), dependsOn: ['A-1'] }] }).ok).toBe(false);
  });

  it('CLI: plan and apply with a manifest file (proposalFile resolved relative to it); exit codes', async () => {
    const dir = await instance();
    const w = (n: string, v: unknown): string => { const p = join(dir, n); writeFileSync(p, JSON.stringify(v)); return p; };
    w('a.json', proposal('A-1'));
    const mf = w('manifest.json', { schemaVersion: 1, campaign: { id: 'C', title: 't' }, stories: [{ proposalFile: 'a.json' }], evidence: [] });
    const out: string[] = [];
    const orig = console.log;
    console.log = (...a: unknown[]): void => { out.push(a.join(' ')); };
    try {
      expect(await runFinalizeCommand(['campaign', 'plan', '--manifest', mf, '--json'], dir)).toBe(2); // no evidence cited → NOT_READY
      expect(JSON.parse(out.join('\n')).blockers.join('\n')).toContain('cites no integrity evidence');
      expect(await runFinalizeCommand(['campaign', 'apply', '--manifest', mf, '--approve', 'x'], dir)).toBe(2);
      expect(await runFinalizeCommand(['campaign', 'bogus'], dir)).toBe(1);
      expect(await runFinalizeCommand(['campaign', 'apply', '--manifest', mf], dir)).toBe(1);
    } finally { console.log = orig; }
  });
});
