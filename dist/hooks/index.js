/* eslint-disable no-console */
/**
 * Claude Code hooks (GOV-EVOLUTION Phase 6). Core defines the rules; hooks only invoke them.
 *
 *   monolith hook session-start   SessionStart: injects project context (active story, missions,
 *                                 governance findings) as `additionalContext`.
 *   monolith hook stop            Stop: diagnostic reminder only. NEVER blocks: no `decision`,
 *                                 no `continue:false`, no exit 2; does nothing when
 *                                 `stop_hook_active` is true (no Stop loop).
 *   monolith hook pre-compact     PreCompact: prints plain-text instructions that Claude Code adds to the
 *                                 compaction summary (what to preserve; a reminder to record a checkpoint).
 *                                 Never blocks (no exit 2, no `decision`), never writes a checkpoint itself.
 *   monolith hook pre-tool-use    PreToolUse (Managed Execution): when `execution.mode` is "managed", enrols the first
 *                                 implementation action in a Mission (Core `enrollMission`) and denies the controlled write
 *                                 if enrolment is impossible. Unmanaged projects: silent no-op. Reads never create a Mission.
 *   monolith hook wait-inbox      asyncRewake waiter (opt-in, AGENT-COMM-001B): polls the durable task state read-only and exits 2
 *                                 with a factual notice when an owner-approved task or requested changes appear for this
 *                                 executor. A signal only: it claims, approves and authorizes nothing (`transport/wake.ts`).
 *   monolith hook status          Honest report of the execution mode and whether the hook is installed.
 *   monolith hook print-config [--managed]
 *                                 Prints the opt-in settings snippet to stdout. Writes nothing and
 *                                 never touches any Claude Code settings file.
 *
 * Fail-safe: every fault ends in exit 0 with a short `systemMessage` (or silence) — EXCEPT a controlled write in managed
 * mode whose enrolment failed: that is denied (fail closed), by design. Only `pre-tool-use` writes anything (the
 * Mission record, via Core). No recursion: a hook started by a hook (`MONOLITH_HOOK_ACTIVE`) exits silently.
 * Cost: one dashboard read per session start / stop, never per tool call.
 */
