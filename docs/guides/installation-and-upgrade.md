# Installation and Upgrade Guide

Applies to `@latysh-development/monolith@0.2.0-beta.5` (`beta` dist-tag). MONOLITH is a pre-release and is
**not** a stable production release.

## Requirements

- Node.js **>= 20** (`engines` in `package.json`).
- Git (MONOLITH reads Git state for `brief`, `handover check` and shared Mission state across worktrees).
- No build step: the npm package ships the compiled CLI (`dist/`), the Mission Control web UI (`dist/ui/`) and
  the project templates (`templates/`).

## Install

```bash
npm install -g @latysh-development/monolith@beta     # global CLI
monolith --version                                    # 0.2.0-beta.5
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

What was verified for `0.2.0-beta.4` → `0.2.0-beta.5` on a scratch project (with a user-edited `AGENTS.md`, a user
file, an idea, a Mission with a Checkpoint and Evidence): after `update --apply` every user file, the idea, the Mission,
its Checkpoint and the Evidence were byte-identical; the only changed file was the managed
`.monolith/skills/finalize-story/SKILL.md` (it carries the campaign-finalization flow). `mission list`, `idea list`,
`brief`, `governance check` and `evidence list` worked unchanged.

Notes:

- `monolith update` does **not** install Claude Code hooks. Projects created by Beta 4 or earlier have no
  `.claude/settings.json` from MONOLITH. Add the opt-in hooks yourself — see the
  [Claude Code integration guide](./claude-code.md).
- A managed block you edited is never overwritten; on a conflict the command writes nothing to that file and tells you.
- Durable State schema and Mission state schema are unchanged from Beta 4; no migration is required.

## Uninstall

`npm uninstall -g @latysh-development/monolith`. Your `.monolith/` directory and `monolith.config.json` are plain files
in your repository and are not removed.

## Where is MONOLITH Mission Control?

It is part of the package: run `monolith ui` inside a project that contains a MONOLITH instance, then open the printed
address (default `http://127.0.0.1:4173`). It is read-only, loopback-only and has no authentication.
`monolith ui dev` (Vite hot reload) works only from a source checkout.
