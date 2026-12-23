# MONOLITH with OpenAI Codex

> **Availability.** Included in `@latysh-development/monolith@0.2.0-beta.7` and later (`monolith hook install --host codex`).
> Exercised against **codex-cli 0.167.2** only. Not equivalent to the Claude Code integration: see "What is and is not guaranteed" below.
> Evidence levels: real-Codex runs from the Multi-Agent campaign are *reported*; for beta.7 the packaged adapter was checked with real `codex exec` 0.167.2 sessions, with the hook trust review bypassed.

MONOLITH is host-agnostic Core (Missions, Checkpoints, Evidence, ADR, Handover, project memory). Claude Code and Codex are two
hosts that call the **same** Core. Nothing is duplicated for Codex: one Mission store, one Evidence store, one project memory
(`.monolith/`), one MCP server.

## Quick start (5 minutes)

```bash
npm install -g @latysh-development/monolith@beta     # a version that includes `hook install --host codex`
cd my-project && git init                             # MONOLITH state lives in the git common dir
monolith init --yes
monolith hook install --host codex --managed          # writes .codex/hooks.json and .codex/config.toml (only if absent)
# Managed Execution also needs  "execution": {"mode": "managed"}  in monolith.config.json
```

Then, **once**, as the owner:

1. Trust the project in `~/.codex/config.toml` (Codex asks on first start, or add `[projects."/abs/path"] trust_level = "trusted"`).
2. Start `codex` in the project, open `/hooks` and **review and trust each MONOLITH hook**. Codex runs a project hook only after
   this review (a hash of the hook is stored in your user config). MONOLITH never writes this approval for you.
3. Start working. At session start Codex receives the recovery packet (active Story, Missions, last checkpoint, blockers,
   governance findings, ADRs awaiting a decision). `AGENTS.md` (read natively by Codex) carries the MONOLITH boot protocol.

`monolith hook install --host codex` never modifies an existing file; it prints what to merge. Undo: delete `.codex/hooks.json`
and `.codex/config.toml`. Nothing under `~/.codex` is touched.

### Git worktrees

`.codex/hooks.json` is meant to be committed. `.codex/config.toml` contains an absolute path (see "Sandbox") and is
machine-specific: **do not commit it**; run `monolith hook install --host codex` once in every clone/worktree you use with Codex.

## What is automatic, what is a protocol, what is not available

| Capability | Status | How |
|---|---|---|
| Project context at session start | **Automatic (reported: real Codex, previous campaign)** | `SessionStart` hook → `monolith hook session-start --host codex` injects the same recovery packet as for Claude Code |
| Mission enrolment on the first implementation action | **Automatic when the hook is trusted (real `codex exec`: observed for beta.7, trust review bypassed)** | `PreToolUse` on `Bash`, `apply_patch` (`Edit`/`Write`) → Core `enrollMission`; agent name `codex`, session = Codex thread id |
| Deny of a controlled write without a Mission / with a foreign live owner | **Technically enforced for hook-routed calls (reported: real Codex, previous campaign)** | the hook returns `permissionDecision: "deny"`; `apply_patch` and shell redirections were blocked and no file was created |
| Mission release when the session ends | **Automatic (reported: real Codex, previous campaign)** | `SessionEnd` hook (Codex allows it 1 s by default, max 3 s; the installed hook asks for 3) |
| Checkpoints, evidence, finish, handoff | **Agent protocol** (CLI) | the agent runs `monolith mission checkpoint`, `monolith evidence run -- <cmd>`, `monolith mission finish`; nothing calls them for the agent. `AGENTS.md` documents the commands and the session context reminds it; in our runs the agent did so when the task asked for it |
| Context before compaction (`PreCompact`) | **Not installed** | Codex has the event, but the effect of plain stdout there is unverified |
| Finalization, ADR acceptance, owner approval | **Owner only** | unchanged: `monolith finalize`, approvals stay with the owner |
| Automatic wake-up of an idle Codex session | **Unsupported** | no safe, documented mechanism (see "Agent communication") |

