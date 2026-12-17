# Supported AI Coding Agents

MONOLITH Core is host-agnostic; a *host integration* is a thin boundary that feeds a host's events into the same Core
(`monolith hook … --host <name>`). Status vocabulary: **Supported** (implemented and verified with the real agent), **Partial**,
**Experimental**, **Synthetic only** (verified with generated payloads, not a real agent), **Unverified**, **Unsupported**.

| Agent | Status | Verified with | Guide |
|---|---|---|---|
| Claude Code | **Supported** | real agent (since 0.2.0-beta) | [claude-code.md](../guides/claude-code.md) |
| OpenAI Codex (CLI) | **Supported since `0.2.0-beta.6`** (newer and less mature than Claude Code; hooks need the owner's trust) | real `codex-cli 0.167.2` through `codex exec` in the previous campaign (REPORTED, not re-run for beta.6); beta.6 packaged adapter checked with synthetic Codex payloads | [codex.md](../guides/codex.md) |
| Everything below | **Unsupported** (research only) | official documentation, **not run** | – |

## What each host gets

| | Claude Code | Codex |
|---|---|---|
| Project context at session start | automatic (SessionStart hook) | automatic (SessionStart hook, after `/hooks` trust) |
| Mission enrolment | automatic (PreToolUse, opt-in managed mode) | automatic (PreToolUse on `Bash`/`apply_patch`, opt-in managed mode, after `/hooks` trust) |
| Technical deny of uncontrolled writes | yes, hook-routed calls only | yes, hook-routed calls only; hook must be trusted by the owner (unverifiable by MONOLITH) |
| Session identity | `session_id` + env file (`MONOLITH_SESSION_ID`) | `session_id` + `CODEX_THREAD_ID` in the shell (undocumented by Codex, observed) |
| Release on session end | SessionEnd | SessionEnd (1–3 s budget) |
| PreCompact reminder | yes (opt-in) | not installed (unverified) |
| Stop reminder | opt-in | installed |
| Async rewake of an idle session | opt-in (`--wake`) | **unsupported** |
| MCP | via the Transport server | via the same server (`[mcp_servers.monolith]`) |
| Checkpoints, evidence, finish, handoff | agent protocol (CLI) | agent protocol (CLI) |

## Capability matrix: other agents (research, 2026-12-16)

Compiled from official vendor documentation; **none of these agents was run**, so every cell is documentation-level.
`U` = unverified from the sources read. "Claude/Codex contract" = JSON on stdin with `hook_event_name`, `session_id`, `cwd`,
`tool_name`, `tool_input` and a JSON deny on stdout (`hookSpecificOutput.permissionDecision`).

| Agent | Instructions | AGENTS.md | Skills | MCP | SessionStart / End | Pre-tool hook can deny | Session id for hooks | Non-interactive | Resume | Hook contract vs Claude/Codex | Complexity |
|---|---|---|---|---|---|---|---|---|---|---|---|
| Qwen Code | `QWEN.md` | Partial (config) | yes | yes | yes / yes | yes (`hookSpecificOutput.permissionDecision`, exit 2; fail-open on other codes) | payload `session_id` | `-p` | `--continue` | **same shape**; different tool names/config file | low |
| GitHub Copilot CLI | `.github/copilot-instructions.md` | yes | yes | yes | yes / yes | yes (flat `permissionDecision`; command hooks fail-closed on crash) | payload `session_id` | `-p` | `--resume` | **similar** (flat output) | low–medium |
| Kiro | `.kiro/steering/` | yes | yes | yes | yes / CLI v3 | yes (exit 2 or `hookSpecificOutput`, CLI ≥ 3.4.0; other codes fail-open) | payload `session_id`; PreToolUse payload U | `--no-interactive` | `--resume` | **similar**, own hook-file schema and tool ids | low–medium |
| Devin CLI | `AGENTS.md`/rules | yes | yes | yes | yes / yes | yes (`decision: block`, exit 2) | payload `session_id`; cwd U | `-p` | `-c`/`-r` | **similar**; reads `.claude/` hooks | low–medium (maybe none) |
| Gemini CLI | `GEMINI.md` | Partial (config) | yes | yes | yes / yes | yes (`BeforeTool`, `decision: deny`) | payload + `GEMINI_SESSION_ID` | `-p` | `--resume` | **different** event names, top-level deny | medium |
| Cursor / Grok Build¹ | `AGENTS.md`, `CLAUDE.md` | yes | yes | yes | yes / yes | yes (`permission: deny`; fail-open unless `failClosed`) | `conversation_id` (Agents Window), `GROK_SESSION_ID` (TUI) | `grok -p` (`cursor-agent` U) | `-r`/`-c` | **different**, two surfaces | medium |
| OpenCode | `AGENTS.md` | yes | yes | yes | U / U | Partial (JS plugin permission hook) | event object only | `opencode run` | U | **no command hooks**: a JS plugin is needed | high |

¹ `cursor.com/docs` redirected to Grok Build documentation at the time of research; whether `cursor-agent` is the same product is unverified.

**Recommended next agents** (value ÷ cost; none implemented): 1. **Qwen Code** (contract nearly identical to Claude Code's: tool-name map and a config writer);
2. **GitHub Copilot CLI** (large user base; command hooks fail closed, which suits write denial; needs a flat-output variant);
3. **Kiro** (similar contract, own hook-file schema; verify the PreToolUse payload on a live run first);
4. Gemini CLI, 5. Devin CLI (may already work through its `.claude/` hook loading; test before relying on it), then Cursor/Grok Build and OpenCode.
None was added in this campaign: each needs at least a tool-name map and a config writer, and none could be verified against the real agent
here, so they would not meet the "reproducible checks" bar.

### Sources (official documentation read for this matrix)

Kiro: kiro.dev/docs/steering, /skills, /mcp/configuration, /cli/headless, /cli/chat/session-management, /hooks/types, /hooks/actions ·
Cursor / Grok Build: docs.grok.com/build/features/{project-rules,skills-plugins-marketplaces,mcp-servers,hooks}, /build/cli/headless-scripting, /build/agents-window/hooks ·
Gemini CLI: `docs/cli/{gemini-md,skills,headless,session-management}.md`, `docs/hooks/{index,reference}.md`, `docs/tools/mcp-server.md` in github.com/google-gemini/gemini-cli ·
OpenCode: opencode.ai/docs/{instructions,skills,mcp-servers,cli,permissions}, /docs/build/plugins/server ·
GitHub Copilot CLI: docs.github.com/en/copilot (custom instructions; hooks-configuration; CLI command reference) ·
Qwen Code: `users/features/{skills,mcp,headless,hooks}.md`, `users/configuration/settings.md` in github.com/QwenLM/qwen-code ·
Devin CLI: docs.devin.ai/cli/{extensibility/rules,extensibility/hooks/overview,extensibility/hooks/lifecycle-hooks,reference/commands} ·
Codex (documentation read; behaviour observed live in the previous campaign): learn.chatgpt.com/docs (hooks, agents-md, mcp, build-skills, non-interactive-mode, sandboxing, config-reference) plus the observations recorded in [codex.md](../guides/codex.md).
