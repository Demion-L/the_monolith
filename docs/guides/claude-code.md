# Claude Code Integration Guide

Claude Code is the most mature host integration. Since `0.2.0-beta.7` OpenAI Codex is also supported through the same Core
([Codex guide](./codex.md)); the two are not functionally equivalent ([Supported Agents](../reference/supported-agents.md)). No other agent is supported.

## What `monolith init` installs

- `CLAUDE.md` / `AGENTS.md` with the project's instructions and skill triggers.
- `.claude/settings.json` with a single **SessionStart** hook. It runs `monolith hook session-start`, which gives a new
  session a bounded, read-only project context (active Missions, last Checkpoint, evidence counts, governance result)
  and offers project discovery (`monolith spec`). If `monolith` is missing from `PATH` or too old, the hook prints a
  warning instead of failing. The hook grants no write privilege and does not enable Managed Execution.

## Optional hooks (opt-in; MONOLITH never edits your settings)

```bash
monolith hook print-config             # SessionStart + Stop + PreCompact (context recovery)
monolith hook print-config --managed   # adds the PreToolUse enrolment hook and a SessionEnd hook (releases Mission ownership)
monolith hook print-config --managed --require-managed   # fail-closed variant: a broken config denies controlled writes
monolith hook print-config --wake      # adds the asyncRewake inbox waiter (Agent Transport)
```

Each command only prints a settings snippet. Merge it into `.claude/settings.json` yourself.

## Managed Execution (opt-in)

1. Merge the `--managed` snippet into `.claude/settings.json`.
2. Set `"execution": { "mode": "managed", "onEnrollmentFailure": "deny" }` in `monolith.config.json`.
3. `monolith hook status` must report the hook as found. Without the hook it says
   `ENFORCEMENT IS NOT CONFIRMED` — it never pretends.
4. Let Claude Code implement something; `monolith mission current` shows the Mission it was enrolled in.

Verified on the packaged build: with managed mode on and the hook installed, a write is enrolled into a new Mission owned by the
worktree; a second worktree or session cannot silently take it over (`mission handoff` is the only way across).

**Disable safely:** set `"execution": { "mode": "off" }` (or delete the key) and/or remove the PreToolUse entry. The hook then becomes a no-op;
existing Missions are kept. `monolith hook status` reports `mode: off`.

Limits: it only covers tool calls the host routes through its hook (`Write|Edit|MultiEdit|NotebookEdit|Bash`); it is a guard
against accidents, not a security boundary, and ownership is coordination, not authentication. Full contract:
[Managed Execution](../reference/managed-execution.md).

## Mission continuity

A restarted session in the same worktree resumes its Mission; a crash never closes anything. A different live session cannot
displace the owner; handoff is explicit and recorded: `monolith mission handoff <id> --reason "..."`.
