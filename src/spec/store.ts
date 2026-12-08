/**
 * Project Specification store (SPEC-001A): reads, creates and transitions the one specification file.
 * Reads go through the unified bounded reader, writes through the safe-write primitive (project scope).
 * Nothing here touches `active.md`, `state.json`, the roadmap or any mission.
 */

import { basename, dirname, join } from 'path';
import { readFileSync } from 'fs';
import { createFile, openParent, projectBoundary, readProjectFile, replaceFile, resolveMonolithRoot, SafeWriteError, type WriteWarning } from '../root/index.js';
import { traverseProject } from '../discovery/traverse.js';
import { SPEC_REL, deriveState, digestOf, findGaps, parseSpec, serializeSpec, skeleton, type ParsedSpec, type SpecFrontmatter, type SpecGap, type SpecState } from './format.js';

export type SpecErrorCode = 'SPEC_EXISTS' | 'SPEC_MISSING' | 'SPEC_UNREADABLE' | 'SPEC_STATE' | 'SPEC_GAPS' | 'SPEC_DIGEST' | 'SPEC_UNSAFE' | 'SPEC_INVALID_INPUT';

export class SpecError extends Error {
  constructor(readonly code: SpecErrorCode, message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = 'SpecError';
  }
}

/** Files `monolith init` itself creates. Anything else in the project means it is not fresh. */
const SCAFFOLD_FILES = new Set(['AGENTS.md', 'CLAUDE.md', '.cursorrules', '.windsurfrules', 'monolith.config.json', 'project.definition.mjs', '.gitignore']);
/** Git metadata and the host agent's own configuration (e.g. the MONOLITH hook in `.claude/settings.json`) are not project content. */
const isAgentConfig = (p: string): boolean => p === '.git' || p.startsWith('.git/') || p === '.claude' || p.startsWith('.claude/');
const AGENTS_PLACEHOLDER = '<!-- Add project description here -->';

export interface ProjectFreshness {
  fresh: boolean;
  /** Why the project counts as existing; empty when fresh. Bounded. */
  reasons: string[];
}

/**
 * Is this an initialised-but-empty project? Deliberately conservative: when unsure it says EXISTING, because the
 * cost of a missed welcome is one sentence from the user, and the cost of hijacking a real project is trust.
 * Existing means: files beyond the `init` scaffold, or an AGENTS.md whose project description was already written.
 */
export function assessFreshness(projectRoot: string, monolithRoot: string): ProjectFreshness {
  const reasons: string[] = [];
  let t;
  try {
    t = traverseProject(projectRoot);
  } catch {
    return { fresh: false, reasons: ['the project tree could not be scanned'] };
  }
  const extra = t.entries.filter((e) => e.path !== monolithRoot && !e.path.startsWith(`${monolithRoot}/`) && !SCAFFOLD_FILES.has(e.path) && !isAgentConfig(e.path));
  if (extra.length > 0) reasons.push(`files beyond the init scaffold: ${extra.slice(0, 3).map((e) => e.path).join(', ')}${extra.length > 3 ? `, +${extra.length - 3} more` : ''}`);
  if (t.completeness !== 'COMPLETE') reasons.push('the scan was partial');
  const agents = readProjectFile(projectRoot, 'AGENTS.md');
  if (!agents.ok) reasons.push('AGENTS.md is missing or unreadable');
  else if (!agents.content.includes(AGENTS_PLACEHOLDER)) reasons.push('AGENTS.md no longer has the init placeholder (a project description was written)');
  return { fresh: reasons.length === 0, reasons };
}

export interface SpecStatus {
  state: SpecState;
  path: string;
  digest: string | null;
  gaps: SpecGap[];
  freshness: ProjectFreshness;
  /** Machine-usable: should an agent open the conversation unprompted? Only for a fresh project with no spec. */
  onboarding: 'OFFER' | 'RESUME' | 'NOT_APPLICABLE';
  frontmatter?: SpecFrontmatter;
}

interface Ctx {
  projectRoot: string;
  monolithRoot: string;
  relPath: string;
}

function ctxOf(targetDir: string): Ctx {
  const r = resolveMonolithRoot(targetDir);
  return { projectRoot: r.projectRoot, monolithRoot: r.monolithRoot, relPath: `${r.monolithRoot}/${SPEC_REL}` };
}

function load(c: Ctx): ParsedSpec | null {
  const r = readProjectFile(c.projectRoot, c.relPath);
  if (!r.ok) {
    if (r.code === 'FILE_MISSING') return null;
    throw new SpecError('SPEC_UNREADABLE', `${c.relPath} was not read (${r.code}). Nothing was changed.`);
  }
  const p = parseSpec(r.content);
  if ('error' in p) throw new SpecError('SPEC_UNREADABLE', `${c.relPath}: ${p.error} Nothing was changed.`);
  return p;
}

export function specStatus(targetDir: string): SpecStatus {
  const c = ctxOf(targetDir);
  const spec = load(c);
  const { state, digest } = deriveState(spec);
  const freshness = assessFreshness(c.projectRoot, c.monolithRoot);
  const onboarding = state === 'NOT_STARTED' ? (freshness.fresh ? 'OFFER' : 'NOT_APPLICABLE') : state === 'DRAFT' ? 'RESUME' : 'NOT_APPLICABLE';
  return { state, path: c.relPath, digest, gaps: spec === null ? [] : findGaps(spec.body), freshness, onboarding, ...(spec !== null ? { frontmatter: spec.frontmatter } : {}) };
}

