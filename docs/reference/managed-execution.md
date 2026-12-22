---
type: reference
id: managed-execution
title: Managed Execution, Mission Enrollment and Ownership
authority: authoritative
---

# Managed Execution, Mission Enrollment and Ownership

**No autonomous implementation without a traceable Mission.** MONOLITH can now make that technically checkable for the
tools a host routes through a hook. This page states what is guaranteed and what is not.

Reading, discussion and exploration never create a Mission. Manual `mission start | checkpoint | finish` keeps working
unchanged, and a project that does nothing keeps behaving exactly as before: Managed Execution is **explicit opt-in**.

## Who defines what

| Layer | Responsibility |
|---|---|
| **Core** (`src/coordinatorium`) | enrollment semantics, Mission identity, idempotency, ownership, lifecycle, conflicts |
| **Host adapter** (Claude Code hooks, `src/hooks`) | detect that implementation began, build an `ExecutionContext`, call Core, translate the result into the host's allow/deny protocol |

The adapter holds no business logic. There is no second Mission registry: the existing Durable State (`state.json`, shared
across linked worktrees in the git common directory) stays the one authority. Operational state is not evidence that code
changed; use Git and `monolith evidence` for that.

## What is enforced, and where

**Mission Auto-Enrollment** (Core: `enrollMission`, `monolith mission enroll`) and **Managed Execution** (the project mode plus
the host hook) are separate. Enrollment is always available and is idempotent, but nothing calls it unless an
agent or a host does. Enforcement exists only where a host routes an action through a hook that calls it.

| Situation | Registration is | Mechanism |
|---|---|---|
| `execution.mode: "managed"` **and** the PreToolUse hook installed in the host (Claude Code) | **enforced** for hook-routed file tools and Bash: no controlled write proceeds without a Mission, a failed enrolment is denied (exit 2 / `deny`), a missing CLI or a crashing hook fails closed | Core + hook |
| `managed`, hook **not** installed (or only in user-level settings, which are not inspected) | **not enforced**; `monolith hook status` exits 2 and `handover check` reports `EXECUTION_ENFORCEMENT_UNCONFIRMED` | none |
| `onEnrollmentFailure: "allow"` | **not enforced**: the write proceeds with a visible "NOT tracked" warning | warning only |
| `monolith.config.json` unreadable or `execution` invalid | **not enforced**: mode is unknowable; the hook warns and lets the write through | warning only |
| mode `off`, or no `execution` key (**the default**) | **not enforced**: nothing enrols; `handover check` does not evaluate untracked implementation (`untrackedImplementation: null`) | agent instructions only (`AGENTS.md`, `CLAUDE.md`) |
| `managed` and the PreToolUse hook in **Codex** (`.codex/hooks.json`, `monolith hook install --host codex --managed`) **and trusted by the owner in `/hooks`** | **enforced** for `Bash` and `apply_patch` the host routes through the hook (verified on a real Codex); MONOLITH cannot verify the owner's trust, so `hook status` says "found", never "enforced" | Core + hook |
| `managed` and the PreToolUse hook in **Qwen Code** (`.qwen/settings.json`) or **Kiro CLI** (`.kiro/hooks/monolith.json`), `monolith hook install --host qwen-code\|kiro --managed` | **configured, UNVERIFIED**: built from vendor documentation and synthetic payloads only; never run against the real agent (experimental, source-only). `hook status` reports the file as found, not as working | none until verified |
| host without a MONOLITH adapter (anything but Claude Code, Codex and the two experimental hosts above), MCP tools, programs an agent starts, a user in a terminal | **not enforced** | none |

Reading, discussion and exploration create no Mission in any row. These rows are pinned by `src/hooks/enforcement-boundary.test.ts`,
which runs the exact command `monolith hook print-config --managed` generates, in a real shell.

Enrollment is opt-in by contract: installing MONOLITH enables nothing, and MONOLITH never edits Claude Code settings. A project
that wants "no implementation without a Mission" therefore needs both parts, set by its owner: `"execution": {"mode": "managed"}`
in `monolith.config.json` and the hook from `monolith hook print-config --managed` in `.claude/settings.json`.

## Mission enrollment (Core)

`enrollMission(target, context)` returns one of:

