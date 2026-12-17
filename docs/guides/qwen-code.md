# MONOLITH with Qwen Code (experimental)

> **Status: Experimental / not verified with a real agent.** Qwen Code was not installed in the environment where this was
> built. The hook configuration follows Qwen Code's official hooks documentation and is exercised only with synthetic payloads
> (`src/hooks/hosts.test.ts` and a process-level run of the built CLI). Available **from the repository source**, not from a
> published npm package until the next release (check that `monolith hook` lists `install --host codex|qwen-code|kiro`).

Qwen Code is a Claude-Code-like host: JSON on stdin (`session_id`, `cwd`, `hook_event_name`, `tool_name`, `tool_input`) and the
same `hookSpecificOutput.permissionDecision: "deny"` contract. MONOLITH reuses the same Core (one Mission store, one Evidence
store, one project memory); only the tool-name map and the config writer are Qwen-specific (`src/hooks/hosts.ts`).

## Setup

```bash
cd my-project && git init && monolith init --yes
monolith hook install --host qwen-code --managed     # creates .qwen/settings.json ONLY if absent; never edits an existing one
# Managed Execution also needs  "execution": {"mode": "managed"}  in monolith.config.json
```

If `.qwen/settings.json` already exists, the command changes nothing and prints the `hooks` block to merge by hand
(`monolith hook print-config --host qwen-code --managed` prints it too and writes nothing).

Then, as the owner: start Qwen Code in the project and approve the project hooks (Qwen Code runs project hooks only after
approval/folder trust; MONOLITH does not write that approval). Create a `QWEN.md` that points to `AGENTS.md`
(Qwen Code documents `QWEN.md`; reading `AGENTS.md` natively is not documented).

## What you get

| Capability | Level |
|---|---|
| Project context at session start (recovery packet) | instruction + SessionStart hook (documented: exit-0 stdout / `additionalContext` is added to context) |
| Mission auto-enrolment | PreToolUse hook on `run_shell_command`, `write_file`, `edit`, `replace` (managed mode) |
| Technical deny of uncontrolled writes | only hook-routed calls; deny by JSON; fail-closed wrapper (exit 2) if `monolith` is missing or crashes |
| Release on session end | SessionEnd hook |
| Checkpoints, evidence, handover, handoff | agent protocol through the `monolith` CLI |
| MCP | Qwen Code supports MCP; MONOLITH did not verify its HTTP/bearer config shape. Use the existing `monolith transport serve`; no second server is added |

## Limitations (honest)

* Unverified against a real agent; hook-trust behaviour, SessionEnd timing and the exact id of the edit tool are not confirmed.
  A write tool whose id is not in the map is classified `uncontrolled` and is **not** enrolled.
* Qwen Code's shell does not export `MONOLITH_SESSION_ID`/`MONOLITH_AGENT`, so CLI calls made by the agent are not attributed to
  its session. For `monolith mission handoff` pass `--agent qwen-code --session <id>` explicitly.
* Managed Execution is not a security boundary: it covers only calls the host routes through the hook.
* No PreCompact reminder and no async rewake are installed.

Sources: Qwen Code `docs/users/features/hooks.md` (github.com/QwenLM/qwen-code).
