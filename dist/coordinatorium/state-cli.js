/* eslint-disable no-console */
/**
 * `monolith state ...` — where the operational state lives, and explicit adoption.
 */
import { adoptState, formatPlan } from './adopt.js';
import { resolveStateLocation, collectStateProvenance, describeFile, formatSplitBrain } from './state-location.js';
import { reportWriteWarning } from '../root/index.js';
import { forceRecoverLock, inspectLockState } from './lock.js';
const STATE_USAGE = `Usage:
  monolith state status
  monolith state lock [--json]        Read-only: who holds the state lock, and what an interrupted write left behind
  monolith state lock recover --confirm <token>
    Operator only: remove a lock that cannot be proven dead (run it in your own terminal, after checking that no
    MONOLITH process still uses this repository). A live holder is never removed; state.json is not touched.
  monolith state adopt <source> [--upgrade-v2] [--apply]
    <source> is a state.json file or a directory containing one. Without --apply it only previews.`;
export async function runStateStatus(args, targetDir = process.cwd()) {
    if (args.length > 0)
        throw new Error(`Unexpected argument ${JSON.stringify(args[0].slice(0, 40))}.\n${STATE_USAGE}`);
    const loc = resolveStateLocation(targetDir);
    const p = collectStateProvenance(loc);
    console.log('State provenance');
    console.log(`  MONOLITH version:     ${p.monolithVersion}`);
    console.log(`  project root:         ${p.projectRoot}`);
    console.log(`  repository identity:  ${p.repositoryIdentity ?? '(not a git repository)'}`);
    console.log(`  git common dir:       ${p.gitCommonDir ?? '(none)'}`);
    console.log(`  mode:                 ${p.kind === 'git-common-dir' ? 'shared' : p.mode === 'isolated' ? 'isolated' : 'local'}${p.localReason ? ` (${p.localReason})` : ''}`);
    console.log(`  canonical state:      ${p.canonicalStatePath}`);
    console.log(`  state:                ${describeFile(p.canonical)}`);
    console.log(`  worktrees:            ${p.worktreeCount === null ? '(unknown)' : p.worktreeCount}`);
    const sb = formatSplitBrain(p);
    if (sb.length === 0) {
        console.log('  split-brain:          none detected (this is not a verification of consistency)');
    }
    else {
        console.log('');
        for (const l of sb)
            console.log(l);
    }
    const quiet = p.splitBrain.candidates.filter((c) => !c.mayHoldUserData);
    for (const c of quiet)
        console.log(`  note: empty local scaffold ${c.path} (${describeFile(c)}) is not counted as a competing state.`);
}
export async function runStateAdopt(args, targetDir = process.cwd()) {
    let apply = false;
    let upgradeV2 = false;
    const positional = [];
    for (const a of args) {
        if (a === '--apply')
            apply = true;
        else if (a === '--upgrade-v2')
            upgradeV2 = true;
        else if (a.startsWith('--'))
            throw new Error(`Unknown option ${JSON.stringify(a.slice(0, 40))}.\n${STATE_USAGE}`);
        else
            positional.push(a);
    }
    if (positional.length !== 1)
        throw new Error(STATE_USAGE);
    const loc = resolveStateLocation(targetDir);
    const result = await adoptState(loc, positional[0], { apply, upgradeV2, onWarning: (w) => reportWriteWarning(w) }, targetDir);
    for (const l of formatPlan(result.plan, result.applied, result.backupPath))
        console.log(l);
    if (!apply && !result.plan.canApply)
        process.exitCode = 1;
}
function formatLockFile(label, f) {
    if (f === null)
        return `  ${label.padEnd(16)}none`;
    const who = f.kind === 'held' ? `pid ${f.pid}` : 'not a lock record';
    return `  ${label.padEnd(16)}${who}: ${f.verdict} (${f.reason})${f.token ? `, token ${f.token}` : ''}\n    ${f.path}`;
}
function lockAdvice(f) {
    if (f.verdict === 'alive')
        return 'A running process holds it: wait for that command to finish.';
    if (f.verdict === 'dead')
        return 'Its holder is gone: the next command that writes state recovers it automatically.';
    return `Its holder cannot be proven dead (${f.reason}). The owner confirms that no MONOLITH command is running on this repository (on this or any other machine or container that shares it), then runs in their own terminal: monolith state lock recover --confirm ${f.token ?? '<token>'}`;
}
export async function runStateLock(args, targetDir = process.cwd()) {
    const lockPath = `${resolveStateLocation(targetDir).statePath}.lock`;
    if (args[0] === 'recover') {
        const [, flag, token, ...extra] = args;
        if (flag !== '--confirm' || token === undefined || extra.length > 0)
            throw new Error(STATE_USAGE);
        const { removed } = await forceRecoverLock(lockPath, token);
        for (const path of removed)
            console.log(`Removed ${path}`);
        console.log('state.json was not touched. Check with `monolith mission list`.');
        return;
    }
    const json = args.length === 1 && args[0] === '--json';
    if (args.length > 0 && !json)
        throw new Error(STATE_USAGE);
    const report = inspectLockState(lockPath);
    if (json) {
        console.log(JSON.stringify(report));
        return;
    }
    console.log('State lock');
    console.log(formatLockFile('lock:', report.lock));
    console.log(formatLockFile('recovery mutex:', report.mutex));
    const holder = report.lock ?? report.mutex;
    // A claim left behind means automatic recovery already failed once half-way and will not reclaim that mutex.
    const stuck = report.mutex !== null && (report.mutex.verdict === 'unknown' || report.residue.some((n) => n.endsWith(`.claim.${report.mutex?.token}`)));
    if (holder !== null) {
        const alive = [report.lock, report.mutex].find((f) => f?.verdict === 'alive');
        console.log(`  next step:      ${lockAdvice(alive ?? (stuck ? { ...holder, verdict: 'unknown', reason: report.mutex?.reason ?? holder.reason } : holder))}`);
    }
    if (report.residue.length > 0) {
        console.log('  leftovers of interrupted writes (never read as state, never removed automatically):');
        for (const name of report.residue)
            console.log(`    ${name}`);
    }
}
export async function runState(args, targetDir = process.cwd()) {
    const [sub, ...rest] = args;
    if (sub === 'status')
        return runStateStatus(rest, targetDir);
    if (sub === 'adopt')
        return runStateAdopt(rest, targetDir);
    if (sub === 'lock')
        return runStateLock(rest, targetDir);
    throw new Error(`Unknown state subcommand: ${sub ?? '(none)'}\n${STATE_USAGE}`);
}