| Status | Meaning |
|---|---|
| `CREATED` | the first implementation action of this execution context registered a new Mission |
| `REUSED` | the context's active Mission is used; no new Mission is recorded (a new session id resuming it updates `owner.sessionId` and records the displaced one in `owner.priorSessions`) |
| `SKIPPED` | the observed action is not implementation (`intent: "read"`); state untouched |
| `CONFLICT` | ownership is ambiguous (several candidates, a different Story was requested, or a session that was already superseded is active again); an explicit choice is required |
| `UNAVAILABLE` | enrollment could not be performed (state unreadable, lock, write failure); nothing is assumed |

- **Execution context** = `{ agent, worktree (real path), sessionId?, branch?, storyId?, source }`. The worktree is the
  identity; a branch is informational (several agents may share one). A Story is linked only when it is known unambiguously: given explicitly (`--story`), or — for the Claude Code hook — named by the single `**Story:** <id>` line of `## Current Story` in `active.md` (the same line Finalize uses; if it is absent, ambiguous or malformed the hook passes no Story and nothing is guessed).
- **Idempotency.** Lookup and creation happen inside one `mutateState` critical section (the existing cross-process lock):
  N concurrent callers with the same identity produce exactly one Mission; different contexts never collide on an ID.
- **Story switch in one worktree.** When a Story is known and this context's active Mission is linked to a different Story (or to none), enrollment returns `CONFLICT` and the managed write is denied: work for Story B is never silently attributed to Story A's Mission. Nothing is finished, re-linked or handed off automatically; resolve it with `monolith mission finish` (then the next write starts a new Mission) or `monolith mission handoff`. A Mission is reused only when its Story matches, or when no Story is known at all.
- **Agent is part of the identity.** The identity is `(agent, worktree)`. The hook uses agent `claude-code`; `monolith mission enroll` defaults to `cli`, so a manual `enroll` without `--agent claude-code` registers a separate Mission for the same worktree instead of joining the hook's.
- **No captured Missions.** Only a Mission owned by the same `(agent, worktree)` is reused. A manual Mission, or one owned by
  another worktree, is never joined — even when active on the same branch.
- **No invented history.** The auto-created Mission has a factual title (`Managed implementation (claude-code, worktree X,
  branch Y)`), no summary and no checkpoint.

CLI for any host: `monolith mission enroll [--agent <name>] [--session <id>] [--story <ID>] [--json]` (exit 0 created/reused,
3 conflict, 4 unavailable) and `monolith mission current`.

## Ownership

`Mission.owner` (optional, so Durable State stays schema v3 and old files remain valid and are never re-interpreted):
`agent`, `worktree`, `sessionId`, `branch`, `source`, `enrolledAt`, `previous[]` (explicit handoffs), `priorSessions[]` (sessions superseded by a resume, newest last, at most 20; older entries are dropped).

- An **owned** Mission can be checkpointed or finished only from its owner's worktree; from another worktree the CLI refuses
  and changes nothing (`MissionOwnershipError`). A Mission without an owner (every manual/legacy Mission) is unrestricted.
- **Handoff** is the only way across: `monolith mission handoff <id> --reason "..."` (reason required; the previous owner
  is recorded; nothing else is written — no checkpoint, no summary).
- Ownership is **coordination, not authentication.** A session id or path proves nothing about who is calling; it prevents
  accidents between cooperating agents. It is not a security boundary.
- An older MONOLITH binary that rewrites `state.json` drops `owner`; it cannot corrupt the file.

### Session recovery vs concurrent sessions

The owner is the context `(agent, worktree)`; `sessionId` records which session is currently driving the Mission. MONOLITH
has no heartbeat and does not guess whether a session is alive, so the policy rests on one observable fact:

| Caller's session id | Result |
|---|---|
| the recorded one, or none supplied | `REUSED`, nothing written (idempotent) |
| none recorded yet on the Mission | `REUSED`; the id is adopted, no displacement is recorded |
| unseen | `REUSED` **recovery**: `owner.sessionId` becomes the caller, the displaced id is appended to `owner.priorSessions`, the caller is told (`resumedFromSession`) |
| one already superseded (in `priorSessions`) or released by a handoff (`previous[]`) | `CONFLICT`: evidence that two sessions of this worktree are active at once (or that a displaced session was resumed after its replacement ended; see the limits). Nothing is written, ownership is not flipped back, the managed write is denied with the remedy |

Resolve a conflict explicitly: continue in the current session, or run `monolith mission handoff <id> --agent <agent>
--session <id> --reason "..."` from the session that should own the Mission. The handoff records the previous owner
session and keeps the other session excluded, so the conflict moves instead of disappearing.

