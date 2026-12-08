# Shared Agent Transport (PoC)

Status: **proof of concept, EXPERIMENTAL.** Belongs entirely to MONOLITH Core. No dependency on MONOLITH Enterprise,
KURAMA or any other project. Live ChatGPT connectivity is **not demonstrated** (see "Live acceptance").

```
ChatGPT --MCP/HTTP--> Core (Durable State) <--CLI-- Claude Code
        publish / get / list / get_report     get / claim / report
```

## What it is, and what it reuses

A transport task is an ordinary **Durable State** task (`src/durable/`, `kind: agent-transport.task`). Nothing new is stored:

| Need | Reused mechanism |
|---|---|
| Stable id, idempotent publish | `createTask` with a deterministic id (`TX-` + hash of `clientRef`, or of the content); same id + other content is refused |
| Durable persistence | `FsEventStore`, hash-chained append-only log, compare-and-set appends |
| Single owner under concurrency | `claim` = lease + fencing epoch; the loser gets `LEASE_HELD` |
| Report bound to the right task and owner | fenced `complete` / `fail`: only the current lease holder can report |
| Owner approval | a `fact.observed` event (`owner.approval`), written only by the local CLI |

New code is `src/transport/` (service, MCP handler, HTTP carrier, CLI). It starts, finishes and enrols **no Mission**
and adds no registry.

## Contract

| Operation | MCP (ChatGPT) | CLI (owner / Claude Code) | Durable primitive |
|---|---|---|---|
| Publish | `publish_task` | `transport publish` | `createTask` |
| Retrieve | `get_task`, `list_tasks` | `transport get`, `list` | `getState`, `listTasks` |
| Intended executor | field `executor` (default `claude-code`) | `--executor` | label + input |
| Approve | — | `transport approve` (owner) | `observe` |
| Claim / acknowledge | — | `transport claim` | `claim` |
| Report | — | `transport report` | `complete` / `fail` |
| Read report / status | `get_report`, `get_task` | `transport get` | `getState` |
| Identify the instance | `instance_info` | `transport info` | — |

Status (derived, never stored): `published` → (owner approves) `approved` → `claimed` → `reported` | `failed`;
`cancelled` from any open state. A lease that expires or is released returns the task to `approved`; the next claim
takes over and fences the previous holder out.

Authorization boundaries:

- **Publishing authorizes nothing.** `claim` is refused (`NOT_APPROVED`) until the owner ran `transport approve`.
  The MCP surface has no approve, claim, report or cancel tool, so a remote caller can propose but not authorize or execute.
- **Claiming does not bypass Mission enrolment.** `claim` records operational state only. Any file write Claude Code then
  makes is enrolled by the Managed Execution hook as usual. The hook treats `transport get|list|publish|claim|heartbeat|report|info`
  as governed (operational state, ownership-checked) and `init|approve|cancel|serve` as ordinary commands.
- **A report is a statement.** It is returned with `evidence: "REPORTED"`. Verification stays `monolith evidence run`.
- **A report closes the transport task only**, never a Mission or Story.

## CLI (Claude Code / owner)

```
monolith transport init                      # once; makes the durable store writable (explicit operator action)
monolith transport info                      # instance id, task count
monolith transport list [--status approved] [--executor claude-code]
monolith transport get <taskId>
monolith transport approve <taskId> [--by NAME]            # OWNER decision
monolith transport claim <taskId> [--owner claude-code-<session>] [--lease-minutes N]
monolith transport heartbeat <taskId> --owner O
monolith transport report <taskId> --owner O --outcome completed|failed --summary S [--details D | --details-stdin]
monolith transport cancel <taskId> --reason R
monolith transport serve [--port 8787] [--allow-host H]    # MCP over HTTP, 127.0.0.1
```

`--project <dir>` selects the MONOLITH project whose store is used (default: cwd). **The server and the executor must use the
same project directory** — that is what "the same Core instance" means. Owner ids use letters, digits, `_`, `-`
and must start with the executor name (`claude-code-…`).

## MCP interface

Streamable-HTTP style, one JSON-RPC request per `POST /mcp`, JSON responses (no SSE, no sessions, no batch).
Methods: `initialize`, `ping`, `tools/list`, `tools/call`. Tools: `publish_task`, `get_task`, `list_tasks`, `get_report`,
`instance_info`. Errors are fixed codes (`TASK_NOT_FOUND`, `INVALID_INPUT`, …); no paths, stack traces or stored content.

## Security boundaries

- Binds **127.0.0.1 only**. Nothing is exposed, tunnelled or deployed by this PoC.
- Bearer token required on every request (`MONOLITH_TRANSPORT_TOKEN`, ≥ 24 chars; if unset, a random one is generated and
  printed once at start). Constant-time comparison. Loopback is not treated as authentication.
- `Host` allowlist (loopback + real port + explicit `--allow-host`), any `Origin` header refused, no CORS, 128 KiB body cap,
  JSON only. Logs hold method, path and status only.
- `publisher: chatgpt` on MCP-published tasks and `--by` on approvals are **labels, not authentication**. Anyone holding the
  token can publish; anyone with local write access to `.monolith/durable/` is outside every guarantee (same-UID adversary,
  ADR-013 TM-C unsupported). Approval is a local-CLI convention: an agent with a shell could run `approve` itself — the
  owner must run it. This is a PoC limit, not a hardened gate.
- Task text is data from a remote party, not an instruction to the executor beyond what the owner approved.
- `.monolith/durable/` is git-ignored (operational data must not be committed).

## Local startup

```
cd <project>                                   # the shared Core project
monolith transport init
MONOLITH_TRANSPORT_TOKEN=$(openssl rand -hex 24) monolith transport serve --port 8787
# Claude Code, any shell:
monolith transport list --project <project> --status approved
```

## Live acceptance (NOT yet performed)

Prerequisites the owner must provide — none were done here:

1. A remote **HTTPS** MCP endpoint reachable by ChatGPT (a tunnel or reverse proxy to `127.0.0.1:<port>`), started with
   `--allow-host <public-hostname>`. Exposing the port is an owner decision.
2. A ChatGPT account/workspace able to add a custom MCP connector (developer mode). **Unverified:** which auth modes the
   connector accepts. This server requires `Authorization: Bearer`; if ChatGPT cannot send a static bearer token, the
   smallest change is an auth adapter (e.g. OAuth or a gateway that injects the header) — not built.
3. Steps: (a) `monolith transport init` and `serve`; (b) in ChatGPT call `instance_info`, compare with
   `monolith transport info` (same `instanceId` = same store); (c) ChatGPT `publish_task`; (d) locally `transport list`
   shows it (no copy/paste); (e) owner `transport approve`; (f) Claude Code `claim` then `report`; (g) ChatGPT `get_report`
   returns the report. Only (g) succeeding from the real ChatGPT counts as live cross-agent acceptance.

## Tests

- Unit: `src/transport/service.test.ts`, `mcp.test.ts` (memory store, fake clock).
- Local integration: `src/transport/integration.test.ts` (real HTTP server + CLI + on-disk store, independent runtimes).
  The "ChatGPT" there is a local HTTP client; this proves the shared state, not live connectivity.
- Manual multi-process demonstration with the built CLI: separate server process, four racing `claim` processes, server restart.