import { readDashboardModel } from '../readmodel/index.js';
import { buildGovernanceReport } from '../governance/check.js';
import { sanitizeSingleLine } from '../brief/sanitize.js';
import { buildRecoveryPacket, renderRecoveryPacket } from '../handover/recovery.js';
import { evidenceStore } from '../handover/evidence.js';
import { readGitView } from '../handover/git.js';
import { appendFileSync } from 'fs';
import { enrollMission, currentMissions, releaseSession } from '../coordinatorium/enrollment.js';
import { deriveExecutionContext, describeOwnership, resolveWorktreeRoot } from '../coordinatorium/context.js';
import { resolveStateLocation, stateReadTargetOf, stateWriteTargetOf } from '../coordinatorium/state-location.js';
import { activeStoryIdentityOfActiveMd } from '../finalize/core.js';
import { readConfigFile, readProjectFile, resolveMonolithRoot } from '../root/index.js';
import { buildInboxLines } from '../transport/inbox.js';
import { runWaiter } from '../transport/wake.js';
import { specSessionLines } from '../spec/cli.js';
import { readExecutionConfig } from '../coordinatorium/execution-config.js';
import { listMissions } from '../coordinatorium/mission.js';
import { classifyToolUse } from './classify.js';
import { buildExecutionStatus } from './execution-status.js';
import { KIRO_NOTE, QWEN_NOTE, kiroHooksSnippet, normalizeToolCall, qwenHooksSnippet, renderForHost, runHostInstall } from './hosts.js';
import { CODEX_TRUST_NOTE, codexHooksSnippet, codexMcpSnippet, codexSandboxSnippet, runHookInstall } from './codex.js';
export const HOOK_USAGE = 'Usage: monolith hook session-start | session-end | stop | pre-compact | pre-tool-use | wait-inbox | status | print-config [--managed [--require-managed]] [--wake] | install --host codex|qwen-code|kiro [--managed [--require-managed]]  (hook events accept --host claude-code|codex|qwen-code|kiro; qwen-code and kiro are EXPERIMENTAL; print-config --mcp [--read-only] | --sandbox --host codex print Codex config blocks)';
export const HOST_AGENT = 'claude-code';
export const HOOK_HOSTS = ['claude-code', 'codex', 'qwen-code', 'kiro'];
/** `--host <name>` of a hook command; Claude Code when absent. An unknown name is an error, never silently another host. */
export function hostOfArgs(args) {
    const i = args.indexOf('--host');
    if (i === -1)
        return HOST_AGENT;
    const v = args[i + 1];
    return HOOK_HOSTS.includes(v) ? v : null;
}
/** Larger than any real tool call (a whole file travels in a `Write`). Beyond it the call cannot be judged: managed projects deny. */
export const MAX_STDIN_BYTES = 16 * 1024 * 1024;
const MAX_LINES = 12;
export function parseHookInput(raw) {
    try {
        const v = JSON.parse(raw);
        return typeof v === 'object' && v !== null && !Array.isArray(v) ? v : {};
    }
    catch {
        return {};
    }
}
const one = (s) => sanitizeSingleLine(s).slice(0, 200);
/** Context lines from Core's recovery packet (host-independent logic lives in `handover/recovery.ts`). */
export function buildSessionContext(projectRoot) {
    const model = readDashboardModel(projectRoot);
    const report = buildGovernanceReport(projectRoot, model);
    const packet = buildRecoveryPacket(projectRoot, { model, report });
    return { lines: renderRecoveryPacket(packet).split('\n'), report };
}
export function handleSessionStart(projectRoot, extraLines = []) {
    try {
        const { lines: base } = buildSessionContext(projectRoot);
        const lines = [...base, ...extraLines];
        return { hookSpecificOutput: { hookEventName: 'SessionStart', additionalContext: lines.join('\n') } };
    }
    catch {
        return { systemMessage: 'MONOLITH session hook: project context could not be computed; continuing without it.' };
    }
}
// ---------------------------------------------------------------------------
// Managed Execution
// ---------------------------------------------------------------------------
/** The directory the host says the agent works in (payload `cwd`), falling back to the process directory. */
function hostDir(input, cwd) {
    return typeof input.cwd === 'string' && input.cwd !== '' ? input.cwd : cwd;
}
/**
 * The active story, ONLY when active.md names it unambiguously (the same single `**Story:**` line Finalize uses).
 * Anything else (no file, no section, several or malformed lines, unreadable) yields undefined: no story signal, and
 * nothing is guessed. Used so that a Story switch in the same worktree is a CONFLICT instead of a silent reuse.
 */
