# MCP Setup Guide (Agent Transport, Project Observer, TODO)

`monolith transport serve` starts one MCP server (JSON-RPC over HTTP, `POST /mcp`) on **127.0.0.1 only**. It is
**experimental**. Latysh Development's internal infrastructure has used it from ChatGPT (project-state reads, Agent Transport,
review feedback, registering engineering TODOs). That is a demonstration, **not** a universal, officially supported hosted-assistant
integration: there is no OAuth and exposing the loopback port over HTTPS is your own decision. The verified path in this guide is a local client.

## Start

```bash
monolith transport init                                    # once per project: creates the durable store
export MONOLITH_TRANSPORT_TOKEN="$(openssl rand -hex 24)"  # >= 24 characters; if unset a random token is printed once
monolith transport serve --port 8787                       # --read-only removes the TODO tools only (see below)
```

Authentication: a static bearer token on **every** request (`Authorization: Bearer <token>`); a request without it gets
HTTP 401. There is no OAuth. The `Host` allowlist is loopback plus the bound port; use `--allow-host` only when you put your own
HTTPS proxy in front (exposing the port is your decision and is not done by MONOLITH).

## Protocol (verified against the installed package)

The server is stateless (no sessions, no SSE). Send one JSON-RPC request per `POST /mcp` with
`Content-Type: application/json` and the bearer token:

1. `initialize` (optional for a plain client) → the response names the protocol version and server.
2. `tools/list` → 24 tools by default; 21 with `--read-only`.
3. `tools/call` with `{ "name": ..., "arguments": {...} }`.

```bash
curl -s -X POST http://127.0.0.1:8787/mcp -H "content-type: application/json" \
  -H "authorization: Bearer $MONOLITH_TRANSPORT_TOKEN" -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'
```

A missing or wrong token returns HTTP 401. `--read-only` removes the three TODO tools (`create_todo`, `get_todo`,
`list_todos`) from `tools/list`.

## Tools

| Group | Tools | Writes? |
|---|---|---|
| Project Observer / Self-Inspection | `get_project_status`, `get_recent_activity`, `get_blockers`, `get_git_state`, `list_missions`, `get_mission`, `list_stories`, `get_story`, `list_adrs`, `get_adr`, `list_evidence`, `get_evidence`, `instance_info` | read-only |
| TODO management | `create_todo`, `get_todo`, `list_todos` | `create_todo` writes a proposal record to the idea store; disabled by `--read-only` |
| Agent Transport | `publish_task`, `get_task`, `list_tasks`, `get_report`, `get_report_history`, `get_review_state`, `submit_review_feedback`, `accept_report` | write to the durable store; approval/claim/report stay on the local CLI |

**`--read-only` does not make the server read-only.** `publish_task`, `submit_review_feedback` and `accept_report` remain available and
still write to the durable store; only the TODO tools are removed. Run without exposing the token if you need no writes at all.

`create_todo` requires `title`, `description`, `operationId` (idempotency key), a `priority` of
`critical | high | medium | low | deferred` and a `todoType` of
`bug | feature | tech-debt | docs | test | security | chore`. A TODO is a **proposal**, never an instruction or an owner decision.

## Safe agent communication (Claude Code side)

Direction hosted assistant → Claude Code is pull-based and read-only; nothing is ever typed into a terminal.
`monolith transport inbox` and `monolith transport watch` (run under Claude Code's Monitor tool) list approved tasks and review
feedback; the optional `asyncRewake` waiter (`monolith hook print-config --wake`) only **notifies** an idle session.
Delivery is not authorization: approval stays the owner's local `monolith transport approve`. Details:
[Shared Agent Transport](../reference/shared-agent-transport.md).

## Limits

Task text comes from a remote party and is data. `publisher` labels are not authentication. Anyone holding the token can publish.
No SSE, no JSON-RPC batch, no resources/prompts. See [Security & Limitations](../reference/security-and-limitations.md).
