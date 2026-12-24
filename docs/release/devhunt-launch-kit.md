# MONOLITH — DevHunt Launch Kit (0.2.0)

Draft materials for the owner and the official site. **Nothing here has been published, posted or submitted.**
Claims map to behaviour recorded in the [release notes](./0.2.0.md), with its evidence levels (observed / synthetic / reported / not verified).

## Key messages

**MONOLITH — Autonomous Development Governance Framework.**
**Delegate Execution. Retain Understanding.**

Your AI coding agent can change.
Your conversation can disappear.
Your project knowledge should remain.

## One-line description

Governance for AI-assisted development: missions, checkpoints and evidence kept in your repo, shared by Claude Code and OpenAI Codex.

## Short description (≈ 300 characters)

MONOLITH is an open-source CLI that gives AI coding sessions a memory you can audit: missions, checkpoints, evidence labelled observed or reported, governance checks, owner-approved finalization and a local dashboard. One shared Core for Claude Code and OpenAI Codex, so a project outlives any one agent or chat.

## Long description

AI coding agents can carry out large tasks unattended, and the more they do, the more you need to answer afterwards: what changed,
under which task, which decisions were made, what was left unfinished, and which "tests pass" claims were actually checked. Chat
history is a poor place for that, and it disappears with the session.

MONOLITH keeps the answers in the repository as plain Markdown and JSON. `monolith init` scaffolds project knowledge and agent
instructions; `monolith mission` and `checkpoint` record work and where it stopped; `monolith evidence run` executes a command and
records its exit status as *observed*, while a statement is stored as *reported* and never counts as verification;
`monolith governance check` and `monolith handover check` compare what was claimed with what is recorded. Closing a story is an
explicit, owner-approved step with a plan digest — one story or several in one campaign. A local, read-only dashboard (`monolith ui`)
shows the history.

MONOLITH supports Claude Code and OpenAI Codex through a shared governance framework and persistent project infrastructure: one
Mission store, one evidence store, one project memory. A session hook gives a new session a bounded recovery packet; an opt-in
Managed Execution mode can refuse implementation steps that are not enrolled in a Mission; ownership stops two sessions from silently
taking over the same work, and a Mission can continue from one agent to the other once the first session has ended. The two
integrations are not equivalent (see the matrix). An experimental local MCP server lets a planning assistant read project status,
register TODO proposals and exchange approved tasks; approval always stays with the owner.

## Release highlights (0.2.0)

- OpenAI Codex integration: `monolith hook install --host codex`.
- Cross-agent Mission continuity between Claude Code and Codex; Mission Control shows previous owners.
- Mission Control redesign: galaxy Execution Graph, Handover dashboard, phone layout, three themes.
- Retroactive campaign finalization that keeps the active Story.
- Safer Durable State retention; state lock recovery after a crash or reboot.

## Supported Agents matrix

| Capability | Claude Code | OpenAI Codex |
|---|---|---|
| Project context at session start | Yes (real agent) | Yes; owner must trust the hook; real runs reported, real `codex exec` runs for 0.2.0, trust review bypassed |
| Mission auto-enrolment / Managed Execution deny | Yes, opt-in, hook-routed calls only | Yes, opt-in, hook-routed calls only; enforcement unverifiable by MONOLITH until the owner trusts the hook |
| Cross-agent Mission continuity | Yes | Yes (synthetic for the Claude side) |
| Checkpoints, evidence, finish | Agent protocol (CLI) | Agent protocol (CLI) |
| Wake an idle session | Opt-in notify only | **Not supported** |
| PreCompact context | Opt-in | Not installed |
| MCP (Observer, TODO, Transport) | Yes (experimental) | Yes (experimental, read tools exercised) |
| Platforms | Linux exercised | Linux exercised; Codex Cloud, Windows, macOS **not verified** |
| Other agents | Qwen Code and Kiro CLI: **experimental**, synthetic-payload verification only, no real agent. Everything else: not supported | (same) |

## Install

```bash
npm install -g @latysh-development/monolith
```

## Quick start

```bash
mkdir my-project && cd my-project && git init
monolith init --yes
monolith validate
monolith brief
monolith mission start --title "First task" --system core
monolith evidence run -- npm test
monolith governance check
monolith hook install --host codex --managed   # optional: OpenAI Codex (then trust the hooks in Codex /hooks)
monolith ui          # then open the printed http://127.0.0.1:4173
```

## Known limitations (state them up front)

Stable release of a 0.x line: CLI and formats may still change in a later minor version; experimental parts stay experimental. Claude Code and Codex are **not** functionally equivalent; Codex
hooks need the owner's trust and MONOLITH cannot verify it; there is no automatic wake-up of Codex; Codex Cloud, Windows and macOS
are unverified. Managed Execution is a guard against accidents, not a security boundary. Evidence is not tamper-evident. The dashboard
is read-only, loopback-only, unauthenticated. The MCP server is experimental and local (static bearer token, no OAuth); ChatGPT use
was demonstrated on Latysh Development's own infrastructure and is not a universal supported hosted integration; `serve --read-only`
removes only the TODO tools. MONOLITH does not guarantee that code or agent actions are correct.
Full list: [Known limitations](./0.2.0.md#known-limitations).

## Do not claim

Full functional equivalence of Claude Code and Codex; support for any agent other than Claude Code and Codex (Qwen Code and Kiro CLI are experimental and unverified with real agents); Codex Cloud, Windows or macOS support; guaranteed
enforcement; a universal hosted ChatGPT integration; MONOLITH Enterprise features; a hosted service; tamper-proof audit; stable 1.0.

## Links

- Documentation: https://github.com/Demion-L/the_monolith/tree/main/docs
- GitHub: https://github.com/Demion-L/the_monolith
- npm: https://www.npmjs.com/package/@latysh-development/monolith *(live after publication of 0.2.0)*
- GitHub Release: https://github.com/Demion-L/the_monolith/releases/tag/v0.2.0 *(live after publication)*