Known limits:
- A new session id arises from a fresh start, `/clear` or `--fork-session`; a plain `--resume`/`--continue` keeps the id
  (verified from `claude --help`, not from MONOLITH). Recovery by a plain resume is therefore the owner session itself and is
  idempotent.
- The first takeover by a new session id is indistinguishable from recovery and is allowed. It is detected only when the
  original session acts again, and that session is then the one refused.
- A displaced session resumed *after* its replacement has ended looks the same as concurrency and is refused until an
  explicit `handoff`. This is a deliberate false positive: MONOLITH has no evidence that the other session ended.
- `priorSessions` keeps the last 20 displacements; older ones are dropped without a marker, so a session displaced more
  than 20 times ago is treated as unseen. The list is a detection aid, not a complete ownership history.
- Two sessions that never act again after being displaced leave only the `priorSessions` trace. This is coordination, not
  authentication.

### Crash recovery and liveness

A crash never closes anything and there is no age/timeout rule. The Mission stays `in_progress`; the next session in the same
worktree reuses it (`REUSED`, with a note naming the previous session) and the SessionStart packet lists it. Whether another
context's owner is still working is **UNKNOWN** — absence of activity proves nothing. The single conclusive fact is
`confirmed-orphaned`: the owner's worktree no longer exists. Either way, continuing another context's Mission requires an
explicit `mission handoff`.

## Managed Execution mode (Claude Code adapter)

Enable per project, in `monolith.config.json`:

```json
{ "execution": { "mode": "managed", "onEnrollmentFailure": "deny" } }
```

and install the hooks yourself (MONOLITH never edits Claude Code settings, project or global):

```bash
monolith hook print-config --managed   # merge into .claude/settings.json yourself
monolith hook status                   # honest status: mode + whether the project's settings contain the hook
```

`PreToolUse` (matcher `Write|Edit|MultiEdit|NotebookEdit|Bash`) behaves as follows in a managed project:

| Observed call | Result |
|---|---|
| `Read`, `Grep`, `Glob`, web tools, planning/agent tools | nothing; never a Mission |
| `Write`/`Edit`/`MultiEdit`/`NotebookEdit` **outside** the worktree | nothing (not a project modification) |
| `Bash` that is a single allowlisted read-only command or a plain `\|` pipeline of them (`git status`, `ls`, `grep …`) | nothing |
| `monolith …` (single command) | nothing (governed by its own contracts: evidence, finalize approvals). Arguments may be quoted with literal text: single quotes, or double quotes without `$`, backtick, `\` or `!`. `node <path to the hook's own dist/cli/index.js> …` counts as `monolith …`; a script of that name elsewhere does not |
| `cd <dir>` as an element of such a chain, `<dir>` absolute or `./`, `../`, and inside the worktree | nothing |
| `monolith state lock recover` | **denied** even with a Mission: it is the owner's command (a guard for the recognised shapes, not a boundary; a quoted text or heredoc line that puts it where a command could start, e.g. after `;` or `(`, is refused too — write that file with the editor tool) |
| `Bash` chain (`;`, `&&`) or pipeline whose every element is, on its own, allowlisted read-only or governed (`monolith mission current 2>&1 | head`, `git worktree list`, `monolith transport --help`) | nothing |
| `monolith worktree add <name> [--base <ref>]` (exact shape only) | nothing (see *Occupied worktree*) |
| file write inside the worktree, or any other `Bash` | **Core enrollment**; the agent is told the Mission ID on `CREATED` |
| tools the layer does not understand (e.g. MCP tools) | nothing — *not controlled*, not claimed to be covered |

Size limits: a Bash command over 64 KiB, a path over 4096 characters or 64 levels, or a patch naming over 1000 files is
not analysed and counts as implementation. A tool call over 16 MiB cannot be read at all: a managed project denies it.

`CONFLICT` or `UNAVAILABLE` → the call is **denied** (`permissionDecision: "deny"`, verified against Claude Code 2.1.330)
unless `onEnrollmentFailure` is `"allow"` (then it proceeds with a visible "NOT tracked" warning — not enforcement). The
hook never answers `allow`, so it cannot override the user's own permission rules. There is no regex shell parser: a command
that is not a recognisable simple read-only command is conservatively treated as implementation.

`--managed` snippet fails closed: if the `monolith` CLI is missing or the hook crashes, the command exits 2 and the call is
blocked, instead of silently passing.

