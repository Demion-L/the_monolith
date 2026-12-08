/**
 * Project Specification (SPEC-001A) — document format and pure state derivation.
 *
 * One Markdown file, `<monolithRoot>/memory/long-term/project-spec.md`. Its frontmatter carries only the
 * review state; everything a person reviews is the body. The state is DERIVED, never trusted:
 *
 *   NOT_STARTED               no file
 *   DRAFT                     file exists; not proposed, or edited after it was proposed
 *   PROPOSED                  proposed for owner review; the body still has the proposed digest. NOT approved.
 *   APPROVED                  the owner's approval digest equals the digest of the body now
 *   CHANGED_SINCE_APPROVAL    approved once, body edited since. NOT approved any more.
 *
 * The digest is sha256 over the body (text after the frontmatter, CRLF normalised, trailing whitespace
 * trimmed), so approving binds the owner's decision to exactly the text they reviewed. No LLM, no network.
 */

import { createHash } from 'crypto';

export const SPEC_REL = 'memory/long-term/project-spec.md';
export const SPEC_STATES = ['NOT_STARTED', 'DRAFT', 'PROPOSED', 'APPROVED', 'CHANGED_SINCE_APPROVAL'] as const;
export type SpecState = (typeof SPEC_STATES)[number];

/** A section nobody has discussed yet. Its presence blocks `propose`. */
export const NOT_DISCUSSED = '_Not yet discussed._';

/** Required sections, in document order, with what belongs in each. */
export const REQUIRED_SECTIONS: ReadonlyArray<{ heading: string; hint: string }> = [
  { heading: 'Goal', hint: 'The problem and the outcome the owner wants, in their words.' },
  { heading: 'Target users', hint: 'Who uses it and what they are trying to do.' },
  { heading: 'Core workflows', hint: 'The few journeys that must work end to end.' },
  { heading: 'MVP scope', hint: 'What the first usable version includes.' },
  { heading: 'Non-goals', hint: 'What is explicitly out of the MVP.' },
  { heading: 'Constraints', hint: 'Technology, budget, time, team, compliance, platform.' },
  { heading: 'Integrations', hint: 'External systems, APIs, services; or that there are none.' },
  { heading: 'Data and security', hint: 'Data handled, sensitivity, auth, privacy requirements.' },
  { heading: 'Deployment', hint: 'Where and how it runs; who operates it.' },
  { heading: 'Acceptance signals', hint: 'Observable signs the MVP works; how the owner will judge it.' },
  { heading: 'Assumptions', hint: 'Things taken as true but NOT confirmed by the owner. One per bullet.' },
  { heading: 'Unknowns', hint: 'Open questions, each with what is needed to resolve it.' },
  { heading: 'Proposed phases', hint: '`### Phase N — title` entries, each with **Outcome:**, **Rationale:**, **Exit signal:**.' },
];

export interface SpecFrontmatter {
  status: 'draft' | 'proposed' | 'approved';
  proposedDigest?: string;
  proposedAt?: string;
  approvedDigest?: string;
  approvedAt?: string;
}

export interface ParsedSpec {
  frontmatter: SpecFrontmatter;
  body: string;
}

const FM_KEYS = ['status', 'proposedDigest', 'proposedAt', 'approvedDigest', 'approvedAt'] as const;

function normalize(s: string): string {
  return s.replace(/\r\n/g, '\n').replace(/\s+$/, '');
}

export function digestOf(body: string): string {
  return createHash('sha256').update(normalize(body)).digest('hex').slice(0, 16);
}

/** Parse the frontmatter this module writes (flat `key: value`). Anything unrecognised is a malformed file. */
export function parseSpec(text: string): ParsedSpec | { error: string } {
  const t = text.replace(/^﻿/, '').replace(/\r\n/g, '\n');
  if (!t.startsWith('---\n')) return { error: 'the file has no frontmatter.' };
  const end = t.indexOf('\n---\n', 3);
  if (end < 0) return { error: 'the frontmatter is not closed.' };
  const fm: Record<string, string> = {};
  for (const line of t.slice(4, end).split('\n')) {
    if (line.trim() === '') continue;
    const m = /^([A-Za-z]+):[ \t]*(.*)$/.exec(line);
    if (m === null) return { error: `unreadable frontmatter line: ${JSON.stringify(line.slice(0, 60))}.` };
    fm[m[1]] = m[2].trim();
  }
  const status = fm.status;
  if (status !== 'draft' && status !== 'proposed' && status !== 'approved') return { error: 'frontmatter `status` must be draft, proposed or approved.' };
  const frontmatter: SpecFrontmatter = { status };
  for (const k of FM_KEYS) if (k !== 'status' && fm[k] !== undefined && fm[k] !== '') frontmatter[k] = fm[k];
  return { frontmatter, body: t.slice(end + 5) };
}

