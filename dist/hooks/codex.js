/* eslint-disable no-console */
/**
 * OpenAI Codex host boundary: the ONLY Codex-specific artefacts MONOLITH ships. Everything else (context, Missions,
 * ownership, evidence, finalization) is host-neutral Core; Codex hooks call the same `monolith hook ...` handlers with
 * `--host codex`.
 *
 * Facts used here were observed on codex-cli 0.167.2 with a real Codex run (see docs/guides/codex.md):
 *   - hook files: `<project>/.codex/hooks.json` (trusted projects only) — same `{hooks:{Event:[{matcher,hooks:[{type,command,timeout}]}]}}` shape;
 *   - a hook runs only after its hash is trusted (`/hooks` review writes `[hooks.state."...:event:g:i"] trusted_hash` into the
 *     user's config.toml). MONOLITH never writes or forges that trust: the owner approves it.
 *   - SessionEnd defaults to a 1 s timeout (max 3 s).
 * Nothing here touches ~/.codex.
 */
import { existsSync, lstatSync, mkdirSync, writeFileSync } from 'fs';
import { join } from 'path';
import { resolveWorktreeRoot } from '../coordinatorium/context.js';
import { resolveStateLocation } from '../coordinatorium/state-location.js';
export const CODEX_TRUST_NOTE = '# Codex runs a project hook only after the owner has reviewed it: start Codex in this project, open `/hooks`, review and trust each MONOLITH hook. ' +
    'The project must also be trusted (trust_level = "trusted" in ~/.codex/config.toml) for .codex/ to load. MONOLITH does not write either approval.';
const cmd = (sub, extra = '') => `command -v monolith >/dev/null 2>&1 && monolith hook ${sub} --host codex${extra} || true`;
/** `.codex/hooks.json` content. Unmanaged: SessionStart, Stop, SessionEnd (context + reminders + release). Managed adds the fail-closed PreToolUse. */
export function codexHooksSnippet(managed, requireManaged) {
    const hooks = {
        SessionStart: [{ hooks: [{ type: 'command', command: cmd('session-start'), timeout: 20, statusMessage: 'MONOLITH project context' }] }],
        Stop: [{ hooks: [{ type: 'command', command: cmd('stop'), timeout: 20 }] }],
        SessionEnd: [{ hooks: [{ type: 'command', command: cmd('session-end'), timeout: 3 }] }],
    };
    if (managed) {
        const strict = "command -v monolith >/dev/null 2>&1 || { echo 'MONOLITH Managed Execution: the monolith CLI was not found, so this write cannot be enrolled in a mission. Install it or remove this hook.' >&2; exit 2; }; " +
            `monolith hook pre-tool-use${requireManaged ? ' --require-managed' : ''} --host codex || { echo 'MONOLITH Managed Execution: the hook failed; this write was blocked.' >&2; exit 2; }`;
        hooks.PreToolUse = [{ matcher: 'Bash|apply_patch|Edit|Write', hooks: [{ type: 'command', command: strict, timeout: 30, statusMessage: 'MONOLITH Managed Execution' }] }];
    }
    return JSON.stringify({ hooks }, null, 2) + '\n';
}
/**
 * `[mcp_servers.monolith]` block for `.codex/config.toml` (or ~/.codex/config.toml) pointing at the EXISTING
 * `monolith transport serve` endpoint (Streamable HTTP, bearer token). No second server. `readOnly` additionally hides
 * every tool that writes to the durable store or the idea store on the CLIENT side (the server's own `--read-only` only removes the TODO writes).
 */