export function activeStoryIdForHook(root) {
    try {
        const r = readProjectFile(root, `${resolveMonolithRoot(root).monolithRoot}/memory/working/active.md`);
        if (!r.ok)
            return undefined;
        const id = activeStoryIdentityOfActiveMd(r.content);
        return id.ok ? id.id : undefined;
    }
    catch {
        return undefined;
    }
}
function contextFor(input, cwd, intent, storyId, host = HOST_AGENT) {
    return deriveExecutionContext(hostDir(input, cwd), { agent: host, source: 'hook:PreToolUse', sessionId: input.session_id, intent, ...(storyId !== undefined ? { storyId } : {}) });
}
/** Facts for SessionStart / Stop: execution mode, this context's missions, other contexts' active missions. Never writes. */
export async function buildExecutionLines(input, cwd, host = HOST_AGENT) {
    const root = resolveWorktreeRoot(hostDir(input, cwd));
    const st = buildExecutionStatus(root);
    const lines = [`Execution: ${st.summary}`];
    try {
        const ctx = contextFor(input, cwd, 'read', undefined, host);
        const target = stateReadTargetOf(resolveStateLocation(root));
        const mine = await currentMissions(target, ctx);
        if (mine.length > 0) {
            lines.push(`Mission(s) owned by this worktree: ${mine.map((m) => `${one(m.id)} (${one(m.title)})`).join('; ')}. ` +
                'Work continues under it; a new session resumes it after the previous session ended; if that session may still be live (or crashed) the new one is refused until `monolith mission handoff`. A crash leaves it in progress — it is never closed automatically. Record facts with `monolith mission checkpoint`.');
        }
        else if (st.config.mode === 'managed') {
            lines.push('No mission is registered for this worktree yet. One is registered automatically at the first implementation action (reading and discussion register nothing).');
        }
        for (const m of (await listMissions(target)).filter((x) => x.status === 'in_progress' && x.owner !== undefined && x.owner.worktree !== ctx.worktree)) {
            const v = describeOwnership(m, ctx);
            lines.push(`Active mission of another context: ${one(m.id)} — ${one(v.detail)}${v.liveness === 'confirmed-orphaned' ? ' (confirmed orphaned: continue it only with `monolith mission handoff ' + one(m.id) + ' --reason "..."`)' : ''}. It is not yours; do not checkpoint or finish it.`);
        }
    }
    catch {
        lines.push('Mission ownership could not be read; nothing was assumed.');
    }
    return lines;
}
function deny(reason) {
    return { hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: reason } };
}
/**
 * PreToolUse. Returns the JSON for stdout, or null for "no opinion" (the host's own permission flow continues; this
 * hook NEVER answers "allow", so it cannot override the user's permission rules).
 *
 *   unmanaged project              -> null
 *   read / governed / external /
 *   uncontrolled action            -> null (never creates a mission)
 *   implementation action          -> Core enrolment:
 *       CREATED   -> additionalContext with the Mission id (the agent must know it)
 *       REUSED    -> null (or a one-line note after a restart)
 *       CONFLICT  -> deny
 *       UNAVAILABLE -> deny, or allow-with-warning when `execution.onEnrollmentFailure` is "allow"
 */
export const REQUIRE_MANAGED_FLAG = '--require-managed';
/** Why a configuration cannot satisfy a project hook that REQUIRES managed mode. Categories only: no config content is echoed. */
function requiredProblem(cfg, configExists) {
    if (cfg.status === 'unreadable')
        return 'monolith.config.json is unreadable or is not valid JSON';
    if (cfg.status === 'invalid')
        return 'monolith.config.json has an invalid or unknown execution.mode';
    return configExists ? 'monolith.config.json sets execution.mode to "off", which contradicts the hook' : 'monolith.config.json does not enable execution.mode "managed"';
}
/**
 * `requireManaged` is set ONLY by the `--require-managed` argument of the hook command in the project's own Claude
 * Code settings: the owner's explicit declaration that this project must be managed. It is read from argv, never from
 * stdin, a transcript or a tool argument. When it is set and the configuration does not say "managed" (invalid,
 * unreadable, unknown, off or absent), controlled implementation is denied instead of ungoverned.
 */