export function serializeSpec(fm: SpecFrontmatter, body: string): string {
  const lines = ['---', 'type: project-spec', 'id: project-spec', `status: ${fm.status}`];
  for (const k of FM_KEYS) if (k !== 'status' && fm[k] !== undefined) lines.push(`${k}: ${fm[k]}`);
  lines.push('---', '');
  return lines.join('\n') + body.replace(/^\n+/, '');
}

/** The skeleton `spec init` writes. Every required section starts as NOT_DISCUSSED. */
export function skeleton(projectName: string): string {
  const parts = [
    `# ${projectName} — Project Specification`,
    '',
    '> **Status is in the frontmatter and is derived from this text.** A draft or a proposal is an AI-assisted',
    '> working document. Only a specification with status `approved` records an owner decision, and editing it',
    '> afterwards withdraws that approval. Check with `monolith spec status`.',
    '',
  ];
  for (const s of REQUIRED_SECTIONS) parts.push(`## ${s.heading}`, '', `<!-- ${s.hint} -->`, NOT_DISCUSSED, '');
  return parts.join('\n');
}

/** Body of `## <heading>` without HTML comments, trimmed; null when the heading is absent. Fenced code is not scanned for headings. */
export function sectionBody(body: string, heading: string): string | null {
  const lines = body.replace(/\r\n/g, '\n').split('\n');
  let fence: string | null = null;
  let start = -1;
  for (let i = 0; i < lines.length; i++) {
    const f = /^ {0,3}(`{3,}|~{3,})/.exec(lines[i]);
    if (f !== null) {
      if (fence === null) fence = f[1][0];
      else if (f[1][0] === fence) fence = null;
      continue;
    }
    if (fence !== null) continue;
    const h = /^##[ \t]+(.+?)[ \t]*#*[ \t]*$/.exec(lines[i]);
    if (h === null) continue;
    if (start >= 0) return clean(lines.slice(start, i));
    if (h[1] === heading) start = i + 1;
  }
  return start >= 0 ? clean(lines.slice(start)) : null;
}

function clean(lines: string[]): string {
  return lines.join('\n').replace(/<!--[\s\S]*?-->/g, '').trim();
}

export interface SpecGap {
  section: string;
  problem: 'MISSING' | 'NOT_DISCUSSED' | 'EMPTY' | 'NO_PHASES' | 'PHASE_INCOMPLETE';
  detail?: string;
}

/**
 * What prevents a proposal. Content is judged only structurally: present, discussed, non-empty. "Unknown — need X"
 * is a legitimate answer and is NOT a gap; a section left as the placeholder is.
 */
export function findGaps(body: string): SpecGap[] {
  const gaps: SpecGap[] = [];
  for (const s of REQUIRED_SECTIONS) {
    const text = sectionBody(body, s.heading);
    if (text === null) gaps.push({ section: s.heading, problem: 'MISSING' });
    else if (text.includes(NOT_DISCUSSED)) gaps.push({ section: s.heading, problem: 'NOT_DISCUSSED' });
    else if (text === '') gaps.push({ section: s.heading, problem: 'EMPTY' });
  }
  const phases = sectionBody(body, 'Proposed phases');
  if (phases !== null && phases !== '' && !phases.includes(NOT_DISCUSSED)) {
    const blocks = phases.split(/^###[ \t]+/m).slice(1);
    if (blocks.length === 0) gaps.push({ section: 'Proposed phases', problem: 'NO_PHASES', detail: 'no `### Phase N — title` entry' });
    for (const b of blocks) {
      const title = (b.split('\n')[0] ?? '').trim();
      const missing = ['Outcome', 'Rationale', 'Exit signal'].filter((k) => !new RegExp(`\\*\\*${k}:\\*\\*[ \\t]*\\S`).test(b));
      if (missing.length > 0) gaps.push({ section: 'Proposed phases', problem: 'PHASE_INCOMPLETE', detail: `${title || '(untitled)'}: missing ${missing.join(', ')}` });
    }
  }
  return gaps;
}

export function deriveState(spec: ParsedSpec | null): { state: SpecState; digest: string | null } {
  if (spec === null) return { state: 'NOT_STARTED', digest: null };
  const digest = digestOf(spec.body);
  const fm = spec.frontmatter;
  if (fm.status === 'approved') return { state: fm.approvedDigest === digest ? 'APPROVED' : 'CHANGED_SINCE_APPROVAL', digest };
  if (fm.status === 'proposed' && fm.proposedDigest === digest) return { state: 'PROPOSED', digest };
  return { state: 'DRAFT', digest };
}
