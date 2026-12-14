/**
 * `monolith transport ...` — the local interface of the Shared Agent Transport (executor and owner side).
 *
 *   monolith transport init                                   make the durable store writable (owner, once)
 *   monolith transport info                                   instance id + store state
 *   monolith transport publish --title T (--instructions X | --instructions-stdin) [--client-ref R] [--executor E] [--publisher P]
 *   monolith transport get <taskId>
 *   monolith transport list [--status S] [--executor E]
 *   monolith transport approve <taskId> [--by NAME]           OWNER decision: allows the task to be claimed
 *   monolith transport claim <taskId> [--executor E] [--owner O] [--lease-minutes N]
 *   monolith transport heartbeat <taskId> --owner O [--lease-minutes N]
 *   monolith transport report <taskId> --owner O --outcome completed|failed --summary S [--details D | --details-stdin] [--git-rev SHA ...] [--evidence EVD-NNNN ...]
 *                                                             publishes the next immutable report revision (after requested changes: a new claim first)
 *   monolith transport reports <taskId> [--revision N]        report history (or one revision) with feedback and review state
 *   monolith transport review <taskId>                        review state + feedback (what the executor reads before correcting)
 *   monolith transport feedback <taskId> --revision N --comments C [--by NAME]   request changes (reviewer/owner)
 *   monolith transport accept <taskId> --revision N [--comments C] [--by NAME]   accept the latest revision: closes the task
 *   monolith transport cancel <taskId> --reason R [--by NAME]
 *   monolith transport inbox [--executor E]                  read-only: approved tasks and review feedback waiting for the executor
 *   monolith transport watch [--executor E] [--interval-seconds N] [--max-minutes N] [--once]
 *                                                             read-only stream for Claude Code's Monitor tool: one line per NEW inbox item
 *   monolith transport serve [--port N] [--allow-host H ...] [--read-only]  MCP over HTTP on 127.0.0.1 (token: MONOLITH_TRANSPORT_TOKEN)
 *     --read-only hides and disables the TODO tools (create_todo, list_todos, get_todo); the Agent Transport tools are unchanged.
 *
 * Every command accepts `--project <dir>` (default: the current directory). The executor and the MCP server must
 * point at the same project to share state. Output is JSON; errors are `CODE: message` on stderr, exit 1.
 * Nothing here starts, finishes or enrols a Mission, and `report` records a statement, not verification.
 */
export interface TransportIo {
    cwd: string;
    out: (s: string) => void;
    err: (s: string) => void;
    readStdin?: () => string;
    env?: NodeJS.ProcessEnv;
    /** Test seam: called with the running server instead of blocking until a signal. */
    /** Test seam for `watch`: resolves after `ms`. Default: a real timer. */
    sleep?: (ms: number) => Promise<void>;
    /** Test seam for `watch`: the clock. Default: Date.now. */
    nowMs?: () => number;
    onServing?: (info: {
        port: number;
        token: string;
        close: () => Promise<void>;
    }) => Promise<void> | void;
}
export declare function runTransport(args: string[], io: TransportIo): Promise<number>;
export declare function runTransportCommand(args: string[]): Promise<void>;
//# sourceMappingURL=cli.d.ts.map