export async function handlePreToolUse(input, cwd = process.cwd(), opts = {}) {
    const dir = hostDir(input, cwd);
    const root = resolveWorktreeRoot(dir);
    const cfg = readExecutionConfig(root);
    if (opts.requireManaged === true && cfg.mode !== 'managed') {
        const n = normalizeToolCall(opts.host ?? HOST_AGENT, input.tool_name, input.tool_input);
        const cls = classifyToolUse(n.name, n.input, dir, root);
        if (cls.action !== 'implementation')
            return null;
        const exists = readConfigFile(root).status !== 'absent';
        return deny(`MONOLITH Managed Execution is REQUIRED by this project's hook, but ${requiredProblem(cfg, exists)}. This ${one(input.tool_name ?? 'tool')} call was blocked and nothing was changed. Recovery: the owner fixes monolith.config.json in a terminal so that it contains {"execution": {"mode": "managed"}} (check with \`monolith hook status\`), or removes ${REQUIRE_MANAGED_FLAG} from the project hook to accept advisory mode. Reading and \`monolith\` diagnostics still work. Tell the owner; do not work around this check.`);
    }
    // An unknown mode governs nothing (documented, loud). A declared "managed" with a bad sibling value is still enforced.
    if (cfg.status !== 'ok' && cfg.mode !== 'managed') {
        return { systemMessage: `MONOLITH: execution mode could not be determined (${one(cfg.detail ?? '')}); this write is NOT governed by Managed Execution. Fix monolith.config.json.` };
    }
    if (cfg.mode !== 'managed')
        return null;
    const configNote = cfg.status !== 'ok' ? `MONOLITH: monolith.config.json has a problem (${one(cfg.detail ?? '')}); Managed Execution stays enforced with onEnrollmentFailure "deny". Fix monolith.config.json.` : null;
    const n = normalizeToolCall(opts.host ?? HOST_AGENT, input.tool_name, input.tool_input);
    const cls = classifyToolUse(n.name, n.input, dir, root);
    if (cls.action !== 'implementation')
        return null;
    const stop = 'Tell the owner; do not work around this check.';
    if (cls.operatorOnly === true) {
        return deny(`MONOLITH Managed Execution: \`monolith state lock recover\` is the owner's command; it removes a lock on their confirmation and is run in their own terminal. Show them the output of \`monolith state lock\`. ${stop}`);
    }
    let result;
    try {
        const ctx = contextFor(input, cwd, 'implement', activeStoryIdForHook(root), opts.host ?? HOST_AGENT);
        result = await enrollMission(stateWriteTargetOf(resolveStateLocation(root)), ctx);
    }
    catch (err) {
        result = { status: 'UNAVAILABLE', missionId: null, reason: err instanceof Error ? one(`${err.name}: ${err.message}`) : 'unknown error' };
    }
    const out = (o) => (configNote === null ? o : { ...(o ?? {}), systemMessage: configNote });
    switch (result.status) {
        case 'CREATED':
            return out({ hookSpecificOutput: { hookEventName: 'PreToolUse', additionalContext: `MONOLITH Managed Execution registered this implementation work as mission ${result.missionId} (owner: this worktree). Record real progress with \`monolith mission checkpoint ${result.missionId} --summary "..."\`; finish it with \`monolith mission finish\` only when the work is actually done.` } });
        case 'REUSED':
            return out(result.resumedFromSession !== undefined
                ? { hookSpecificOutput: { hookEventName: 'PreToolUse', additionalContext: `MONOLITH: resumed mission ${result.missionId} of this worktree (previous session ${one(result.resumedFromSession)}). Check its checkpoints (\`monolith mission checkpoints ${result.missionId}\`) before continuing.` } }
                : null);
        case 'CONFLICT':
            return deny(`MONOLITH Managed Execution: ${sanitizeSingleLine(result.reason).slice(0, 700)} (${(result.candidates ?? []).join(', ')}). This ${one(input.tool_name ?? 'tool')} call was blocked and nothing was changed. Read-only diagnostics (\`monolith mission current\`, \`git status\`, \`git worktree list\`) still work. To work in parallel WITHOUT touching the existing Mission, create your own worktree with \`monolith worktree add <name>\` and start a session there; to take this Mission over, the owner decides (\`monolith mission finish\` or \`monolith mission handoff\`). ${stop}`);
        default:
            if (cfg.onEnrollmentFailure === 'allow') {
                return { systemMessage: `MONOLITH Managed Execution: enrolment failed (${one(result.reason)}); the write proceeds because execution.onEnrollmentFailure is "allow". This write is NOT tracked by a mission.` };
            }
            return deny(`MONOLITH Managed Execution: this ${one(input.tool_name ?? 'tool')} call was blocked because the work could not be enrolled in a mission (${one(result.reason)}). Nothing was written.${/\bLock/.test(result.reason) ? ' Diagnose it (read-only, allowed): `monolith state lock`; it names the holder and, where only the owner may clear it, the exact command.' : ''} ${stop}`);
    }
}
export function handleStop(projectRoot, input, managedNote = null) {
    if (input.stop_hook_active === true)
        return null;
    try {
        const model = readDashboardModel(projectRoot);
        const notes = [];
        const active = model.currentMissions.data?.active ?? [];
        if (active.length > 0) {
            notes.push(`mission ${active.map((m) => one(m.id)).join(', ')} is still in progress (checkpoint or finish it)`);
            // Only an objectively observable signal is reported: uncommitted changes while a mission is open.
            const dirs = (() => {
                try {
                    return [evidenceStore(projectRoot).dirRel];
                }
                catch {
                    return [];
                }
            })();
            const view = readGitView(projectRoot, dirs);
            if (view.dirty === true)
                notes.push('the working tree has uncommitted changes — consider `monolith mission checkpoint` to record progress');
            const withoutCheckpoint = (model.history?.data?.missions ?? []).filter((m) => m.status === 'in_progress' && m.checkpointCount === 0);
            if (withoutCheckpoint.length > 0)
                notes.push(`no checkpoint is recorded for ${withoutCheckpoint.map((m) => one(m.id)).join(', ')}`);
        }
        if (managedNote !== null)
            notes.push(managedNote);
        const report = buildGovernanceReport(projectRoot, model);
        if (report.result === 'ISSUES_FOUND')
            notes.push(`governance check reports ${report.counts.error} error(s), ${report.counts.warning} warning(s)`);
        if (notes.length > 0)
            notes.push('before a final report on autonomous work, run `monolith handover check`');
        return notes.length === 0 ? null : { systemMessage: `MONOLITH: ${notes.join('; ')}.` };
    }
    catch {
        return null;
    }
}
/**
 * PreCompact: text for the compaction summary. Plain stdout is the only channel Claude Code documents for it
 * (`systemMessage` is discarded). It states what MONOLITH knows; it records nothing and invents nothing.
 */
