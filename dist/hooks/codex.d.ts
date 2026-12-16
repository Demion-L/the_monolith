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
export declare const CODEX_TRUST_NOTE: string;
/** `.codex/hooks.json` content. Unmanaged: SessionStart, Stop, SessionEnd (context + reminders + release). Managed adds the fail-closed PreToolUse. */
export declare function codexHooksSnippet(managed: boolean, requireManaged: boolean): string;
/**
 * `[mcp_servers.monolith]` block for `.codex/config.toml` (or ~/.codex/config.toml) pointing at the EXISTING
 * `monolith transport serve` endpoint (Streamable HTTP, bearer token). No second server. `readOnly` additionally hides
 * every tool that writes to the durable store or the idea store on the CLIENT side (the server's own `--read-only` only removes the TODO writes).
 */
export declare function codexMcpSnippet(readOnly: boolean, port?: number): string;
/**
 * Codex's `workspace-write` sandbox keeps `.git` read-only (observed: EROFS), and shared Mission state lives in
 * `<git-common-dir>/monolith/`. This is the narrowest fix confirmed on a real Codex run: make ONLY that directory writable
 * (the rest of `.git` stays protected). Null when the state is project-local (already inside the workspace) or unresolvable.
 * The path is machine-specific: this file is not meant to be committed.
 */
export declare function codexSandboxSnippet(root: string): string | null;
/** `monolith hook install --host codex [--managed [--require-managed]]`: create `.codex/hooks.json` when absent; never modify or replace anything. */
export declare function runHookInstall(args: string[], cwd: string, host: string): number;
//# sourceMappingURL=codex.d.ts.map