function projectName(c: Ctx): string {
  try {
    const cfg = JSON.parse(readFileSync(join(c.projectRoot, 'monolith.config.json'), 'utf8')) as { project?: { name?: unknown } };
    if (typeof cfg.project?.name === 'string' && cfg.project.name.trim() !== '') return cfg.project.name.trim().slice(0, 80).replace(/[\r\n]/g, ' ');
  } catch {
    /* fall through */
  }
  return basename(c.projectRoot);
}

const WO = { mode: 0o666, exactMode: false, durability: 'full' as const, maxBytes: 256 * 1024 };

function write(c: Ctx, text: string, mode: 'create' | 'replace', onWarning?: (w: WriteWarning) => void): void {
  try {
    const parent = openParent(projectBoundary(c.projectRoot), dirname(join(c.projectRoot, c.relPath)), { create: true });
    const name = basename(c.relPath);
    const out = mode === 'create' ? createFile(parent, name, text, WO) : replaceFile(parent, name, text, WO);
    for (const w of out.warnings) onWarning?.(w);
  } catch (err) {
    if (err instanceof SafeWriteError) {
      if (err.code === 'WRITE_TARGET_EXISTS') throw new SpecError('SPEC_EXISTS', `${c.relPath} already exists; it was not overwritten.`, { cause: err });
      throw new SpecError('SPEC_UNSAFE', err.message, { cause: err });
    }
    throw err;
  }
}

/** Create the draft skeleton. Never overwrites. */
export function specInit(targetDir: string, onWarning?: (w: WriteWarning) => void): { path: string } {
  const c = ctxOf(targetDir);
  if (load(c) !== null) throw new SpecError('SPEC_EXISTS', `${c.relPath} already exists; it was not overwritten. Continue editing it, or run \`monolith spec status\`.`);
  write(c, serializeSpec({ status: 'draft' }, skeleton(projectName(c))), 'create', onWarning);
  return { path: c.relPath };
}

/** Mark the current text as proposed for owner review. Refused while gaps remain. Not an approval. */
export function specPropose(targetDir: string, now: () => Date = () => new Date(), onWarning?: (w: WriteWarning) => void): { path: string; digest: string; changed: boolean } {
  const c = ctxOf(targetDir);
  const spec = load(c);
  if (spec === null) throw new SpecError('SPEC_MISSING', 'There is no specification yet. Run `monolith spec init`.');
  const { state, digest } = deriveState(spec);
  if (state === 'APPROVED') throw new SpecError('SPEC_STATE', 'The specification is already approved and unchanged; nothing to propose.');
  const gaps = findGaps(spec.body);
  if (gaps.length > 0) throw new SpecError('SPEC_GAPS', `Not ready to propose: ${gaps.map(describeGap).join('; ')}. Resolve each (an explicit "Unknown — <what is needed>" is a valid answer) and run propose again.`);
  if (state === 'PROPOSED') return { path: c.relPath, digest: digest as string, changed: false };
  write(c, serializeSpec({ status: 'proposed', proposedDigest: digest as string, proposedAt: now().toISOString() }, spec.body), 'replace', onWarning);
  return { path: c.relPath, digest: digest as string, changed: true };
}

/**
 * Record the owner's approval of exactly the proposed text. The digest the owner passes must equal the digest of the
 * file now, and the file must be PROPOSED: approval of text the owner did not see, or of an edited text, is refused.
 * This binds a decision to content; it does not authenticate who ran the command (same limit as `finalize`).
 */
export function specApprove(targetDir: string, digestArg: string, now: () => Date = () => new Date(), onWarning?: (w: WriteWarning) => void): { path: string; digest: string } {
  if (!/^[0-9a-f]{16}$/.test(digestArg)) throw new SpecError('SPEC_INVALID_INPUT', 'The digest is 16 lowercase hex characters, as printed by `monolith spec status`.');
  const c = ctxOf(targetDir);
  const spec = load(c);
  if (spec === null) throw new SpecError('SPEC_MISSING', 'There is no specification to approve.');
  const { state, digest } = deriveState(spec);
  if (state !== 'PROPOSED') throw new SpecError('SPEC_STATE', `Only a PROPOSED specification can be approved; this one is ${state}. Nothing was changed.`);
  if (digest !== digestArg) throw new SpecError('SPEC_DIGEST', `The digest does not match the specification as it is now (${digest}). Review the current text; nothing was approved.`);
  write(c, serializeSpec({ status: 'approved', proposedDigest: spec.frontmatter.proposedDigest, proposedAt: spec.frontmatter.proposedAt, approvedDigest: digestArg, approvedAt: now().toISOString() }, spec.body), 'replace', onWarning);
  return { path: c.relPath, digest: digestArg };
}

export function describeGap(g: SpecGap): string {
  switch (g.problem) {
    case 'MISSING': return `section "${g.section}" is missing`;
    case 'NOT_DISCUSSED': return `section "${g.section}" is not yet discussed`;
    case 'EMPTY': return `section "${g.section}" is empty`;
    default: return `${g.section}: ${g.detail ?? g.problem}`;
  }
}

export { digestOf };
