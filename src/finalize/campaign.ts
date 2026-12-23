/**
 * Campaign finalization: one owner-approved, ordered, idempotent pass over several Stories.
 *
 * It is an ORCHESTRATOR over the existing mechanisms and owns no state of its own:
 *   - each Story is finalized by `planFinalization` / `applyFinalization` (same targets, same checks, same digests);
 *   - Evidence is the existing `monolith evidence` records (OBSERVED, pass, VERIFIED at the current HEAD); a record that
 *     belongs to no Story (project-wide, e.g. tsc/build/tests) counts for a Story only if the manifest says it `covers` it,
 *     and a record tied to another Story never counts;
 *   - Missions are read from the Mission state and must be `completed` (a finished Mission still does not finalize a Story);
 *   - Owner Approval is the same digest handshake: one campaign digest binds the manifest, the HEAD, every cited record
 *     and the per-Story digests of a SIMULATION of the whole sequence run on a throw-away copy of the instance.
 *
 * `integrity-result.md` / `governance-result.md` (the attested files the single-Story flow requires) are written per Story
 * from the cited records, only after all gates passed, so the existing per-Story checks stay the only finalization gate.
 *
 * Partial execution: Stories are applied in dependency order and apply stops at the first Story that is not finalized;
 * the rest are NOT_ATTEMPTED. Re-running re-plans: finalized Stories report ALREADY_FINALIZED and are skipped, the rest
 * roll forward (a changed state needs a new digest, exactly as for a single Story). No rollback, as in ADR-022.
 */

