# MONOLITH — DevHunt Launch Kit

Draft materials for the owner and the official site. Nothing here has been published, posted or submitted.
Every claim maps to behaviour verified on the packaged `@latysh-development/monolith@0.2.0-beta.5` (see
[release notes](./0.2.0-beta.5.md)). Links marked *(after publication)* must be filled in once npm and GitHub Release exist.

## Positioning

MONOLITH is a governance layer that sits next to the AI coding agent you already use. It keeps what the agent did, why, what
is unfinished and what was actually verified in your repository as plain Markdown and JSON. It does not write code and is not an agent.

## One-line description

Keep control of AI-assisted development: missions, checkpoints, evidence and handover, stored in your repo.

## Short description (≈ 280 characters)

MONOLITH is an open-source CLI that gives AI coding sessions a memory you can audit: missions and checkpoints, evidence labelled as observed or merely reported, governance checks, owner-approved story finalization and a local read-only dashboard. Today it integrates with Claude Code.

## Long description

AI coding agents can now carry out large tasks unattended, and the more they do, the more you need to answer afterwards: what
changed, under which task, which decisions were made, what was left unfinished, and which "tests pass" claims were checked.
Chat history is a poor place for that.

MONOLITH keeps the answers in the repository. `monolith init` scaffolds project knowledge and agent instructions;
`monolith mission` and `checkpoint` record work and where it stopped; `monolith evidence run` executes a command and records its
exit status as *observed*, while a statement is stored as *reported* and never counted as verification; `monolith governance check`
and `monolith handover check` compare what was claimed with what is recorded. Closing a story is an explicit, owner-approved step
with a plan digest — one story, or several in one campaign. A local, read-only web dashboard (`monolith ui`) shows the history.

For Claude Code, a SessionStart hook gives each new session a bounded project context. An opt-in Managed Execution mode can refuse
implementation steps that are not enrolled in a Mission, and Mission ownership prevents two sessions from silently taking over the same work.
An experimental local MCP server lets a planning assistant read project status and exchange approved tasks with Claude Code;
approval always stays with the owner.

## Verified benefits

- Install from npm, no build from source: `npm install -g @latysh-development/monolith@beta`.
- Plain Markdown/JSON in your repo — inspectable, diffable, committable.
- Evidence has provenance: OBSERVED (MONOLITH ran it) vs REPORTED (someone said it).
- Safe upgrades: `monolith update` preview/apply keeps your files (verified Beta 4 → Beta 5).
- Opt-in enforcement that can be switched off (`execution.mode: off`).
- Local-only: dashboard and MCP bind to 127.0.0.1; MCP requires a bearer token.

## Install

```bash
npm install -g @latysh-development/monolith@beta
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
monolith ui          # then open the printed http://127.0.0.1:4173
```

## Supported agents

Claude Code only. The core is host-agnostic, but there is no adapter for Codex or any other agent, and none is claimed.

## Known limitations (state them up front)

Pre-release (beta), not production-stable; CLI and formats may change. Managed Execution is opt-in and covers only tool calls routed
through the host hook — a guard against accidents, not a security boundary. Evidence is not tamper-evident. The dashboard is read-only,
loopback-only, unauthenticated. The MCP server is experimental and local (static bearer token, no OAuth); live ChatGPT use is not demonstrated.
MONOLITH does not guarantee that code or agent actions are correct. Full list: [Known limitations](./0.2.0-beta.5.md#known-limitations).

## Do not claim

Codex or multi-agent support; MONOLITH Enterprise features; a hosted service; tamper-proof audit; ChatGPT integration as working; stable 1.0.

## Links

- Documentation: https://github.com/Demion-L/the_monolith/tree/main/docs
- GitHub: https://github.com/Demion-L/the_monolith
- npm: https://www.npmjs.com/package/@latysh-development/monolith *(live after publication of 0.2.0-beta.5)*
- GitHub Release: *(after publication)*