export function codexMcpSnippet(readOnly, port = 8787) {
    const lines = [
        '[mcp_servers.monolith]',
        `url = "http://127.0.0.1:${port}/mcp"`,
        'bearer_token_env_var = "MONOLITH_TRANSPORT_TOKEN"   # export the same token you started `monolith transport serve` with; never put it in this file',
        'startup_timeout_sec = 10',
        'required = false',
    ];
    if (readOnly)
        lines.push('disabled_tools = ["create_todo", "publish_task", "submit_review_feedback", "accept_report"]');
    return lines.join('\n') + '\n';
}
/**
 * Codex's `workspace-write` sandbox keeps `.git` read-only (observed: EROFS), and shared Mission state lives in
 * `<git-common-dir>/monolith/`. This is the narrowest fix confirmed on a real Codex run: make ONLY that directory writable
 * (the rest of `.git` stays protected). Null when the state is project-local (already inside the workspace) or unresolvable.
 * The path is machine-specific: this file is not meant to be committed.
 */
export function codexSandboxSnippet(root) {
    try {
        const loc = resolveStateLocation(root);
        if (loc.kind !== 'git-common-dir')
            return null;
        return [
            '# MONOLITH: machine-specific (absolute path); do not commit. Lets Codex\'s workspace-write sandbox record Mission state',
            '# (checkpoint, finish, handoff). Only this directory is opened; the rest of .git stays read-only.',
            '[sandbox_workspace_write]',
            `writable_roots = [${JSON.stringify(loc.stateDir)}]`,
            '',
        ].join('\n');
    }
    catch {
        return null;
    }
}
/** `monolith hook install --host codex [--managed [--require-managed]]`: create `.codex/hooks.json` when absent; never modify or replace anything. */
export function runHookInstall(args, cwd, host) {
    if (host !== 'codex') {
        console.error('hook install supports --host codex only. Claude Code: use `monolith hook print-config` and merge the snippet into .claude/settings.json yourself.');
        return 1;
    }
    const managed = args.includes('--managed');
    const body = codexHooksSnippet(managed, managed && args.includes('--require-managed'));
    const root = resolveWorktreeRoot(cwd);
    const dir = join(root, '.codex');
    const file = join(dir, 'hooks.json');
    try {
        if (existsSync(dir) && !lstatSync(dir).isDirectory())
            throw new Error('.codex exists and is not a plain directory');
        if (lstatSync(dir, { throwIfNoEntry: false })?.isSymbolicLink())
            throw new Error('.codex is a symlink');
        mkdirSync(dir, { recursive: true });
        if (lstatSync(file, { throwIfNoEntry: false }) !== undefined) {
            console.log(`${file} already exists and was NOT modified. If it lacks the MONOLITH hooks, merge this by hand:\n${body}`);
        }
        else {
            writeFileSync(file, body, { flag: 'wx' });
            console.log(`Created ${file} (${managed ? 'managed: SessionStart, Stop, SessionEnd + PreToolUse' : 'SessionStart, Stop, SessionEnd'}). Remove the file to undo.`);
        }
    }
    catch (err) {
        console.error(`Could not install .codex/hooks.json: ${err instanceof Error ? err.message : String(err)}. Nothing was changed; use \`monolith hook print-config --host codex\`.`);
        return 1;
    }
    if (managed)
        console.log('Managed Execution also needs "execution": { "mode": "managed" } in monolith.config.json.');
    const sandbox = codexSandboxSnippet(root);
    const cfg = join(dir, 'config.toml');
    if (sandbox !== null) {
        try {
            if (lstatSync(cfg, { throwIfNoEntry: false }) === undefined) {
                writeFileSync(cfg, sandbox, { flag: 'wx' });
                console.log(`Created ${cfg} (lets Codex's sandbox write Mission state under the git common dir; machine-specific: keep it out of git).`);
            }
            else {
                console.log(`${cfg} already exists and was NOT modified. For Mission writes inside Codex's sandbox it needs:\n${sandbox}`);
            }
        }
        catch (err) {
            console.error(`Could not create ${cfg}: ${err instanceof Error ? err.message : String(err)}. hooks.json is in place; for Mission writes inside Codex's sandbox add this yourself:\n${sandbox}`);
            return 1;
        }
    }
    console.log(CODEX_TRUST_NOTE);
    return 0;
}