Other hooks in a managed project: `SessionStart` reports the mode, your Mission, and other contexts' active Missions (and
creates nothing); `PreCompact` lists the Missions owned by this worktree and reminds the agent to checkpoint real facts;
`Stop` stays non-blocking — stopping is not finishing, nothing is closed — and notes "untracked implementation" when the
tree is dirty with no owned Mission.

### Occupied worktree: diagnostics and your own worktree

A session that starts in a worktree whose Mission belongs to another live session is refused every write (`CONFLICT`), but it is
not blind: read-only diagnostics pass, alone, in a `|` pipeline, or in a `;` / `&&` chain **only if every element passes on
its own**:

- `git status`, `git log`, `git worktree list [--porcelain]`, `monolith mission current`, `monolith <command> --help`, `type`;
- process checks: `ps` (any flags, `-o pid=,cmd=` included) and `pgrep`;
- listing forms of Git: `git branch [-a|-r|-v|-vv|--show-current]`, `git remote [-v]`, `git stash list`;
- `git ls-remote [--heads|--tags|--refs] [origin|upstream]` — how to look at a remote without moving a ref;
- a bare `2>&1`, `2>/dev/null` or `>/dev/null`.

`git fetch` is **not** read-only and still needs a Mission: it moves refs, runs hooks and uses the configured transport.
Any other redirection, substitution, `||`, background `&` or unknown program in the chain makes the whole call an
implementation action again; a `monolith` command may only start a pipeline, never be fed by one. Quoting is analysed only
in the arguments of `monolith` (not `worktree add`) and of `grep`, `head`, `tail`, `wc`, `cat`, `ps` and `pgrep`.

### A context that owns two missions

A handoff into a worktree that already has its own Mission leaves two, and enrolment will not choose: every further write
is refused. `mission handoff` warns when it creates this state. `monolith mission current`, `mission finish` (with a quoted
`--summary`), `mission checkpoint` and `transport report` stay available, so finish the Mission that should not continue
(`cancelled` for one that holds no work) until one is left. Nothing is finished or transferred automatically.

### Previewing Mission Control

`monolith ui [--port N]` is read-only and enrols nothing. To keep it running, use the host's own background option (Claude
Code: `run_in_background`) and stop it with the host's task control (`TaskStop`). Detaching it yourself (`nohup`, `&`,
subshells, redirections, `pkill`) is arbitrary shell and is enrolled like any other. `monolith ui dev` needs a source
checkout and starts Vite.

## When the State Keeper cannot lock the state

`monolith state lock` (read-only, takes no lock, allowed through the hook) shows the lock and the recovery mutex, the
verdict on each holder, and leftovers of interrupted writes.

| Situation | What happens |
|---|---|
| holder alive | writers wait up to 5 s; it is never removed |
| holder provably dead: same boot and PID namespace and the process is gone or its pid reused | recovered automatically by the next writer |
| lock from before a reboot, **same machine** (hash of `/etc/machine-id`) on a **local filesystem** (ext2/3/4, xfs, btrfs, f2fs, zfs, bcachefs, tmpfs) | recovered automatically |
| writer killed between publishing the lock and removing its staging name | the same rules; the staging name is removed with the lock |
| recovery mutex left by a provably dead process | reclaimed under an exclusive claim, then recovery proceeds |
| anything else: other machine or unknown, shared/network/overlay filesystem, other PID namespace, macOS/Windows, a lock written by a build before this one and left over a reboot, unrecognised content, a claim left by a second crash | never removed automatically. The owner checks that no MONOLITH command is running and, **in their own terminal**, runs `monolith state lock recover --confirm <token>` |

`recover` takes the token of the lock (of the recovery mutex when there is no lock), removes it together with a leftover
mutex that is not alive, refuses a live holder, and
never touches `state.json`. `state.json.tmp.*` and `*.lock.creating.*` leftovers are reported, never read as state and
never deleted. Limits: a virtual machine cloned with the same machine id that shares a local directory *back to the host*
is not distinguishable from a reboot, nor is such a clone writing over a network share onto this machine's disk.

### Upgrading from a build that writes `v:2` locks

`state.json` does not change: no migration, and an older build still reads it. Only the lock record does. A build with this
recovery writes `v:3` (with the machine hash) where `/etc/machine-id` is readable, `v:2` otherwise, and reads both.

