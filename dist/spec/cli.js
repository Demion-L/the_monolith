/* eslint-disable no-console */
/**
 * `monolith spec ...` (SPEC-001A): status | init | propose | approve.
 * `status` is read-only. The others change only the one specification file.
 */
import { reportWriteWarning } from '../root/index.js';
import { SpecError, describeGap, specApprove, specInit, specPropose, specStatus } from './store.js';
export const SPEC_USAGE = `Usage: monolith spec status [--json]
       monolith spec init
       monolith spec propose
       monolith spec approve --digest <16 hex>`;
const STATE_MEANING = {
    NOT_STARTED: 'no specification yet',
    DRAFT: 'working draft — NOT proposed, NOT approved',
    PROPOSED: 'proposed for owner review — NOT approved',
    APPROVED: 'APPROVED by the owner for the text with the digest below',
    CHANGED_SINCE_APPROVAL: 'edited after approval — the approval no longer applies; NOT approved',
};
/** Escape control characters: project-controlled text must not forge terminal output. */
// eslint-disable-next-line no-control-regex
const printable = (s) => s.replace(/[\u0000-\u0009\u000b-\u001f\u007f-\u009f\u2028\u2029]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`);
function nextStep(s) {
    switch (s.state) {
        case 'NOT_STARTED':
            return s.onboarding === 'OFFER'
                ? 'Fresh project, no specification: offer conversational discovery (skill project-discovery), then `monolith spec init`.'
                : 'Not a fresh project: do not start onboarding unprompted. Start discovery only if the owner asks (`monolith spec init`).';
        case 'DRAFT':
            return s.gaps.length > 0 ? 'Continue the discovery dialogue and resolve the gaps, then `monolith spec propose`.' : 'No gaps: `monolith spec propose`.';
        case 'PROPOSED':
            return `Waiting for the owner. Do NOT implement the application. The owner approves with: monolith spec approve --digest ${s.digest}`;
        case 'APPROVED':
            return 'Approved. Phase execution is not automated; it starts only when the owner directs it.';
        case 'CHANGED_SINCE_APPROVAL':
            return 'Treat the project as unapproved. Revise, then `monolith spec propose` and ask the owner to approve again.';
    }
}
export function renderStatus(s) {
    const l = [
        `Specification: ${s.state} (${STATE_MEANING[s.state]})`,
        `File: ${printable(s.path)}`,
        `Digest: ${s.digest ?? '—'}`,
        `Project: ${s.freshness.fresh ? 'FRESH (only the init scaffold is present)' : `EXISTING (${s.freshness.reasons.map(printable).join('; ')})`}`,
        `Onboarding: ${s.onboarding}`,
    ];
    if (s.state !== 'NOT_STARTED')
        l.push(`Gaps: ${s.gaps.length === 0 ? 'none' : ''}`, ...s.gaps.map((g) => `  - ${describeGap(g)}`));
    if (s.frontmatter?.proposedAt !== undefined)
        l.push(`Proposed at: ${printable(s.frontmatter.proposedAt)}`);
    if (s.frontmatter?.approvedAt !== undefined)
        l.push(`Approved at: ${printable(s.frontmatter.approvedAt)}`);
    l.push(`Next: ${nextStep(s)}`);
    return l.join('\n');
}
/** Returns the exit code: 0 ok, 1 usage or refusal. */
export async function runSpecCommand(args, targetDir = process.cwd()) {
    const [sub, ...rest] = args;
    try {
        switch (sub) {
            case 'status': {
                if (rest.some((a) => a !== '--json') || rest.length > 1)
                    throw new SpecError('SPEC_INVALID_INPUT', SPEC_USAGE);
                const s = specStatus(targetDir);
                console.log(rest[0] === '--json' ? JSON.stringify({ ...s, next: nextStep(s) }, null, 2) : renderStatus(s));
                return 0;
            }
            case 'init': {
                if (rest.length > 0)
                    throw new SpecError('SPEC_INVALID_INPUT', SPEC_USAGE);
                const r = specInit(targetDir, reportWriteWarning);
                console.log(`Created ${r.path} (status: draft). Fill it in through the conversation; nothing is proposed or approved yet.`);
                return 0;
            }
            case 'propose': {
                if (rest.length > 0)
                    throw new SpecError('SPEC_INVALID_INPUT', SPEC_USAGE);
                const r = specPropose(targetDir, undefined, reportWriteWarning);
                console.log(`${r.changed ? 'Proposed' : 'Already proposed'}: ${r.path}\nDigest: ${r.digest}\nThis is an AI-assisted PROPOSAL, not an owner decision. No application work may start.\nThe owner reviews the file and, if satisfied, approves exactly this text with:\n  monolith spec approve --digest ${r.digest}`);
                return 0;
            }
            case 'approve': {
                if (rest.length !== 2 || rest[0] !== '--digest')
                    throw new SpecError('SPEC_INVALID_INPUT', SPEC_USAGE);
                const r = specApprove(targetDir, rest[1], undefined, reportWriteWarning);
                console.log(`Approved ${r.path} (digest ${r.digest}). Editing it again withdraws this approval. Implementation of the proposed phases still starts only when the owner directs it.`);
                return 0;
            }
            default:
                throw new SpecError('SPEC_INVALID_INPUT', `${sub === undefined ? 'Missing subcommand.' : `Unknown spec subcommand: ${JSON.stringify(printable(sub))}`}\n${SPEC_USAGE}`);
        }
    }
    catch (err) {
        if (err instanceof SpecError) {
            console.error(err.message);
            return 1;
        }
        throw err;
    }
}
/** Lines for the SessionStart hook. Read-only; never throws; empty when there is nothing to say. */
export function specSessionLines(targetDir) {
    try {
        const s = specStatus(targetDir);
        const skill = `${printable(s.path.slice(0, s.path.indexOf('/memory/')))}/skills/project-discovery/SKILL.md`;
        switch (s.state) {
            case 'NOT_STARTED':
                return s.onboarding === 'OFFER'
                    ? [`Project specification: none, and this is a fresh project (only the init scaffold). Project intent is NOT established. Greet the owner and offer conversational discovery. Read ${skill} before your first discovery reply. Essentials: ask at most three questions per turn; after the first substantive answer from the owner run \`monolith spec init\` and record it; guesses go under Assumptions, gaps under Unknowns; do not start building anything.`]
                    : [];
            case 'DRAFT':
                return [`Project specification: DRAFT (unapproved, ${s.gaps.length} gap(s)) at ${printable(s.path)}. Resume discovery per ${skill}; do not implement the application.`];
            case 'PROPOSED':
                return [`Project specification: PROPOSED, awaiting owner review (NOT approved) at ${printable(s.path)}. Do not implement the application. The owner approves with \`monolith spec approve --digest ${s.digest}\`.`];
            case 'CHANGED_SINCE_APPROVAL':
                return [`Project specification: edited after approval; the approval no longer applies (NOT approved) at ${printable(s.path)}. Do not implement the application.`];
            default:
                return [];
        }
    }
    catch {
        return [];
    }
}
