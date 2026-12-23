# Installation and Upgrade Guide

Applies to `@latysh-development/monolith@0.2.0-beta.7` (`beta` dist-tag). MONOLITH is a pre-release and is
**not** a stable production release.

## Requirements

- Node.js **>= 20** (`engines` in `package.json`).
- Git (MONOLITH reads Git state for `brief`, `handover check` and shared Mission state across worktrees).
- No build step: the npm package ships the compiled CLI (`dist/`), the Mission Control web UI (`dist/ui/`) and
  the project templates (`templates/`).

## Install

```bash
npm install -g @latysh-development/monolith@beta     # global CLI
monolith --version                                    # 0.2.0-beta.7
```

Or as a project dependency (the binary is then `./node_modules/.bin/monolith`, or `npx monolith`):

```bash
npm install --save-dev @latysh-development/monolith@beta
```

The `latest` dist-tag still points at an old alpha; always install with `@beta` (or an exact version).

## Verify

```bash
monolith --version
monolith init --yes          # in an empty or existing project directory; refuses to overwrite tracked files
monolith validate            # expect: Result: PASS
```

## Upgrade an existing project

Upgrading the package does not change your project files. Bring the project's MONOLITH-managed files up to date with:

```bash
npm install -g @latysh-development/monolith@beta
monolith update              # preview only; writes nothing
monolith update --apply      # creates missing MONOLITH-managed files, refreshes managed blocks
```

What was verified for `0.2.0-beta.5` → `0.2.0-beta.7` (published beta.5 from npm, then the beta.7 tarball) on a scratch project (with a user-edited `AGENTS.md`, a user
file, an idea, a Mission with a Checkpoint and Evidence): after `update --apply` every user file (including the edited `AGENTS.md`, `CLAUDE.md` and a custom key in
`monolith.config.json`), the idea, the Mission and its Checkpoint were byte-identical. The one managed file that changed is the `finalize-story` skill: `update --apply` replaces it only when it is
byte-identical to a known MONOLITH template (an edited one is reported as a conflict and kept). `mission list`, `idea list`,
`brief`, `governance check` and `evidence list` worked unchanged.

Notes:

- Codex is not installed by `update`. To add it to an existing project run `monolith hook install --host codex` (see the [Codex guide](./codex.md)).
- If `monolith --version` prints an older version after upgrading, another copy is first on your `PATH` (e.g. an old global install while you installed locally). `which -a monolith` shows them; the published tarball always reports the version in its own `package.json`, from any working directory.
- `monolith update` does **not** install Claude Code hooks. Projects created by Beta 4 or earlier have no
  `.claude/settings.json` from MONOLITH. Add the opt-in hooks yourself — see the
  [Claude Code integration guide](./claude-code.md).
- A managed block you edited is never overwritten; on a conflict the command writes nothing to that file and tells you.
- Durable State schema and Mission state schema are unchanged from Beta 4; no migration is required.

## Upgrading where MONOLITH is in use (beta.5 → beta.7)

Beta 7 writes a new state-lock record (`v:3`; introduced in the unpublished beta.6 stage). Beta 5 can wait on it but cannot recover it, so update everything that
shares one repository in one go. `state.json` does not change.

1. **Inventory.** `which -a monolith`; `monolith --version` for each copy; `git worktree list`; which hooks call a global
   `monolith` and which call a tracked `dist/`; running `monolith transport serve` / `monolith ui` processes and services.
   A service that starts the global package for **another** project picks up the new version at its next restart (including
   a reboot). Decide that before upgrading, or point the service at its own pinned install.
2. **Quiesce.** Finish or checkpoint running agent work. `monolith state lock` (beta.7) or the absence of
   `.git/monolith/state.json.lock` shows that no lock is held. Keep a copy of `.git/monolith/` and `.monolith/`.
3. **Global CLI first**, so a command that can recover `v:3` exists before anything writes it:
   `npm install -g @latysh-development/monolith@beta`. A managed `PreToolUse` hook denies writes while `monolith` is
   missing from `PATH`, so do not leave this step half done.
4. **Tracked builds.** In every worktree whose hooks run its own `dist/`, merge the new code and rebuild.
5. **Restart** `transport serve` and `ui`. Start new agent sessions.
6. **Project files.** `monolith update` (preview), then `monolith update --apply`. Claude Code hook settings written for
   beta.5 need no change. Codex: `monolith hook install --host codex [--managed]`, then trust the hooks in `/hooks`.
7. **Check** in each project: `monolith --version`, `monolith state lock`, `monolith mission list`, `monolith hook status`.

**A command times out on the lock after the upgrade.** An older copy usually reports only *"lock content is empty,
malformed or of an unrecognised format"*: it does not say that the versions differ. Run `monolith state lock` from a
beta.7 copy. It names the holder and the next step; a dead `v:3` holder is cleared by the next beta.7 write.

**Rollback** to beta.5: first make sure `monolith state lock` shows no lock, then
`npm install -g @latysh-development/monolith@0.2.0-beta.5`.

## Uninstall

`npm uninstall -g @latysh-development/monolith`. Your `.monolith/` directory and `monolith.config.json` are plain files
in your repository and are not removed.

## Where is MONOLITH Mission Control?

It is part of the package: run `monolith ui` inside a project that contains a MONOLITH instance, then open the printed
address (default `http://127.0.0.1:4173`). It is read-only, loopback-only and has no authentication.
`monolith ui dev` (Vite hot reload) works only from a source checkout.
