/**
 * Qwen Code and Kiro CLI host boundaries (EXPERIMENTAL: built from the vendors' documentation, never run against the real
 * agent in this repository's environment — Qwen Code is not installed, kiro-cli 1.22.0 is installed but not logged in).
 * Everything else (context, Missions, ownership, evidence) is host-neutral Core reached through `monolith hook ... --host <name>`.
 *
 * Documented facts relied on (sources in docs/reference/supported-agents.md); each is UNVERIFIED against a live run:
 *   Qwen Code  - `.qwen/settings.json` `hooks.<Event>[{matcher,hooks:[{type:"command",command,timeout(s)}]}]`; payload has
 *                session_id, cwd, hook_event_name, tool_name, tool_input; deny = exit 2 (stderr to the model) or
 *                `{hookSpecificOutput:{hookEventName,permissionDecision:"deny",permissionDecisionReason}}`; project hooks need approval.
 *   Kiro CLI   - `.kiro/hooks/<id>.json` `{version:"v1",hooks:[{name,trigger,matcher,action:{type:"command",command},timeout(s)}]}`;
 *                stdin carries hook_event_name, cwd, session_id (+ tool_name, tool_input for tool events); exit 0 stdout is added to the
 *                agent context as PLAIN TEXT; any other exit code on PreToolUse blocks (stderr goes to the agent); SessionEnd is CLI V3 only.
 * The hook files below are written only when absent; MONOLITH never edits a user's existing settings.
 */
export type NonClaudeHost = 'qwen-code' | 'kiro';
/** Rewrites a host tool call into the shape `classifyToolUse` expects (name + `file_path`/`command`). Never invents a path. */
export declare function normalizeToolCall(host: string, name: string | undefined, input: unknown): {
    name: string | undefined;
    input: unknown;
};
/** How a handler result is delivered to the host. JSON for Claude/Codex/Qwen; plain text + exit codes for Kiro. */
export interface Rendered {
    stdout?: string;
    stderr?: string;
    exit: number;
}
export declare function renderForHost(host: string, event: 'session-start' | 'pre-tool-use' | 'stop', out: object | null): Rendered;
/** `.qwen/settings.json` content (hooks only). Qwen runs project hooks only after approval / folder trust: not written by MONOLITH. */
export declare function qwenHooksSnippet(managed: boolean, requireManaged: boolean): string;
/** `.kiro/hooks/monolith.json` content (standalone hook file, CLI V3 / IDE format). */
export declare const KIRO_PRETOOL_MATCHER = "^(execute_bash|execute_pwsh|shell|execute_cmd|fs_write|fs_append|str_replace|delete_file)$";
export declare function kiroHooksSnippet(managed: boolean, requireManaged: boolean): string;
export declare const QWEN_NOTE: string;
export declare const KIRO_NOTE: string;
/** `monolith hook install --host qwen-code|kiro [--managed [--require-managed]]`: creates the file only when absent, never edits an existing one. */
export declare function runHostInstall(args: string[], cwd: string, host: NonClaudeHost): number;
//# sourceMappingURL=hosts.d.ts.map