| Lock found | Older build (`v:2` only) | Current build |
|---|---|---|
| `v:2` or `v:3`, holder alive | waits | waits |
| `v:2`, holder dead, same boot | recovers | recovers |
| `v:3`, holder dead, same boot | **waits and fails**, never removes it | recovers |
| `v:2`, left over a reboot | fails | refuses automatically; owner runs `state lock recover` |

So a mix is safe for the data but not for availability: one crashed current writer blocks every older one until a current
command recovers the lock (any State Keeper write, e.g. `monolith mission checkpoint`, run from a current build). An older
build has no `monolith state lock`.

Update every place that runs MONOLITH against the repository, then check each:

| Consumer | Runs | How to update | Check |
|---|---|---|---|
| Hooks and agent commands of a project that uses its tracked build (MONOLITH Core) | that worktree's `dist/` | merge or rebase the branch onto current `main`; `pnpm build` if `dist/` is not tracked there. **Each worktree separately** | `node dist/cli/index.js state lock` answers |
| Hooks installed from the generic snippet, and your terminal | `monolith` on `PATH` | install a current build globally. A published package carries this only from the release that includes it | `monolith state lock` answers |
| `monolith transport serve` (MCP) and `monolith ui` | the code loaded when the process started | restart after updating. They only read `state.json` and take no lock, so an old one cannot block or be blocked; it just runs old code | the process start time is after the update |

A new agent session picks up the `SessionStart` shell function; a running one keeps calling the same `dist/` path, which
now holds the new code. The behaviour above is exercised with real processes by
`docs/release/acceptance/managed-execution/lock-compat.sh`.

To work in parallel without touching the existing Mission, the session creates its own worktree:

```bash
monolith worktree add <name> [--base <ref>]   # -> <repo-parent>/worktrees/<name>, new branch worktree/<name>
```

