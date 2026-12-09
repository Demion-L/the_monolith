import { describe, it, expect, afterEach, vi } from 'vitest';
import { mkdtempSync, rmSync, readFileSync, writeFileSync, existsSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { scaffoldInstance } from '../init/scaffold.js';
import type { ProjectConfig } from '../init/types.js';
import { NOT_DISCUSSED, REQUIRED_SECTIONS, deriveState, digestOf, findGaps, parseSpec, sectionBody, serializeSpec, skeleton } from './format.js';
import { SpecError, specApprove, specInit, specPropose, specStatus } from './store.js';
import { runSpecCommand, specSessionLines } from './cli.js';

const dirs: string[] = [];
afterEach(() => {
  while (dirs.length > 0) rmSync(dirs.pop() as string, { recursive: true, force: true });
  vi.restoreAllMocks();
});

const CONFIG: ProjectConfig = { projectName: 'demo', language: 'typescript', packageManager: 'pnpm', aiTool: 'claude', finalizationProtocol: 'finalize-story', protocols: ['finalize-story'], monolithRoot: '.monolith' };

async function freshProject(): Promise<string> {
  const d = mkdtempSync(join(tmpdir(), 'monolith-spec-'));
  dirs.push(d);
  await scaffoldInstance(d, CONFIG);
  return d;
}

const specFile = (d: string): string => join(d, '.monolith/memory/long-term/project-spec.md');

/** A complete body: every section discussed, one well-formed phase. */
function completeBody(): string {
  let b = skeleton('demo');
  for (const s of REQUIRED_SECTIONS) b = b.replace(`## ${s.heading}\n\n<!-- ${s.hint} -->\n${NOT_DISCUSSED}`, `## ${s.heading}\n\nUnknown — need the owner's answer about ${s.heading.toLowerCase()}.`);
  return b.replace('Unknown — need the owner\'s answer about proposed phases.', '### Phase 1 — Prove the core\n\n**Outcome:** a working slice.\n**Rationale:** riskiest assumption first.\n**Exit signal:** owner can complete workflow one.');
}

function fill(d: string): void {
  const p = parseSpec(readFileSync(specFile(d), 'utf8'));
  if ('error' in p) throw new Error(p.error);
  writeFileSync(specFile(d), serializeSpec(p.frontmatter, completeBody()));
}

describe('format', () => {
  it('skeleton has every required section undiscussed, so nothing is proposable', () => {
    const gaps = findGaps(skeleton('x'));
    expect(gaps.map((g) => g.section)).toEqual(REQUIRED_SECTIONS.map((s) => s.heading));
    expect(gaps.every((g) => g.problem === 'NOT_DISCUSSED')).toBe(true);
  });

  it('accepts explicit unknowns, rejects empty and missing sections and incomplete phases', () => {
    expect(findGaps(completeBody())).toEqual([]);
    expect(findGaps(completeBody().replace(/## Goal\n[\s\S]*?\n## Target users/, '## Goal\n\n## Target users')).map((g) => g.problem)).toEqual(['EMPTY']);
    expect(findGaps(completeBody().replace('## Deployment', '## Hosting')).map((g) => g.problem)).toContain('MISSING');
    expect(findGaps(completeBody().replace('**Rationale:** riskiest assumption first.', '')).map((g) => g.problem)).toEqual(['PHASE_INCOMPLETE']);
    expect(findGaps(completeBody().replace('### Phase 1 — Prove the core', 'plain text'))[0].problem).toBe('NO_PHASES');
  });

  it('does not read headings inside code fences and keeps ### inside its section', () => {
    const body = '## Goal\n\n```\n## Not a heading\n```\n\n### Sub\ntext\n\n## Next\n\nx';
    expect(sectionBody(body, 'Goal')).toContain('### Sub');
    expect(sectionBody(body, 'Not a heading')).toBeNull();
  });

  it('derives state from the digest, not from the status field alone', () => {
    const body = 'body\n';
    const d = digestOf(body);
    expect(deriveState(null).state).toBe('NOT_STARTED');
    expect(deriveState({ frontmatter: { status: 'proposed', proposedDigest: d }, body }).state).toBe('PROPOSED');
    expect(deriveState({ frontmatter: { status: 'proposed', proposedDigest: d }, body: 'edited' }).state).toBe('DRAFT');
    expect(deriveState({ frontmatter: { status: 'approved', approvedDigest: d }, body }).state).toBe('APPROVED');
    expect(deriveState({ frontmatter: { status: 'approved', approvedDigest: d }, body: 'edited' }).state).toBe('CHANGED_SINCE_APPROVAL');
    expect(deriveState({ frontmatter: { status: 'approved' }, body }).state).toBe('CHANGED_SINCE_APPROVAL');
  });

  it('digest ignores CRLF and trailing whitespace only', () => {
    expect(digestOf('a\r\nb\n\n')).toBe(digestOf('a\nb'));
    expect(digestOf('a\nb')).not.toBe(digestOf('a\nc'));
  });

  it('rejects malformed frontmatter', () => {
    expect('error' in parseSpec('no frontmatter')).toBe(true);
    expect('error' in parseSpec('---\nstatus: finished\n---\nx')).toBe(true);
    expect('error' in parseSpec('---\nstatus: draft\nbad line\n---\nx')).toBe(true);
  });
});

describe('lifecycle on a real init-ed project', () => {
  it('fresh project: offers onboarding, init creates a draft, never overwrites', async () => {
    const d = await freshProject();
    const s = specStatus(d);
    expect(s.freshness.fresh).toBe(true);
    expect(s.state).toBe('NOT_STARTED');
    expect(s.onboarding).toBe('OFFER');
    expect(specSessionLines(d)[0]).toMatch(/fresh project/);

    specInit(d);
    expect(specStatus(d)).toMatchObject({ state: 'DRAFT', onboarding: 'RESUME' });
    const before = readFileSync(specFile(d), 'utf8');
    expect(() => specInit(d)).toThrow(SpecError);
    expect(readFileSync(specFile(d), 'utf8')).toBe(before);
  });

  it('existing project is not hijacked: no offer, no session line', async () => {
    const d = await freshProject();
    writeFileSync(join(d, 'package.json'), '{"name":"already-here"}');
    const s = specStatus(d);
    expect(s.freshness.fresh).toBe(false);
    expect(s.onboarding).toBe('NOT_APPLICABLE');
    expect(specSessionLines(d)).toEqual([]);
  });

  it('the host agent configuration (hook install) does not make a fresh project existing', async () => {
    const d = await freshProject();
    const { mkdirSync } = await import('fs');
    mkdirSync(join(d, '.claude'), { recursive: true }); // init already installs it for Claude Code
    writeFileSync(join(d, '.claude/settings.json'), '{}');
    expect(specStatus(d).freshness.fresh).toBe(true);
  });

  it('a written project description in AGENTS.md also counts as existing intent', async () => {
    const d = await freshProject();
    const p = join(d, 'AGENTS.md');
    writeFileSync(p, readFileSync(p, 'utf8').replace('<!-- Add project description here -->', 'A booking tool.'));
    expect(specStatus(d).onboarding).toBe('NOT_APPLICABLE');
  });

  it('propose is refused with gaps, then proposes; approve needs the exact digest', async () => {
    const d = await freshProject();
    specInit(d);
    expect(() => specPropose(d)).toThrow(/not yet discussed/);
    expect(parseSpec(readFileSync(specFile(d), 'utf8'))).toMatchObject({ frontmatter: { status: 'draft' } });

    fill(d);
    const r = specPropose(d);
    expect(r.changed).toBe(true);
    expect(specStatus(d).state).toBe('PROPOSED');
    expect(specSessionLines(d)[0]).toMatch(/PROPOSED.*NOT approved/);
    expect(specPropose(d).changed).toBe(false);

    expect(() => specApprove(d, 'zz')).toThrow(/16 lowercase hex/);
    expect(() => specApprove(d, '0'.repeat(16))).toThrow(/does not match/);
    expect(specStatus(d).state).toBe('PROPOSED');

    specApprove(d, r.digest);
    const s = specStatus(d);
    expect(s.state).toBe('APPROVED');
    expect(s.frontmatter?.approvedDigest).toBe(r.digest);
    expect(specSessionLines(d)).toEqual([]);
  });

  it('editing after proposal or approval withdraws the state', async () => {
    const d = await freshProject();
    specInit(d);
    fill(d);
    const r = specPropose(d);
    writeFileSync(specFile(d), readFileSync(specFile(d), 'utf8') + '\nextra requirement\n');
    expect(specStatus(d).state).toBe('DRAFT');
    expect(() => specApprove(d, r.digest)).toThrow(/Only a PROPOSED/);

    const r2 = specPropose(d);
    specApprove(d, r2.digest);
    writeFileSync(specFile(d), readFileSync(specFile(d), 'utf8') + '\nanother\n');
    expect(specStatus(d).state).toBe('CHANGED_SINCE_APPROVAL');
    expect(specSessionLines(d)[0]).toMatch(/no longer applies/);
    expect(() => specApprove(d, r2.digest)).toThrow(SpecError);
  });

  it('refuses to read through a symlink and leaves the target alone', async () => {
    const d = await freshProject();
    const outside = join(d, 'outside.md');
    writeFileSync(outside, 'secret');
    const { symlinkSync } = await import('fs');
    symlinkSync(outside, specFile(d));
    expect(() => specStatus(d)).toThrow(/was not read/);
    expect(() => specInit(d)).toThrow(SpecError);
    expect(readFileSync(outside, 'utf8')).toBe('secret');
  });

  it('a corrupted spec file is reported, not overwritten', async () => {
    const d = await freshProject();
    specInit(d);
    writeFileSync(specFile(d), 'garbage');
    expect(() => specStatus(d)).toThrow(/no frontmatter/);
    expect(readFileSync(specFile(d), 'utf8')).toBe('garbage');
  });
});

describe('CLI', () => {
  async function run(args: string[], d: string): Promise<{ code: number; out: string; err: string }> {
    const out: string[] = [];
    const err: string[] = [];
    vi.spyOn(console, 'log').mockImplementation((...a) => void out.push(a.join(' ')));
    vi.spyOn(console, 'error').mockImplementation((...a) => void err.push(a.join(' ')));
    const code = await runSpecCommand(args, d);
    vi.restoreAllMocks();
    return { code, out: out.join('\n'), err: err.join('\n') };
  }

  it('walks the whole journey and keeps unapproved and approved distinguishable', async () => {
    const d = await freshProject();
    expect((await run(['status'], d)).out).toMatch(/NOT_STARTED[\s\S]*Onboarding: OFFER/);
    expect((await run(['init'], d)).code).toBe(0);
    expect((await run(['status'], d)).out).toMatch(/DRAFT \(working draft — NOT proposed, NOT approved\)[\s\S]*not yet discussed/);
    expect((await run(['propose'], d)).code).toBe(1);
    fill(d);
    const p = await run(['propose'], d);
    expect(p.out).toMatch(/not an owner decision/);
    const digest = /Digest: ([0-9a-f]{16})/.exec(p.out)?.[1] as string;
    expect((await run(['status'], d)).out).toMatch(/PROPOSED[\s\S]*Do NOT implement/);
    expect((await run(['approve', '--digest', digest], d)).code).toBe(0);
    expect((await run(['status'], d)).out).toMatch(/Specification: APPROVED/);
    expect(JSON.parse((await run(['status', '--json'], d)).out).state).toBe('APPROVED');
  });

  it('rejects bad usage with exit 1 and writes nothing', async () => {
    const d = await freshProject();
    for (const a of [[], ['bogus'], ['init', 'x'], ['approve'], ['approve', '--digest'], ['status', '--x'], ['propose']]) expect((await run(a, d)).code).toBe(1);
    expect(existsSync(specFile(d))).toBe(false);
  });
});
