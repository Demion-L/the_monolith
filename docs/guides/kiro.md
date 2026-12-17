# MONOLITH with Kiro CLI (experimental)

> **Status: Experimental / not verified with a real agent.** `kiro-cli 1.22.0` was installed but not logged in (it refuses even
> `agent validate`), and no credentials were requested or paid calls made. The hook file follows Kiro's official hooks
> documentation and is exercised only with synthetic payloads. Available **from the repository source**, not from a published
> npm package until the next release.

Kiro differs from Claude/Codex in its contract, so MONOLITH adapts the **output**: Kiro adds exit-0 stdout to the agent's context
as plain text, and blocks a tool call on a non-zero exit code. `--host kiro` therefore prints plain text instead of JSON and
denies with exit code 2 plus the reason on stderr. The Core (Missions, Evidence, memory) is the same.

## Setup

```bash
cd my-project && git init && monolith init --yes
monolith hook install --host kiro --managed          # creates .kiro/hooks/monolith.json ONLY if absent
# Managed Execution also needs  "execution": {"mode": "managed"}  in monolith.config.json
```

An existing file is never modified; `monolith hook print-config --host kiro --managed` prints the snippet and writes nothing.
The file is the standalone hook format (`{"version":"v1","hooks":[{"name","trigger","matcher","action","timeout"}]}`) with
PascalCase triggers: SessionStart, Stop, SessionEnd and (managed) PreToolUse on `execute_bash|execute_pwsh|shell|execute_cmd|fs_write|fs_append|str_replace|delete_file`.

Requirements to confirm yourself: Kiro CLI V3 (SessionEnd and headless hooks need V3; use `--v3` for `--no-interactive`), and a
trusted workspace. Kiro auto-loads `AGENTS.md`, which carries the MONOLITH boot protocol.

## What you get / do not get

* Expected (unverified): context at start (SessionStart stdout), enrolment and write deny (PreToolUse) in managed mode, release at SessionEnd.
* Checkpoints, evidence, handover and handoff through the `monolith` CLI (agent protocol).
* **Not verified:** whether a project `.kiro/hooks/*.json` is applied by the CLI chat for a given agent, the PreToolUse stdin
  payload on non-MCP tools (documented only for MCP tools), SessionEnd payload and timing.
* Kiro's shell exports no `MONOLITH_SESSION_ID`; pass `--agent kiro --session <id>` to `monolith mission handoff` explicitly.
* MCP: Kiro reads `.kiro/settings/mcp.json`; the `headers` shape for a bearer token was not found in the documentation read.
  No second MCP server is added.
* Managed Execution is not a security boundary (hook-routed calls only). Hook output over 3,000 characters is saved to a file by Kiro.

Sources: kiro.dev/docs/{hooks,hooks/types,hooks/actions,custom-agents/configuration-reference,cli/headless,steering,tools}.