import { createHash } from 'crypto';
import { chmodSync, cpSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import { dirname, isAbsolute, join, resolve } from 'path';
import { resolveStateLocation, stateReadTargetOf } from '../coordinatorium/state-location.js';
import { listMissions } from '../coordinatorium/mission.js';
import type { Mission } from '../coordinatorium/types.js';
import { assessAll, EVIDENCE_REL, listEvidence, type AssessedEvidence } from '../handover/evidence.js';
import { readGitView } from '../handover/git.js';
import { applyFinalization, finalizationFootprint, planFinalization, storyRecordedInIndex, writeWorkingFile, type Check, type CheckStatus } from './core.js';
import { parseProposal, preservedStoryId, type FinalizationProposal } from './proposal.js';

export const CAMPAIGN_SCHEMA_VERSION = 1;
const EVIDENCE_KINDS = ['integrity', 'governance'] as const;
export type EvidenceKind = (typeof EVIDENCE_KINDS)[number];
const MAX_STORIES = 50;
const MAX_MANIFEST_BYTES = 8 * 1024 * 1024;

export interface CampaignStory {
  proposal: FinalizationProposal;
  /** Story ids that must be finalized first: campaign members (ordered before this one) or already recorded in story-index. */
  dependsOn: string[];
  /** Mission ids linked to this Story; each must exist and be `completed`. */
  missions: string[];
}
export interface EvidenceGroup {
  kind: EvidenceKind;
  ids: string[];
  /** Story ids this group is claimed to verify. A project-wide record counts only for the Stories listed here. */
  covers: string[];
}
export interface CampaignManifest {
  schemaVersion: 1;
  campaign: { id: string; title: string };
  stories: CampaignStory[];
  evidence: EvidenceGroup[];
}

export type ManifestParse = { ok: true; manifest: CampaignManifest } | { ok: false; errors: string[] };

const ID_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;
const EVD_RE = /^EVD-\d{4,9}$/;
const MIS_RE = /^MIS-\d{4,9}$/;
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

function strList(v: unknown, where: string, re: RegExp, errors: string[], max = 200): string[] {
  if (v === undefined) return [];
  if (!Array.isArray(v)) return errors.push(`${where}: must be an array.`), [];
  if (v.length > max) errors.push(`${where}: more than ${max} items.`);
  const out: string[] = [];
  v.forEach((x, i) => {
    if (typeof x !== 'string' || !re.test(x)) errors.push(`${where}[${i}]: invalid identifier.`);
    else if (out.includes(x)) errors.push(`${where}[${i}]: "${x}" is listed twice.`);
    else out.push(x);
  });
  return out;
}

/** `resolveProposal` turns a `{ "proposalFile": "..." }` entry into the parsed JSON (the CLI reads files; tests pass objects). */
export function parseManifest(raw: unknown, resolveProposal: (file: string) => unknown = () => { throw new Error('proposalFile is not supported here'); }): ManifestParse {
  const errors: string[] = [];
  if (!isObj(raw)) return { ok: false, errors: ['manifest must be a JSON object.'] };
  for (const k of Object.keys(raw)) if (!['schemaVersion', 'campaign', 'stories', 'evidence'].includes(k)) errors.push(`manifest: unknown field "${k}".`);
  if (raw.schemaVersion !== CAMPAIGN_SCHEMA_VERSION) errors.push(`schemaVersion: must be ${CAMPAIGN_SCHEMA_VERSION}.`);
  const c = isObj(raw.campaign) ? raw.campaign : (errors.push('campaign: must be an object {id, title}.'), {});
  const cid = typeof c.id === 'string' && ID_RE.test(c.id) ? c.id : (errors.push('campaign.id: invalid identifier.'), '');
  const ctitle = typeof c.title === 'string' && c.title.trim() !== '' && c.title.length <= 200 && !/[\r\n]/.test(c.title) ? c.title : (errors.push('campaign.title: must be a non-empty single line.'), '');

  const stories: CampaignStory[] = [];
  if (!Array.isArray(raw.stories) || raw.stories.length === 0) errors.push('stories: must be a non-empty array.');
  else {
    if (raw.stories.length > MAX_STORIES) errors.push(`stories: more than ${MAX_STORIES}.`);
    raw.stories.forEach((s: unknown, i: number) => {
      const where = `stories[${i}]`;
      if (!isObj(s)) return void errors.push(`${where}: must be an object.`);
      for (const k of Object.keys(s)) if (!['proposal', 'proposalFile', 'dependsOn', 'missions'].includes(k)) errors.push(`${where}: unknown field "${k}".`);
      if ((s.proposal === undefined) === (s.proposalFile === undefined)) return void errors.push(`${where}: give exactly one of "proposal" or "proposalFile".`);
      let rawProposal: unknown = s.proposal;
      if (s.proposalFile !== undefined) {
        if (typeof s.proposalFile !== 'string') return void errors.push(`${where}.proposalFile: must be a string.`);
        try { rawProposal = resolveProposal(s.proposalFile); } catch (e) { return void errors.push(`${where}.proposalFile: ${(e as Error).message}`); }
      }
      const p = parseProposal(rawProposal);
      if (!p.ok) return void p.errors.forEach((e) => errors.push(`${where}.proposal: ${e}`));
      stories.push({ proposal: p.proposal, dependsOn: strList(s.dependsOn, `${where}.dependsOn`, ID_RE, errors), missions: strList(s.missions, `${where}.missions`, MIS_RE, errors) });
    });
  }
  const ids = stories.map((s) => s.proposal.story.id);
  ids.forEach((id, i) => { if (ids.indexOf(id) !== i) errors.push(`stories: story id "${id}" appears twice.`); });
  stories.forEach((s) => { if (s.dependsOn.includes(s.proposal.story.id)) errors.push(`story ${s.proposal.story.id}: depends on itself.`); });

  const evidence: EvidenceGroup[] = [];
  if (raw.evidence !== undefined) {
    if (!Array.isArray(raw.evidence)) errors.push('evidence: must be an array.');
    else raw.evidence.forEach((g: unknown, i: number) => {
      const where = `evidence[${i}]`;
      if (!isObj(g)) return void errors.push(`${where}: must be an object.`);
      for (const k of Object.keys(g)) if (!['kind', 'ids', 'covers'].includes(k)) errors.push(`${where}: unknown field "${k}".`);
      const kind = g.kind;
      if (kind !== 'integrity' && kind !== 'governance') errors.push(`${where}.kind: must be "integrity" or "governance".`);
      const gids = strList(g.ids, `${where}.ids`, EVD_RE, errors);
      if (gids.length === 0) errors.push(`${where}.ids: at least one EVD id is required.`);
      const covers = strList(g.covers, `${where}.covers`, ID_RE, errors);
      if (covers.length === 0) errors.push(`${where}.covers: at least one story id is required.`);
      covers.forEach((id) => { if (!ids.includes(id)) errors.push(`${where}.covers: "${id}" is not a story of this campaign.`); });
      if (kind === 'integrity' || kind === 'governance') evidence.push({ kind, ids: gids, covers });
    });
  }
  if (errors.length > 0) return { ok: false, errors };
  return { ok: true, manifest: { schemaVersion: 1, campaign: { id: cid, title: ctitle }, stories, evidence } };
}

/** Reads a manifest file; `proposalFile` entries are read relative to the manifest (regular files only, bounded). */
export function loadManifest(file: string): ManifestParse {
  const readJson = (path: string): unknown => {
    const st = lstatSync(path);
    if (!st.isFile()) throw new Error(`${path} is not a regular file.`);
    if (st.size > MAX_MANIFEST_BYTES) throw new Error(`${path} is too large.`);
    try { return JSON.parse(readFileSync(path, 'utf8')); } catch (e) { throw new Error(`${path} is not valid JSON: ${(e as Error).message}`); }
  };
  let raw: unknown;
  try { raw = readJson(file); } catch (e) { return { ok: false, errors: [(e as Error).message] }; }
  const base = dirname(resolve(file));
  return parseManifest(raw, (p) => readJson(isAbsolute(p) ? p : join(base, p)));
}

// ---------------------------------------------------------------------------

export type StoryOutcome = 'READY' | 'ALREADY_FINALIZED' | 'BLOCKED' | 'NOT_EVALUATED';
export interface CampaignStoryPlan {
  storyId: string;
  order: number;
  status: StoryOutcome;
  checks: Check[];
  /** Digest of this Story's own finalization plan in the simulation (READY only). */
  simulatedDigest?: string;
}
export interface CampaignPlan {
  status: 'READY' | 'NOT_READY' | 'ALREADY_FINALIZED';
  campaignId: string;
  digest: string;
  order: string[];
  stories: CampaignStoryPlan[];
  blockers: string[];
  diagnostics: string[];
}

export interface CampaignDeps {
  missions?: () => Promise<Mission[]>;
  evidence?: () => AssessedEvidence[];
  head?: () => string | null;
  /** Test seam: called after each Story was finalized for real (lets a test inject a fault mid-run). */
  afterStoryApplied?: (storyId: string) => void;
}

const sha = (s: string): string => createHash('sha256').update(s).digest('hex');
const chk = (id: string, status: CheckStatus, detail: string, source: string): Check => ({ id, status, detail, source });

/** Dependency order (Kahn, manifest order breaks ties). `cycle` lists the stories that could not be ordered. */
export function orderStories(stories: CampaignStory[]): { order: string[]; cycle: string[] } {
  const ids = stories.map((s) => s.proposal.story.id);
  const deps = new Map(stories.map((s) => [s.proposal.story.id, s.dependsOn.filter((d) => ids.includes(d))]));
  const done = new Set<string>();
  const order: string[] = [];
  while (order.length < ids.length) {
    const next = ids.find((id) => !done.has(id) && (deps.get(id) ?? []).every((d) => done.has(d)));
    if (next === undefined) break;
    done.add(next);
    order.push(next);
  }
  return { order, cycle: ids.filter((id) => !done.has(id)) };
}

async function defaultMissions(targetDir: string): Promise<Mission[]> {
  return listMissions(stateReadTargetOf(resolveStateLocation(targetDir)));
}

function defaultEvidence(targetDir: string, rootRel: string): AssessedEvidence[] {
  const dirRel = `${rootRel}/${EVIDENCE_REL}`;
  // The campaign's own writes (working memory, listed docs) must not make the tree look dirty when it rolls forward.
  const fp = finalizationFootprint(targetDir);
  const ex = [dirRel, `${rootRel}/memory/working`, ...(fp?.docs ?? [])];
  const view = readGitView(targetDir, ex);
  return assessAll(targetDir, listEvidence(targetDir).records, view, ex);
}

function evidenceFile(kind: EvidenceKind, p: FinalizationProposal, campaignId: string, used: AssessedEvidence[]): string {
  const title = kind === 'integrity' ? 'Integrity Check' : 'Governance Evaluation';
  const lines = used.map((a) => `- ${a.record.id}: \`${a.record.command}\` → ${a.record.result} (OBSERVED, exit ${a.record.exitCode}, HEAD ${(a.record.gitHead ?? '?').slice(0, 12)})`);
  return `---\ntype: working\nid: ${kind}-result\nstability: volatile\n---\n\n## Last ${title}\n\n**Status:** PASS\n**Date:** ${p.story.date}\n**Story:** ${p.story.id} — ${p.story.title}\n\n**Source:** campaign ${campaignId}; written by \`monolith finalize campaign\` from OBSERVED \`monolith evidence run\` records that were VERIFIED at the campaign plan; not a hand-written attestation.\n**Records:**\n${lines.join('\n')}\n`;
}

/** Evidence gate for one Story and kind. Returns the check and, when it passed, the records the file is written from. */
function evidenceGate(kind: EvidenceKind, story: CampaignStory, m: CampaignManifest, byId: Map<string, AssessedEvidence>): { check: Check; used: AssessedEvidence[] } {
  const sid = story.proposal.story.id;
  const source = `monolith evidence list (${kind})`;
  const groups = m.evidence.filter((g) => g.kind === kind && g.covers.includes(sid));
  if (groups.length === 0) return { check: chk(`evidence:${kind}`, 'NOT_VERIFIED', `the manifest cites no ${kind} evidence that covers ${sid}.`, source), used: [] };
  const problems: string[] = [];
  const used: AssessedEvidence[] = [];
  for (const id of [...new Set(groups.flatMap((g) => g.ids))]) {
    const a = byId.get(id);
    if (a === undefined) problems.push(`${id}: no such readable evidence record`);
    else if (a.record.storyId !== null && a.record.storyId !== sid) problems.push(`${id}: recorded for story ${a.record.storyId}, not ${sid}`);
    else if (a.record.provenance !== 'OBSERVED') problems.push(`${id}: ${a.record.provenance}, not OBSERVED (a statement is not verification)`);
    else if (a.record.result !== 'pass') problems.push(`${id}: result ${a.record.result}`);
    else if (a.level !== 'VERIFIED') problems.push(`${id}: ${a.level} (${a.reason}); re-run it at the current HEAD with a clean tree`);
    else used.push(a);
  }
  return problems.length > 0
    ? { check: chk(`evidence:${kind}`, 'FAIL', problems.join('; '), source), used: [] }
    : { check: chk(`evidence:${kind}`, 'PASS', `${used.length} OBSERVED record(s) VERIFIED at HEAD: ${used.map((a) => `${a.record.id} \`${a.record.command}\` exit ${a.record.exitCode}`).join('; ')}. The owner decides whether these commands verify ${kind}.`, source), used };
}

/** Removes the throw-away copy even if it inherited read-only directory modes from the instance. */
function discard(dir: string): void {
  const open = (d: string): void => {
    try { chmodSync(d, 0o700); for (const n of readdirSync(d, { withFileTypes: true })) if (n.isDirectory() && !n.isSymbolicLink()) open(join(d, n.name)); } catch { /* best effort */ }
  };
  open(dir);
  try { rmSync(dir, { recursive: true, force: true }); } catch { /* a leftover temp directory must not change the outcome */ }
}

function readOld(targetDir: string, name: string): string | null {
  const fp = finalizationFootprint(targetDir);
  if (fp === null) return null;
  try { return readFileSync(join(fp.projectRoot, fp.root, 'memory', 'working', name), 'utf8'); } catch { return null; }
}

function snapshot(targetDir: string): string | null {
  const fp = finalizationFootprint(targetDir);
  if (fp === null) return null;
  const tmp = mkdtempSync(join(tmpdir(), 'monolith-campaign-sim-'));
  try {
  const copy = (rel: string): void => {
    const from = join(fp.projectRoot, rel);
    if (!existsSync(from)) return;
    mkdirSync(dirname(join(tmp, rel)), { recursive: true });
    cpSync(from, join(tmp, rel), { recursive: true, filter: (src) => !/[\\/](node_modules|\.git|durable)$/.test(src) });
  };
  copy('monolith.config.json');
  copy(fp.root);
  for (const d of fp.docs) copy(d);
  return tmp;
  } catch { discard(tmp); return null; }
}

interface Evaluated {
  plan: CampaignPlan;
  used: Map<string, Partial<Record<EvidenceKind, AssessedEvidence[]>>>;
  ordered: CampaignStory[];
}

async function evaluate(targetDir: string, m: CampaignManifest, deps: CampaignDeps): Promise<Evaluated> {
  const blockers: string[] = [];
  const diagnostics: string[] = [];
  const { order, cycle } = orderStories(m.stories);
  const byStory = new Map(m.stories.map((s) => [s.proposal.story.id, s]));
  const ordered = order.map((id) => byStory.get(id)!);
  const fp = finalizationFootprint(targetDir);
  const storyPlans = new Map<string, CampaignStoryPlan>();
  const used = new Map<string, Partial<Record<EvidenceKind, AssessedEvidence[]>>>();

  if (fp === null) blockers.push('the instance cannot be resolved (monolith.config.json / MONOLITH root).');
  if (cycle.length > 0) blockers.push(`dependency cycle among: ${cycle.join(', ')}.`);
  if (cycle.length > 0) diagnostics.push('Stories in a dependency cycle are not evaluated.');
  // ADR-029: one preserved story means the whole campaign is retroactive around it. Without `preserve`, the existing
  // mix ("contains" for the first story, "none" for the later ones) is unchanged.
  const preserved = m.stories.map((s) => preservedStoryId(s.proposal.expectedCurrentStory)).filter((x): x is string => x !== null);
  if (preserved.length > 0) {
    if (preserved.length !== m.stories.length || new Set(preserved).size > 1) {
      blockers.push('expectedCurrentStory: incompatible expectations; when any story uses {"preserve": …}, every story of the campaign must preserve the same story id.');
    }
    for (const p of new Set(preserved)) {
      for (const s of m.stories) if (s.proposal.story.id.toLowerCase() === p.toLowerCase()) blockers.push(`expectedCurrentStory: story ${s.proposal.story.id} is declared preserved, so this campaign cannot finalize it.`);
    }
  }

  // Already finalized Stories need no gates: their targets are in their final state (idempotent re-run).
  // `## Last Finalization` in active.md is a single slot, so after a campaign only the LAST Story's `active` target is
  // "done". A Story whose other targets are done is finalized if a later Story of the campaign was already started: the
  // sequence only moves on after the previous Story was written and re-read in full.
  const already = new Set<string>();
  const real = ordered.map((s) => planFinalization(targetDir, s.proposal));
  real.forEach((pl, i) => {
    const rest = pl.targets.filter((t) => t.kind !== 'active');
    const nonActiveDone = rest.length > 0 && rest.every((t) => t.state === 'done');
    const laterStarted = real.slice(i + 1).some((q) => q.targets.some((t) => (t.kind === 'active' || t.kind === 'story-index') && t.state === 'done'));
    if (pl.status === 'ALREADY_FINALIZED' || (nonActiveDone && laterStarted)) already.add(ordered[i].proposal.story.id);
  });

  let missions: Mission[] | null = null;
  let missionErr = '';
  if (m.stories.some((s) => s.missions.length > 0 && !already.has(s.proposal.story.id))) {
    try { missions = await (deps.missions ?? (() => defaultMissions(targetDir)))(); } catch (e) { missionErr = (e as Error).message; }
  }
  const needEvidence = ordered.some((s) => !already.has(s.proposal.story.id));
  let evidence = new Map<string, AssessedEvidence>();
  let head: string | null = null;
  if (needEvidence) {
    const list = (deps.evidence ?? (() => defaultEvidence(targetDir, fp?.root ?? '.monolith')))();
    evidence = new Map(list.map((a) => [a.record.id, a]));
    head = (deps.head ?? (() => readGitView(targetDir).head))();
  }

  ordered.forEach((s, i) => {
    const sid = s.proposal.story.id;
    if (already.has(sid)) {
      storyPlans.set(sid, { storyId: sid, order: i + 1, status: 'ALREADY_FINALIZED', checks: [chk('finalized', 'PASS', 'every finalization target is already in its final state; nothing to do.', 'monolith finalize plan')] });
      return;
    }
    const checks: Check[] = [];
    const depProblems: string[] = [];
    for (const d of s.dependsOn) {
      if (byStory.has(d)) { if (cycle.includes(d) || cycle.includes(sid)) depProblems.push(`${d} is part of a cycle`); continue; }
      const rec = storyRecordedInIndex(targetDir, d);
      if (rec !== true) depProblems.push(`${d} is outside the campaign and ${rec === false ? 'is not recorded in story-index.md' : 'story-index.md cannot be read'}`);
    }
    checks.push(depProblems.length === 0 ? chk('dependencies', 'PASS', s.dependsOn.length === 0 ? 'no dependencies.' : `satisfied: ${s.dependsOn.join(', ')}.`, 'manifest + story-index.md') : chk('dependencies', 'FAIL', depProblems.join('; '), 'manifest + story-index.md'));

    if (s.missions.length === 0) checks.push(chk('missions', 'PASS', 'no Mission linked in the manifest (a finished Mission would not finalize the Story anyway).', 'manifest'));
    else if (missions === null) checks.push(chk('missions', 'NOT_VERIFIED', `Mission state could not be read: ${missionErr || 'unknown'}.`, 'Mission state'));
    else {
      const bad: string[] = [];
      for (const id of s.missions) {
        const mm = missions.find((x) => x.id === id);
        if (mm === undefined) bad.push(`${id}: not found`);
        else if (mm.status !== 'completed') bad.push(`${id}: ${mm.status}`);
        else if (mm.storyId !== undefined && mm.storyId !== sid) bad.push(`${id}: linked to story ${mm.storyId}`);
      }
      checks.push(bad.length === 0 ? chk('missions', 'PASS', `completed: ${s.missions.join(', ')}.`, 'Mission state') : chk('missions', 'FAIL', bad.join('; '), 'Mission state'));
    }

    const u: Partial<Record<EvidenceKind, AssessedEvidence[]>> = {};
    for (const kind of EVIDENCE_KINDS) {
      const g = evidenceGate(kind, s, m, evidence);
      checks.push(g.check);
      if (g.check.status === 'PASS') u[kind] = g.used;
    }
    used.set(sid, u);
    const ok = checks.every((c) => c.status === 'PASS');
    storyPlans.set(sid, { storyId: sid, order: i + 1, status: ok ? 'READY' : 'BLOCKED', checks });
  });

  const staticOk = blockers.length === 0 && [...storyPlans.values()].every((p) => p.status !== 'BLOCKED');
  const simDigests: Record<string, string> = {};
  if (staticOk && ordered.some((s) => !already.has(s.proposal.story.id))) {
    const tmp = snapshot(targetDir);
    if (tmp === null) blockers.push('the instance could not be copied for the simulation.');
    else {
      try {
        let stopped: string | null = null;
        for (const s of ordered) {
          const sid = s.proposal.story.id;
          const sp = storyPlans.get(sid)!;
          if (sp.status === 'ALREADY_FINALIZED') continue;
          if (stopped !== null) { sp.status = 'NOT_EVALUATED'; sp.checks.push(chk('simulation', 'NOT_VERIFIED', `not simulated: ${stopped} is not finalizable.`, 'simulation')); continue; }
          const u = used.get(sid)!;
          for (const kind of EVIDENCE_KINDS) writeWorkingFile(tmp, `${kind}-result.md`, evidenceFile(kind, s.proposal, m.campaign.id, u[kind] ?? []));
          const pl = planFinalization(tmp, s.proposal);
          if (pl.status !== 'READY') {
            sp.status = 'BLOCKED';
            for (const c of pl.checks.filter((x) => x.status !== 'PASS')) sp.checks.push({ ...c, id: `finalize:${c.id}` });
            for (const t of pl.targets.filter((x) => x.state === 'conflict' || x.state === 'missing' || x.state === 'unreadable')) sp.checks.push(chk(`finalize:target:${t.id}`, 'FAIL', t.reason, t.path));
            if (sp.checks.every((c) => c.status === 'PASS')) sp.checks.push(chk('finalize', 'FAIL', `the finalization plan is ${pl.status}.`, 'monolith finalize plan'));
            stopped = sid;
            continue;
          }
          const r = await applyFinalization(tmp, s.proposal, pl.digest);
          if (r.status !== 'FINALIZED') {
            sp.status = 'BLOCKED';
            sp.checks.push(chk('simulation', 'FAIL', `${r.status}: ${r.diagnostics.join(' ')}`, 'simulation'));
            stopped = sid;
            continue;
          }
          sp.simulatedDigest = pl.digest;
          simDigests[sid] = pl.digest;
          sp.checks.push(chk('simulation', 'PASS', 'finalized on a throw-away copy of the instance after its predecessors.', 'simulation'));
        }
      } finally {
        discard(tmp);
      }
    }
  }

  const plans = ordered.map((s) => storyPlans.get(s.proposal.story.id)!);
  for (const p of plans) if (p.status === 'BLOCKED') for (const c of p.checks.filter((x) => x.status !== 'PASS')) blockers.push(`${p.storyId} — ${c.id}: ${c.detail}`);
  const allAlready = blockers.length === 0 && plans.length === m.stories.length && plans.every((p) => p.status === 'ALREADY_FINALIZED');
  const status: CampaignPlan['status'] = allAlready ? 'ALREADY_FINALIZED' : blockers.length === 0 && plans.every((p) => p.status === 'READY' || p.status === 'ALREADY_FINALIZED') ? 'READY' : 'NOT_READY';
  const digest = status === 'READY'
    ? sha(JSON.stringify({
        v: 1,
        manifest: m,
        head,
        order,
        evidence: [...new Set([...used.values()].flatMap((u) => Object.values(u).flatMap((l) => (l ?? []).map((a) => `${a.record.id}:${sha(JSON.stringify(a.record))}`))))].sort(),
        simulated: simDigests,
        already: [...already].sort(),
      }))
    : '';
  if (head === null && needEvidence) diagnostics.push('git HEAD is unknown; evidence freshness could not be established.');
  return { plan: { status, campaignId: m.campaign.id, digest, order, stories: plans, blockers, diagnostics }, used, ordered };
}

export async function planCampaign(targetDir: string, manifest: CampaignManifest, deps: CampaignDeps = {}): Promise<CampaignPlan> {
  return (await evaluate(targetDir, manifest, deps)).plan;
}

export type CampaignApplyStatus = 'FINALIZED' | 'ALREADY_FINALIZED' | 'PARTIAL' | 'REFUSED';
export interface CampaignApplyResult {
  status: CampaignApplyStatus;
  campaignId: string;
  finalized: string[];
  already: string[];
  failed?: { storyId: string; status: string; message: string };
  notAttempted: string[];
  plan: CampaignPlan;
  diagnostics: string[];
}

export async function applyCampaign(targetDir: string, manifest: CampaignManifest, approvedDigest: string, deps: CampaignDeps = {}): Promise<CampaignApplyResult> {
  const ev = await evaluate(targetDir, manifest, deps);
  const base = { campaignId: manifest.campaign.id, plan: ev.plan, finalized: [] as string[], already: [] as string[] };
  const refuse = (msg: string): CampaignApplyResult => ({ ...base, status: 'REFUSED', notAttempted: ev.plan.order.filter((id) => ev.plan.stories.find((s) => s.storyId === id)?.status !== 'ALREADY_FINALIZED'), diagnostics: [msg] });
  if (ev.plan.status === 'ALREADY_FINALIZED') return { ...base, status: 'ALREADY_FINALIZED', already: ev.plan.order, notAttempted: [], diagnostics: ['Every Story of the campaign is already finalized; nothing was written.'] };
  if (ev.plan.status !== 'READY') return refuse('The campaign is not ready; nothing was written.');
  if (approvedDigest !== ev.plan.digest) return refuse('STALE: the approved digest does not match the current state (the manifest, HEAD, an evidence record or a document changed since the plan was approved). Run `monolith finalize campaign plan` again and re-approve; nothing was written.');

  const done: string[] = [];
  const skipped: string[] = [];
  for (let i = 0; i < ev.ordered.length; i++) {
    const s = ev.ordered[i];
    const sid = s.proposal.story.id;
    const sp = ev.plan.stories.find((x) => x.storyId === sid)!;
    const rest = (): string[] => ev.ordered.slice(i + 1).map((x) => x.proposal.story.id);
    const stop = (status: string, message: string): CampaignApplyResult => ({ ...base, status: done.length > 0 ? 'PARTIAL' : 'REFUSED', finalized: done, already: skipped, failed: { storyId: sid, status, message }, notAttempted: [sid, ...rest()], diagnostics: [`Stopped at ${sid}. Re-run \`monolith finalize campaign plan\`: finalized Stories are skipped and the rest roll forward with a new digest.`] });
    if (sp.status === 'ALREADY_FINALIZED') { skipped.push(sid); continue; }
    const u = ev.used.get(sid) ?? {};
    const prev = EVIDENCE_KINDS.map((k) => ({ name: `${k}-result.md`, old: readOld(targetDir, `${k}-result.md`) }));
    const restore = (): void => { for (const x of prev) { try { if (x.old !== null) writeWorkingFile(targetDir, x.name, x.old); } catch { /* best effort */ } } };
    try {
      for (const kind of EVIDENCE_KINDS) writeWorkingFile(targetDir, `${kind}-result.md`, evidenceFile(kind, s.proposal, manifest.campaign.id, u[kind] ?? []));
    } catch (e) { restore(); return stop('EVIDENCE_NOT_WRITTEN', (e as Error).message); }
    const pl = planFinalization(targetDir, s.proposal);
    if (pl.status === 'ALREADY_FINALIZED') { skipped.push(sid); continue; }
    if (pl.status !== 'READY') { restore(); return stop('NOT_READY', pl.checks.filter((c) => c.status !== 'PASS').map((c) => `${c.id}: ${c.detail}`).join('; ')); }
    if (pl.digest !== sp.simulatedDigest) { restore(); return stop('DIGEST_MISMATCH', 'the Story plan differs from the simulated plan the owner approved; refusing to write it.'); }
    const r = await applyFinalization(targetDir, s.proposal, pl.digest);
    if (r.status === 'FINALIZED' || r.status === 'ALREADY_FINALIZED') { done.push(sid); deps.afterStoryApplied?.(sid); }
    else return stop(r.status, r.diagnostics.join(' '));
  }
  return { ...base, status: done.length === 0 ? 'ALREADY_FINALIZED' : 'FINALIZED', finalized: done, already: skipped, notAttempted: [], diagnostics: ['Every Story was written and re-read in its final state by `monolith finalize`.'] };
}
