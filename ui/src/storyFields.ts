/**
 * Narrow presentation adapter for the `## Current Story` excerpt of `active.md` (UI-009B).
 *
 * NOT a Markdown parser. It recognises exactly one shape, a whole line of the form `**<Label>:** <value>`, and only
 * for a fixed list of labels. Everything else is ignored and stays available in the verbatim source text.
 * Values are plain strings for text interpolation (never HTML). They are what the document says, not facts Core
 * confirmed: Core confirms only the story id. In particular `status` is shown as written and is never interpreted as
 * a lifecycle state.
 */
import { stripDecorativeMarkers } from './knowledge';

export interface StoryFields {
  title: string | null;
  objective: string | null;
  status: string | null;
  milestone: string | null;
  branch: string | null;
}

const LABELS: Record<string, keyof StoryFields> = {
  title: 'title',
  goal: 'objective',
  status: 'status',
  'current milestone': 'milestone',
  branch: 'branch',
};

const LINE = /^\*\*([A-Za-z][A-Za-z ]{0,30}):\*\*[ \t]+(\S.*)$/;
const MAX_VALUE = 300;
// The milestone has its own "show full" control, so it may keep more of the line.
const MAX_MILESTONE = 1500;

function clean(raw: string, max: number): string | null {
  // One level of decorative backticks around the whole value (`feat/x`); inner text is left untouched.
  const v = stripDecorativeMarkers(raw.trim()).trim();
  if (v === '') return null;
  return v.length > max ? `${v.slice(0, max).trimEnd()}…` : v;
}

/** Returns the known fields found in `excerpt`, or `null` when none is found (unknown format → caller shows a fallback). */
export function extractStoryFields(excerpt: string | null): StoryFields | null {
  if (excerpt === null) return null;
  const out: StoryFields = { title: null, objective: null, status: null, milestone: null, branch: null };
  let found = false;
  for (const line of excerpt.split(/\r?\n/)) {
    const m = LINE.exec(line);
    if (m === null) continue;
    const key = LABELS[m[1].trim().toLowerCase()];
    if (key === undefined || out[key] !== null) continue; // unknown label, or a repeated one: the first wins
    const v = clean(m[2], key === 'milestone' ? MAX_MILESTONE : MAX_VALUE);
    if (v === null) continue;
    out[key] = v;
    found = true;
  }
  return found ? out : null;
}

/* Presentation splits for the objective card. Each one cuts only at a delimiter the author wrote (parentheses,
   ";", " — ", a sentence end). Without one the value stays whole: no structure is guessed on the document's behalf. */

const SHORT = 60;

/** "Name (registered …)" → name and the registration note. */
export function splitTitle(title: string): { name: string; note: string | null } {
  const m = /^(.*\S)\s+\((registered\b.*)\)$/i.exec(title);
  return m === null ? { name: title, note: null } : { name: m[1], note: m[2][0].toUpperCase() + m[2].slice(1) };
}

/** Short status for the badge and the explanation beside it. */
export function splitStatus(status: string): { badge: string; detail: string | null } {
  const m = /^(.{1,40}?)(?:\s+—\s+|;\s*|\s+(?=\())(.+)$/.exec(status);
  if (m === null) return { badge: status, detail: null };
  return { badge: m[1], detail: m[2].replace(/^\((.*)\)$/, '$1') };
}

/** "Name (version; state; more). Text" → name, up to two short facts, and everything else. Nothing is dropped. */
export function splitMilestone(value: string): { name: string | null; meta: string[]; rest: string } {
  const whole = { name: null, meta: [] as string[], rest: value };
  const m = /^(.+?)(\s+\(|;\s*|\s+—\s+)/.exec(value);
  if (m === null || m[1].length > SHORT || /[.!?]\s/.test(m[1])) return whole;
  const after = value.slice(m[0].length);
  if (!m[2].endsWith('(')) return { name: m[1], meta: [], rest: after };
  let depth = 1;
  let end = 0;
  for (; end < after.length; end++) {
    if (after[end] === '(') depth++;
    else if (after[end] === ')' && --depth === 0) break;
  }
  if (depth !== 0) return whole;
  const parts = after.slice(0, end).split(';').map((x) => x.trim()).filter(Boolean);
  let n = 0;
  while (n < 2 && n < parts.length && parts[n].length <= 40) n++;
  const left = parts.slice(n).join('; ');
  const tail = after.slice(end + 1).replace(/^[\s.;,—]+/, '');
  return { name: m[1], meta: parts.slice(0, n), rest: [left === '' || /[.!?]$/.test(left) ? left : `${left}.`, tail].filter(Boolean).join(' ') };
}

/** The first sentence or clause stands out; the rest is its explanation. */
export function splitLead(value: string): { lead: string | null; rest: string } {
  const m = /^(.{1,60}?(?:\.(?=\s+[A-Z])|;))\s+(.+)$/.exec(value);
  return m === null ? { lead: null, rest: value } : { lead: m[1], rest: m[2] };
}

/* Status bar. All of it colours the document's own words; nothing here is a lifecycle fact. */

export type StatusKind = 'progress' | 'done' | 'planned' | 'attention' | 'failed' | 'dropped' | 'unknown';

const KINDS: [StatusKind, RegExp][] = [
  ['progress', /^(in[ _-]?progress|active)\b/i],
  ['done', /^(complete|completed|finalized|accepted|done|merged|released)\b/i],
  ['planned', /^(planned|proposed|not started|deferred|backlog)\b/i],
  ['attention', /^(blocked|on hold|paused|waiting|awaiting|in review|review)\b/i],
  ['failed', /^(failed|rejected)\b/i],
  ['dropped', /^(cancelled|canceled|superseded|abandoned)\b/i],
];

export function statusKind(badge: string): StatusKind {
  return KINDS.find(([, re]) => re.test(badge.trim()))?.[0] ?? 'unknown';
}

export interface StatusTag {
  text: string;
  icon: string;
}

function tagIcon(text: string): string {
  if (/^not in\b/i.test(text)) return '⊘';
  if (/^(not|un)/i.test(text)) return '○';
  if (/\b(blocked|waiting|awaiting|failed)\b/i.test(text)) return '!';
  if (/\b(finalized|accepted|merged|verified|passed)\b/i.test(text)) return '✓';
  if (/\b(umbrella|open)\b/i.test(text)) return '◇';
  return '•';
}

/** A list the author wrote with ";" or "," becomes tags, only when every item is short. Prose stays prose (`null`). */
export function statusTags(detail: string): StatusTag[] | null {
  if (/[()]|\.\s/.test(detail)) return null;
  const parts = detail.split(/[;,]/).map((x) => x.trim()).filter(Boolean);
  if (parts.length === 0 || parts.some((x) => x.length > 40)) return null;
  return parts.map((text) => ({ text, icon: tagIcon(text) }));
}