then starts its session with that directory as working directory. That session is its own execution context and enrols its
own Mission at its first controlled write. The command runs `git worktree add -b` through an argv array (no shell), validates
the name (one plain path segment) and base (plain ref, no revision operators), refuses an existing path or branch and a
symlinked `worktrees/` directory, never forces, and never hands off, finishes or enrols any Mission. `git worktree
add/remove/move/prune/lock` typed directly stay implementation actions: only the exact `monolith worktree add` shape passes,
and removing a worktree is not offered (Git's own list is the only record; MONOLITH keeps no registry). Git's own repository
hooks (`post-checkout`) run as for any `git worktree add`.

### What it guarantees

- A write made through a hook-routed file tool, or a Bash call the hook cannot show to be read-only, is not allowed to
  proceed in a managed project unless the work is enrolled in a Mission of that worktree (or the operator chose `allow`).
- Repeated calls, restarted sessions and eight concurrent callers produce one Mission per execution context.
- A managed Mission is not finished or checkpointed by another worktree without an explicit handoff.

### What it does not guarantee

- It is not a filesystem protection. A process the agent starts (a build, a test run, an editor, a script) can write files
  without passing through a hook; so can any tool the host does not route through `PreToolUse`, a user in a terminal, or an
  agent whose hook is not installed. `Bash` calls that run such programs are only *enrolled*, not contained.
- It does not verify that a Mission describes the work, that a checkpoint is true, or that tests passed — use
  `monolith evidence run` and `monolith handover check`.
- A completed Mission is not a finalized Story; Finalize and its approval digest are unchanged.
- User-level (global) Claude Code settings are not inspected by `hook status`; a missing project hook is reported as
  "not found in project settings", and an agent (or user) with write access can edit the config or the settings. Since a
  managed project's own config can be edited by an enrolled agent, it is a coordination guard against accidents.
- If `monolith.config.json` cannot be read (unreadable, invalid JSON) or `execution.mode` is not `off`/`managed`, the mode is unknowable: the hook warns loudly and does **not** govern the write. This is deliberate: the configuration is the only declaration of intent, and failing closed on an unreadable file would block every user who merely has a broken config. A declared `"mode": "managed"` is the exception: an invalid `onEnrollmentFailure` keeps it managed with the strict default `deny` (the problem is reported with each enrolled write and by `monolith hook status`, exit 2). `monolith hook status` and `monolith handover check` report an unknowable mode as a configuration problem. To make a project fail closed on a corrupt config, its owner can add the explicit marker described next.

### Disabling safely

Set `"execution": { "mode": "off" }` (or remove the key) — the hook becomes a silent no-op — and/or remove the PreToolUse
entry from your Claude Code settings. Nothing in the Mission record needs cleaning up; existing Missions remain.

## The `--require-managed` marker (explicit, project-scoped)

`monolith hook print-config --managed --require-managed` generates the PreToolUse command with `--require-managed`:
`monolith hook pre-tool-use --require-managed`. It is an **argument of the hook command in the project's own Claude Code
settings**: the owner's declaration that this project must be managed. It is read from the command line only, never from the
hook's stdin, a transcript, a tool call or the environment, so nothing the agent says or runs can set it. Without it nothing
changes anywhere.

| Marker | `monolith.config.json` | Controlled implementation |
|---|---|---|
| absent | missing / `off` | allowed, ungoverned (existing behaviour) |
| absent | `managed` | enrolled / denied on conflict (existing behaviour) |
| absent | invalid JSON, unreadable, unknown mode | allowed with a loud "NOT governed" warning (existing behaviour) |
| present | `managed` (even with an invalid `onEnrollmentFailure`, which falls back to `deny`) | enrolled / denied on conflict |
| present | invalid JSON, unreadable, unknown mode, `off`, missing | **denied** |

A denial names the category of the problem only (never configuration content) and the recovery: the owner fixes
`monolith.config.json` in a terminal so it contains `{"execution": {"mode": "managed"}}` (check with `monolith hook status`,
which exits 2 and says "REQUIRED"), or removes the marker to accept advisory mode. Reads, writes outside the worktree and
`monolith …` diagnostics are not denied. If the hook crashes while the marker is present, the call is denied.

This guards against **accidental** configuration failures in a cooperative setup. It does not resist removing the marker or
the hook, editing the settings, or any execution path that does not pass through the hook.

## Repository-scoped hook: which `monolith` runs

The generic snippet runs the `monolith` found on `PATH`, which can be an older install than the code a repository develops. A
project that needs its own logic can run its tracked build instead, without a machine-specific path or a rebuild per call.
MONOLITH Core does this in its `.claude/settings.json`: each command sets `M="${CLAUDE_PROJECT_DIR:-}/dist/cli/index.js"`, defines a shell function
`monolith() { node "$M" "$@"; }` (so the text `monolith hook pre-tool-use` that `hook status` looks for stays intact), and
fails closed (exit 2, with the remedy) when `$M` is missing or the build crashes. Session hooks (`SessionStart`, `Stop`,
`PreCompact`) stay soft. Limits:

- `dist/` is tracked and kept equal to the source by the build-integrity gate, so every worktree has the build of its own commit.
  Uncommitted edits to `src/` take effect for the hook only after `pnpm build`: the guard that governs the editor is never a
  half-edited source tree. A missing `dist/` blocks controlled writes until it is restored or rebuilt **in a terminal**.
- Agent commands: the `SessionStart` entry also appends `monolith() { node '<this worktree>/dist/cli/index.js' "$@"; }` to
  `$CLAUDE_ENV_FILE`, so a bare `monolith mission ...` typed by the agent runs the same build (no `PATH` change, no global
  install touched; the command text stays `monolith …`, so the hook still classifies it as governed). It takes effect from
  the next session start (`startup`, `resume`, `clear`, `compact`) and only for the Bash tool; a terminal of yours still uses
  your `PATH`, so there keep a current build (`type monolith` shows which one runs). An old install rewriting `state.json`
  can drop newer ownership fields.
- Relies on Claude Code exporting `CLAUDE_PROJECT_DIR` to hook commands (an unset variable blocks the write).

## Contract for future host adapters

A host adapter (Codex, a custom integration) must: (1) build an `ExecutionContext` from its own session facts —
`deriveExecutionContext(dir, { agent, source, sessionId })`; (2) call `enrollMission` (or `monolith mission enroll --json`)
before it allows a write it can observe, never for reads; (3) apply the explicit failure policy to `CONFLICT`/`UNAVAILABLE`
instead of falling back silently; (4) never close a Mission on session end; (5) never claim coverage of operations the host
does not route through it. Core, Handover and Governance Check know no host.

## Updating older projects

`monolith update` delivers the governance format contract (`protocols/governance/document-formats.md`, only when absent) and
refreshes the managed `AGENT.md` block — which now carries the Mission and Reporting Discipline text — only while that block is
unedited; edits are kept and reported as a CONFLICT. Root `CLAUDE.md` is never rewritten; it points to `AGENT.md`.