export function handlePreCompact(projectRoot, ownedIds = null) {
    try {
        const p = buildRecoveryPacket(projectRoot);
        const lines = [];
        if (ownedIds !== null)
            lines.push(ownedIds.length > 0 ? `Mission(s) owned by this worktree: ${ownedIds.join(', ')} (continue only these; others belong to other contexts).` : 'No mission is owned by this worktree.');
        if (p.activeStory.known && p.activeStory.value.kind === 'ids')
            lines.push(`Active story: ${p.activeStory.value.ids.join(', ')}.`);
        if (p.activeMissions.known && p.activeMissions.value.length > 0) {
            lines.push(`Active mission(s): ${p.activeMissions.value.map((m) => `${m.id} (${m.title})`).join('; ')}.`);
            if (p.lastCheckpoint.known)
                lines.push(`Last recorded checkpoint: ${p.lastCheckpoint.value.id} — ${p.lastCheckpoint.value.summary}`);
            else
                lines.push('No checkpoint is recorded for the active mission(s).');
            lines.push('Preserve in the summary: what is done, what remains, decisions taken and why, and the commands whose results were observed. Progress made since the last checkpoint is not yet recorded: after compaction record it with `monolith mission checkpoint <id> --summary "..." --remaining "..."` — only facts, never invented.');
        }
        if (lines.length === 0)
            return null;
        return `MONOLITH state to preserve across compaction (read-only snapshot):\n${lines.join('\n')}`;
    }
    catch {
        return null;
    }
}
/**
 * The SessionStart hook alone, as `monolith init` installs it for Claude Code. It only injects read-only context
 * (including the project-discovery offer); it grants no execution privilege and does not enable Managed Execution.
 */
