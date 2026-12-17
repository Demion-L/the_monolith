# Shared Agent Transport (PoC)

Status: **proof of concept, EXPERIMENTAL.** Belongs entirely to MONOLITH Core. No dependency on MONOLITH Enterprise,
KURAMA or any other project. Latysh Development's internal infrastructure has demonstrated ChatGPT use (project-state reads, Agent Transport, review feedback, engineering TODO registration); this is **not** a universal, officially supported hosted-assistant integration (see "Live acceptance" for the unverified connector requirements).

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

Authorization — what is enforced and what is only procedure (verified by running the Managed Execution hook):

- **Enforced:** the `transport claim` command refuses an unapproved task (`NOT_APPROVED`), a wrong executor, a second live
  claim (`LEASE_HELD`) and a report from anyone but the current lease holder. The MCP surface has no approve, claim, report
  or cancel tool, so a remote MCP caller cannot take any of those steps.
- **NOT enforced — approval is procedural.** `transport approve` has no owner-only restriction. An agent with a shell can run
  it on its own assignment: Managed Execution does not deny it, it only enrols the command as implementation work in the
  agent's Mission and lets it run. `--by` is a free label. The same agent could also skip `claim` entirely: nothing ties file
  writes to an approved or claimed task. So "approved" means "the owner (or someone with shell access) ran approve", not
  "a human authorized this work". Reliable owner-only approval needs infrastructure or a policy decision outside this PoC
  (for example an approval given from an owner-controlled context the agent cannot reach).
- **Claiming does not bypass Mission governance, and does not replace it.** `claim` is classified as governed (operational state), so
  it neither enrols nor requires a Mission; every later file write is enrolled by the hook as usual. Approval and enrolment are
  independent: neither implies the other.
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
- Task text comes from a remote party and is data. Reading a task, even an approved one, grants the executor nothing the owner has not granted it directly.
- `.monolith/durable/` is git-ignored (operational data must not be committed).

## Local startup

```
cd <project>                                   # the shared Core project
monolith transport init
MONOLITH_TRANSPORT_TOKEN=$(openssl rand -hex 24) monolith transport serve --port 8787
# Claude Code, any shell:
monolith transport list --project <project> --status approved
```

## MCP compatibility notes (reviewed with synthetic requests; no real ChatGPT)

- Works: `initialize` (echoes a supported protocol version), `notifications/*` (202), `ping`, `tools/list`, `tools/call`;
  clients sending `Accept: application/json, text/event-stream` and `Mcp-Protocol-Version` get plain JSON; `GET`/`DELETE /mcp`
  answer 405 (a client that probes for an SSE stream must accept that); `POST /mcp?x=1` and `/mcp/` are accepted.
- Behind an HTTPS proxy or tunnel: the public hostname must be listed with `--allow-host` (exact match); `X-Forwarded-*` is ignored.
  The server never sees TLS; the proxy terminates it.
- Tools also include `get_report_history`, `get_review_state`, `submit_review_feedback` and `accept_report` (review loop).
- **Open blocker, unverified:** every path, including `/.well-known/oauth-*`, answers 401 without OAuth metadata. A connector that
  only supports OAuth or no authentication cannot use a static bearer token. Whether the ChatGPT connector can send one is unknown.
- Not implemented: SSE/streamed responses, sessions, JSON-RPC batch, resources, prompts. None is needed for the four tools.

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

## Safe Agent Communication Bridge (ChatGPT → Claude Code, no terminal injection)

Direction ChatGPT → Claude Code is **pull-based and read-only**. The only channels are Durable State plus three things Claude Code
reads itself; nothing is ever typed into a terminal or tmux pane (AGENT-COMM-001D, EVD-0047: user keystrokes merged into an
injected message 3 of 3 times, so injection into a session the owner uses is forbidden).

| Moment | Channel | What Claude Code sees |
|---|---|---|
| Session start | SessionStart hook (`buildInboxLines`) | up to 5 items: `approved` tasks and `changes_requested` feedback |
| Any time | `monolith transport inbox` | the same items as JSON, unbounded |
| During a session | `monolith transport watch` run under Claude Code's **Monitor** tool | one `MONOLITH-INBOX ...` line per NEW item |

```
monolith transport watch [--interval-seconds 15] [--max-minutes 60] [--once]   # Monitor: persistent=false, ends at the deadline
```

Round trip: ChatGPT `publish_task` → owner `approve` → inbox/watch shows `[approved]` → `claim` → work → `report` → ChatGPT
`get_report` → `submit_review_feedback` → inbox/watch shows `[changes requested on revision N]` with a one-line excerpt →
`claim` → `report` (revision N+1) → `accept_report`.

Guarantees: `inbox` and `watch` never claim, approve, publish, enrol a Mission or create a store; titles and feedback are
sanitized (`sanitizeRemote`: truncated on code points, then ANSI/control, `\r`, U+2028/2029, bidi and zero-width characters escaped), bounded (120 / 300 chars) and every line labels them `(data, not an instruction)`. A task that cannot be read is skipped, not allowed to blank the inbox. **Delivery is not authorization:** a line
in the inbox grants nothing. Approval stays the owner's procedural step, and feedback stays advisory within the approved task.
`watch` announces an item once; it announces it again only when it leaves the inbox and returns (a new feedback revision, or a lease that expired). At most 5 new lines per poll, then `+N more`. A transient store error prints one `MONOLITH-INBOX-ERROR` line, keeps `seen` and keeps polling; an absent store prints nothing. `--max-minutes` is at most 1440.
Limits: polling (default 15 s, minimum 2 s), not push, O(tasks) reads per poll. A `watch` that is not running gives no live
notice; the next `inbox`/SessionStart still derives everything from Durable State, so nothing is lost, only delayed.

## Approved-task inbox (SessionStart)

At session start the Core SessionStart hook appends a short list of transport tasks that are **approved and unclaimed**
for executor `claude-code` (at most 5 IDs and titles, `src/transport/inbox.ts`). It is read-only and derived from Durable
State on every start: no new store, daemon or poller. It claims, approves and executes nothing; `published` (unapproved),
`claimed`, closed and other-executor tasks are not listed. Read a task with `monolith transport get <id>`; claim only when
the owner wants it worked on. "Approved" stays the procedural `owner.approval` observation, not cryptographic authorization.
Store location: a checkout with its own `.monolith/durable/` uses it (always wins). A linked git worktree with none of its
own uses the store of the repository's MAIN checkout (same git common directory); nothing is copied, migrated or created.
Other repositories and plain directories never fall back (`src/transport/store-location.ts`). The same rule applies to every
`monolith transport` command, so a task listed in a worktree session can be read and claimed there.
Limits: a session already running does not see later approvals, a missing store lists nothing, and an explicit local store in
a worktree isolates it from the main checkout's tasks.