Do not read "Automatic" as "guaranteed": see **Managed Execution limits**.

## Session identity

Codex sets `CODEX_THREAD_ID` in the environment of every shell command (observed on 0.167.2; **not in Codex's public
documentation**). It equals the `session_id` its hooks receive, so the agent's `monolith mission …` calls and the hooks agree
without any env-file mechanism. MONOLITH then uses `agent = codex`. Explicit `MONOLITH_AGENT` / `MONOLITH_SESSION_ID` always win.

> **Do not start Codex from inside a Claude Code shell without clearing those variables**:
> `env -u MONOLITH_AGENT -u MONOLITH_SESSION_ID codex`. Claude Code's hook exports them into its own shell; Codex would inherit them
> and act as Claude Code's session. (Seen in testing: MONOLITH answered `CONFLICT` and nothing was displaced.)

## Sandbox (`workspace-write`)

Codex's sandbox keeps `.git` read-only, and shared Mission state lives in `<git-common-dir>/monolith/`. Without a setting, the agent's
`monolith mission checkpoint` fails with `EROFS` (reproduced). The installer writes the narrowest fix that was confirmed on a real
run, a project-level `.codex/config.toml`:

```toml
[sandbox_workspace_write]
writable_roots = ["/abs/path/to/repo/.git/monolith"]   # only this directory; the rest of .git stays read-only
```

**This grant is shared state for every worktree of the repository**: a Codex session can therefore also rewrite the Mission records of other worktrees
(ownership is coordination, not authentication; the hook does not stop a shell command that edits that directory from inside the sandbox).
Do not use it for a repository whose other worktrees you do not want Codex to be able to reach. `monolith hook print-config --host codex --sandbox` prints it. In `danger-full-access` mode no setting is needed. The hooks run
outside the sandbox, so enrolment works either way.

## MCP (existing server, no new one)

Codex connects to the existing `monolith transport serve` endpoint (Streamable HTTP, loopback, bearer token):

```bash
monolith transport init
export MONOLITH_TRANSPORT_TOKEN="$(openssl rand -hex 24)"
monolith transport serve --port 8787 --read-only        # --read-only removes ONLY the three TODO tools server-side
monolith hook print-config --host codex --mcp --read-only >> .codex/config.toml   # or ~/.codex/config.toml
```

```toml
[mcp_servers.monolith]
url = "http://127.0.0.1:8787/mcp"
bearer_token_env_var = "MONOLITH_TRANSPORT_TOKEN"     # the token itself is never written to a file
startup_timeout_sec = 10
required = false
disabled_tools = ["create_todo", "publish_task", "submit_review_feedback", "accept_report"]   # with --read-only
```

**`serve --read-only` is not a read-only server.** It removes `create_todo`, `get_todo` and `list_todos` (24 → 21 tools). `publish_task`,
`submit_review_feedback` and `accept_report` stay callable and write to the durable store (checked on beta.6). The
`disabled_tools` line above hides them from Codex only (client-side); it is not server enforcement. Anyone holding the token can still call them.

Reported from a real Codex run (previous campaign): the Project Observer tool `get_project_status` returned the active Mission; the hidden tools were
not callable. Start `codex` from a shell where `MONOLITH_TRANSPORT_TOKEN` is exported. A missing or wrong token is HTTP 401.

## Cross-agent continuity

Missions belong to a **worktree**; the agent that drives them can change when the previous session has ended.

| Situation | Result |
|---|---|
| Claude Code ended (SessionEnd), Codex starts in the same worktree | Codex **continues the same Mission** (no duplicate); the earlier owner is recorded in `owner.previous` and shown by Mission Control |
| Codex ended, Claude Code starts | the same, in the other direction |
| The other agent's session has **not** been reported ended (still running, or crashed, killed, or SessionEnd timed out) | `CONFLICT` with the exact `monolith mission handoff …` command; nothing is displaced, no second Mission is created |
| Different worktrees (one agent each) | independent Missions; neither can touch the other's (`ownership is coordination, not authentication`) |