export function sessionStartConfigSnippet() {
    // Optional discovery hook: it never blocks the session (always exits 0), but it must not fail silently either. The
    // version string cannot tell a pre-SPEC-001A CLI apart, so probe for the `spec` command itself. Plain stdout from a
    // SessionStart hook reaches the agent as context, so the owner is told. This does not touch Managed Execution hooks.
    const command = 'if ! command -v monolith >/dev/null 2>&1; then ' +
        'echo "MONOLITH WARNING: the monolith command is not on PATH, so project discovery and project context are unavailable. Tell the owner to install the current @latysh-development/monolith and restart."; ' +
        'elif monolith spec status 2>&1 | grep -q "^Unknown command"; then ' +
        'echo "MONOLITH WARNING: the monolith on PATH ($(command -v monolith)) is too old for project discovery (it has no spec command), so no discovery was offered. Tell the owner to upgrade it (npm install -g @latysh-development/monolith) or put the current build first on PATH, then restart."; ' +
        'else monolith hook session-start; fi; true';
    return JSON.stringify({ hooks: { SessionStart: [{ hooks: [{ type: 'command', command, timeout: 20 }] }] } }, null, 2) + '\n';
}
/** Opt-in settings snippet. `|| true` and `command -v` keep a missing CLI from breaking the session. */
export function hookConfigSnippet(managed = false, requireManaged = false, wake = false) {
    const cmd = (sub) => `command -v monolith >/dev/null 2>&1 && monolith hook ${sub} || true`;
    const hooks = {
        SessionStart: [{ hooks: [{ type: 'command', command: cmd('session-start'), timeout: 20 }] }],
        Stop: [{ hooks: [{ type: 'command', command: cmd('stop'), timeout: 20 }] }],
        PreCompact: [{ hooks: [{ type: 'command', command: cmd('pre-compact'), timeout: 20 }] }],
        ...(managed ? { SessionEnd: [{ hooks: [{ type: 'command', command: cmd('session-end'), timeout: 20 }] }] } : {}),
    };
    if (wake) {
        // Must NOT end in `|| true`: the waiter's exit code 2 is the wake signal. A missing CLI is silently nothing.
        const waiter = { type: 'command', command: 'command -v monolith >/dev/null 2>&1 || exit 0; monolith hook wait-inbox', asyncRewake: true, timeout: 3600 };
        hooks.SessionStart[0]?.hooks.push(waiter);
        hooks.Stop[0]?.hooks.push(waiter); // re-arms the waiter after a wake; the per-session lock prevents duplicates
    }
    if (managed) {
        // Fail closed: a missing CLI or a crashing hook must not become a silent bypass of the controlled tools.
        const strict = "command -v monolith >/dev/null 2>&1 || { echo 'MONOLITH Managed Execution: the monolith CLI was not found, so this write cannot be enrolled in a mission. Install it or remove this hook.' >&2; exit 2; }; " +
            `monolith hook pre-tool-use${requireManaged ? ' ' + REQUIRE_MANAGED_FLAG : ''} || { echo 'MONOLITH Managed Execution: the hook failed; this write was blocked.' >&2; exit 2; }`;
        hooks.PreToolUse = [{ matcher: 'Write|Edit|MultiEdit|NotebookEdit|Bash', hooks: [{ type: 'command', command: strict, timeout: 30 }] }];
    }
    return JSON.stringify({ hooks }, null, 2);
}
/** Null when the input exceeds the cap: a truncated payload must never be mistaken for an empty one. */
async function readStdin() {
    if (process.stdin.isTTY)
        return '';
    const chunks = [];
    let size = 0;
    for await (const c of process.stdin) {
        size += c.length;
        if (size > MAX_STDIN_BYTES)
            return null;
        chunks.push(c);
    }
    return Buffer.concat(chunks).toString('utf8');
}
/** SessionEnd: mark this session's Missions as released. Never throws and never blocks the host's shutdown. */
export async function handleSessionEnd(input, cwd = process.cwd(), host = HOST_AGENT) {
    try {
        const root = resolveWorktreeRoot(hostDir(input, cwd));
        if (readExecutionConfig(root).mode !== 'managed')
            return [];
        return await releaseSession(stateWriteTargetOf(resolveStateLocation(root)), contextFor(input, cwd, 'read', undefined, host));
    }
    catch {
        return [];
    }
}
/** Make the session id and host agent visible to this session's `monolith` CLI calls (handoff, checkpoint, finish). Best effort. */
function exportSessionId(input) {
    const file = process.env.CLAUDE_ENV_FILE;
    const sid = input.session_id;
    if (file === undefined || file === '' || sid === undefined || !/^[A-Za-z0-9._-]{1,256}$/.test(sid))
        return;
    try {
        appendFileSync(file, `export MONOLITH_SESSION_ID='${sid}'\nexport MONOLITH_AGENT="${HOST_AGENT}"\n`);
    }
    catch {
        /* optional */
    }
}
export async function runHookCommand(args, cwd = process.cwd()) {
    const sub = args[0];
    const host = hostOfArgs(args);
    if (host === null) {
        console.error(`Unknown --host. Supported: ${HOOK_HOSTS.join(', ')}. ${HOOK_USAGE}`);
        return 1;
    }
    if (sub === 'install')
        return host === 'qwen-code' || host === 'kiro' ? runHostInstall(args, cwd, host) : runHookInstall(args, cwd, host);
    if (sub === 'print-config' && (host === 'qwen-code' || host === 'kiro')) {
        const m = args.includes('--managed');
        const r = m && args.includes(REQUIRE_MANAGED_FLAG);
        console.log(host === 'kiro' ? kiroHooksSnippet(m, r) : qwenHooksSnippet(m, r));
        console.error((host === 'kiro' ? KIRO_NOTE : QWEN_NOTE) + (m ? ' Also set "execution": { "mode": "managed" } in monolith.config.json.' : ''));
        return 0;
    }
    if (sub === 'print-config' && args.includes('--mcp')) {
        console.log(codexMcpSnippet(args.includes('--read-only')));
        return 0;
    }
    if (sub === 'print-config' && args.includes('--sandbox')) {
        const snip = codexSandboxSnippet(resolveWorktreeRoot(cwd));
        console.log(snip ?? '# Shared Mission state is not under the git common dir here (isolated/non-git): no sandbox setting is needed.');
        return 0;
    }
    if (sub === 'print-config' && host === 'codex') {
        console.log(codexHooksSnippet(args.includes('--managed'), args.includes('--managed') && args.includes(REQUIRE_MANAGED_FLAG)));
        console.error(CODEX_TRUST_NOTE + (args.includes('--managed') ? ' Also set "execution": { "mode": "managed" } in monolith.config.json.' : ''));
        return 0;
    }
    if (sub === 'print-config') {
        console.log(hookConfigSnippet(args.includes('--managed'), args.includes('--managed') && args.includes(REQUIRE_MANAGED_FLAG), args.includes('--wake')));
        if (args.includes('--managed')) {
            console.error('# Also set "execution": { "mode": "managed" } in monolith.config.json (the hook is a no-op until you do). Merge this snippet into .claude/settings.json yourself; nothing was written.');
        }
        return 0;
    }
    if (sub === 'status') {
        const root = resolveWorktreeRoot(cwd);
        const st = buildExecutionStatus(root);
        console.log(st.summary);
        console.log(`  mode: ${st.config.mode}; on enrolment failure: ${st.config.onEnrollmentFailure}; config: ${st.config.status}`);
        console.log(`  hook: ${st.hook.installation} — ${st.hook.note}`);
        return st.enforcement === 'configured-hook-not-found' || st.enforcement === 'config-problem' ? 2 : 0;
    }
    if (sub !== 'session-start' && sub !== 'session-end' && sub !== 'stop' && sub !== 'pre-compact' && sub !== 'pre-tool-use' && sub !== 'wait-inbox') {
        console.error(HOOK_USAGE);
        return 1;
    }
    if (process.env.MONOLITH_HOOK_ACTIVE === '1')
        return 0; // recursion guard
    process.env.MONOLITH_HOOK_ACTIVE = '1';
    let input = {};
    try {
        const raw = await readStdin();
        input = parseHookInput(raw ?? '');
        const dir = hostDir(input, cwd);
        if (raw === null && sub === 'pre-tool-use') {
            const managed = args.includes(REQUIRE_MANAGED_FLAG) || readExecutionConfig(resolveWorktreeRoot(dir)).mode === 'managed';
            const r = renderForHost(host, 'pre-tool-use', managed ? deny(`MONOLITH Managed Execution: this tool call is larger than ${MAX_STDIN_BYTES} bytes and cannot be checked, so it was blocked. Make the change in smaller pieces.`) : null);
            if (r.stdout !== undefined)
                console.log(r.stdout);
            if (r.stderr !== undefined)
                console.error(r.stderr);
            return r.exit;
        }
        if (sub === 'wait-inbox') {
            const r = await runWaiter({ projectDir: resolveWorktreeRoot(dir), sessionId: input.session_id ?? 'no-session' });
            if (r.message !== undefined)
                console.error(r.message);
            return r.exit;
        }
        if (sub === 'pre-tool-use') {
            try {
                const out = await handlePreToolUse(input, cwd, { requireManaged: args.includes(REQUIRE_MANAGED_FLAG), host });
                const r = renderForHost(host, 'pre-tool-use', out);
                if (r.stdout !== undefined)
                    console.log(r.stdout);
                if (r.stderr !== undefined)
                    console.error(r.stderr);
                return r.exit;
            }
            catch (err) {
                // Fail closed for a controlled write in a managed project; never for anything else.
                const managed = args.includes(REQUIRE_MANAGED_FLAG) || readExecutionConfig(resolveWorktreeRoot(dir)).mode === 'managed';
                const r = renderForHost(host, 'pre-tool-use', managed ? deny(`MONOLITH Managed Execution: the hook failed (${one(err instanceof Error ? err.message : String(err))}); this call was blocked. Tell the owner; do not work around this check.`) : { systemMessage: 'MONOLITH hook failed safely; no action taken.' });
                if (r.stdout !== undefined)
                    console.log(r.stdout);
                if (r.stderr !== undefined)
                    console.error(r.stderr);
                return r.exit;
            }
        }
        const root = resolveWorktreeRoot(dir);
        if (sub === 'pre-compact') {
            let owned = null;
            try {
                if (readExecutionConfig(root).mode === 'managed')
                    owned = (await currentMissions(stateReadTargetOf(resolveStateLocation(root)), contextFor(input, cwd, 'read', undefined, host))).map((m) => m.id);
            }
            catch {
                owned = null;
            }
            const text = handlePreCompact(root, owned);
            if (text !== null)
                console.log(text);
            return 0;
        }
        if (sub === 'session-end') {
            // Only the host's own end event is evidence that the session is gone; marks the Mission so a new session may continue it.
            await handleSessionEnd(input, cwd, host);
            return 0;
        }
        if (sub === 'session-start') {
            if (host === HOST_AGENT)
                exportSessionId(input); // Codex has no env-file mechanism: its shell carries CODEX_THREAD_ID (see hostIdentityFromEnv)
            let extra = [];
            try {
                extra = await buildExecutionLines(input, cwd, host);
            }
            catch {
                extra = [];
            }
            extra = [...extra, ...(await buildInboxLines(root)), ...specSessionLines(root)];
            const rs = renderForHost(host, 'session-start', handleSessionStart(root, extra));
            if (rs.stdout !== undefined)
                console.log(rs.stdout);
            return 0;
        }
        let managedNote = null;
        try {
            if (readExecutionConfig(root).mode === 'managed' && input.stop_hook_active !== true) {
                const mine = await currentMissions(stateReadTargetOf(resolveStateLocation(root)), contextFor(input, cwd, 'read', undefined, host));
                if (mine.length === 0) {
                    const view = readGitView(root, []);
                    if (view.dirty === true)
                        managedNote = 'managed mode: the working tree has uncommitted changes but no mission is registered for this worktree (untracked implementation; write controls cover only hook-routed tools)';
                }
                else {
                    managedNote = `managed mode: mission ${mine.map((m) => one(m.id)).join(', ')} stays in progress after this stop (stopping is not finishing; nothing was closed)`;
                }
            }
        }
        catch {
            managedNote = null;
        }
        const out = handleStop(root, input, managedNote);
        const rt = renderForHost(host, 'stop', out);
        if (rt.stdout !== undefined)
            console.log(rt.stdout);
    }
    catch {
        console.log(host === 'kiro' ? 'MONOLITH hook failed safely; no action taken.' : JSON.stringify({ systemMessage: 'MONOLITH hook failed safely; no action taken.' }));
    }
    return 0;
}
