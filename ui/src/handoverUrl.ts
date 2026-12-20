/**
 * Handover view state <-> URL query parameters. Parsing is strict: anything unknown is dropped, never trusted.
 *   hv = comma list of open blocks, ef = evidence filter, es = evidence story id, if = issue filter.
 */
import type { DetailId, EvidenceFilter, IssueFilter } from './handoverView';

export interface ViewState {
  open: DetailId[];
  evidence: EvidenceFilter;
  story: string | null;
  issues: IssueFilter;
}

const BLOCKS: readonly DetailId[] = ['issues', 'evidence', 'stories', 'missions', 'execution', 'architecture', 'limits'];
const EVIDENCE: readonly EvidenceFilter[] = ['all', 'failed', 'stale', 'verified', 'reported', 'unknown', 'observed'];
const KINDS = ['conflict', 'unverified', 'attention'] as const;
const TOKEN = /^[A-Za-z0-9._:-]{1,80}$/;

export function readViewState(search: string): ViewState {
  const p = new URLSearchParams(search);
  const open = (p.get('hv') ?? '').split(',').filter((x): x is DetailId => (BLOCKS as readonly string[]).includes(x));
  const ef = p.get('ef') ?? 'all';
  const es = p.get('es');
  const f = p.get('if') ?? '';
  let issues: IssueFilter = null;
  if (f === 'gov') issues = { type: 'governance' };
  else if (f.startsWith('kind:') && (KINDS as readonly string[]).includes(f.slice(5))) issues = { type: 'kind', value: f.slice(5) as (typeof KINDS)[number] };
  else if (f.startsWith('code:') && TOKEN.test(f.slice(5))) issues = { type: 'code', value: f.slice(5) };
  return {
    open: [...new Set(open)],
    evidence: (EVIDENCE as readonly string[]).includes(ef) ? (ef as EvidenceFilter) : 'all',
    story: es !== null && TOKEN.test(es) ? es : null,
    issues,
  };
}

/** Only non-default parts are written, so a plain Handover link stays plain. */
export function viewStateToParams(v: ViewState): Record<string, string> {
  const out: Record<string, string> = {};
  if (v.open.length > 0) out.hv = BLOCKS.filter((b) => v.open.includes(b)).join(',');
  if (v.evidence !== 'all') out.ef = v.evidence;
  if (v.story !== null) out.es = v.story;
  if (v.issues !== null) out.if = v.issues.type === 'governance' ? 'gov' : `${v.issues.type}:${v.issues.value}`;
  return out;
}