A Mission created without a session (plain `monolith mission enroll` in a terminal) never blocks a host; the host gets its own Mission. After a crash the owner continues with the printed `monolith mission handoff` (the same rule as for a crashed Claude Code session).

Assigning worktrees to agents is the operator's job. Two agents driving one worktree at the same time is not supported.

## Managed Execution: what is and is not guaranteed

* **Technically enforced (reported from real Codex runs, previous campaign):** with a trusted `PreToolUse` hook, `apply_patch` and `Bash` calls are checked; a
  controlled write is denied when it cannot be enrolled or the Mission is owned by another live session. The hook fails closed
  (missing CLI, crash → exit 2).
* **Instruction-based only:** everything the agent should do by itself (checkpoint, evidence, finishing, not touching other
  Missions). `AGENTS.md` and the session context describe them; no mechanism makes the agent comply.
* **Not enforced / unsupported:** Codex's own docs call tool hooks "a useful guardrail, not a complete enforcement boundary". Calls the
  host does not route through the hook are not covered (hosted tools such as web search, MCP tools, writes made by programs a command
  starts, a user in a terminal). **The hook only runs after the owner trusted it in `/hooks`; MONOLITH cannot verify that approval**,
  so `monolith hook status` reports "hook file found", not "enforced". `--dangerously-bypass-hook-trust` and a Codex without the
  `hooks` feature skip the hook entirely. Hooks do not run for sessions started in an untrusted project.

Claude Code's Managed Execution is unchanged.

## Agent communication (Agent Transport, Inbox, Watch, Rewake)

* `monolith transport inbox` and `monolith transport watch` are plain CLI commands: Codex can run them (pull, read-only). Delivery is never authorization.
* **No automatic wake-up of Codex.** The async-rewake waiter relies on a Claude Code hook option; Codex documents no equivalent, so it is not offered. MONOLITH never types into a terminal.
* Codex has `codex queue` / `codex exec resume` for sending a message to a session; MONOLITH does not use them (not documented in the public docs, and injecting text into a running session is unsafe).

## Troubleshooting

| Symptom | Cause / fix |
|---|---|
| No MONOLITH context at session start | hook not trusted: `/hooks`; project not trusted; `features.hooks` disabled; `monolith` not on the `PATH` seen by Codex (`zsh -lc 'command -v monolith'`) |
| `Failed to create lock … EROFS` on `mission checkpoint` | missing `.codex/config.toml` sandbox setting: `monolith hook install --host codex` (per clone/worktree) |
| `CONFLICT … has not been reported as ended` | another live session owns the Mission; continue there, or the owner runs the printed `monolith mission handoff …` |
| Codex acts as `claude-code` | inherited `MONOLITH_AGENT` / `MONOLITH_SESSION_ID`; unset them (see Session identity) |
| `hook status` says "not verified" | expected: MONOLITH cannot read Codex's trust state |
| MCP 401 | `MONOLITH_TRANSPORT_TOKEN` not exported in the shell that starts Codex, or differs from the server's |

## Evidence level of this page

* **Reported from real Codex 0.167.2 runs (previous campaign, not re-run for beta.6)** (isolated `CODEX_HOME`, `codex exec`): hooks fire with the Claude-compatible payload; context injection; enrolment as `codex`; deny of `apply_patch` and shell writes; session release on SessionEnd; Mission continuation Claude-payload → Codex and Codex → Claude-payload; independent worktrees; cold start in a new session; sandbox failure and its fix; MCP read tools with bearer env var.
* **Verified only with synthetic Claude Code payloads** (no real Claude Code session was driven for these): the Claude side of both continuity directions.
* **Not verified:** interactive TUI flows (`/hooks` review itself), Windows/macOS, `PreCompact`, Codex Cloud, a hook installed in `~/.codex`.
