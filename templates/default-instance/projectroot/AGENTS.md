---
type: context
id: agents-root
topology_role: root
authority: authoritative
---

# {{PROJECT_NAME}} — AI Assistant Guide

This is the primary entry point for AI assistants working in this project.

Read this file first on every session start.

---

## Project

**Name:** {{PROJECT_NAME}}  
**Language:** {{LANGUAGE}}  
**AI Tool:** {{AI_TOOL}}  
**MONOLITH Root:** `{{MONOLITH_ROOT}}/`

<!-- Add project description here -->

---

## Boot Sequence

On every session start, read in this order:

1. This file (AGENTS.md)
2. `{{MONOLITH_ROOT}}/context/maps/project-map.md`
3. `{{MONOLITH_ROOT}}/context/maps/routing-map.md` — classify task type
4. `{{MONOLITH_ROOT}}/memory/working/active.md` — current story and working context (not the active phase)
5. `{{MONOLITH_ROOT}}/context/maps/roadmap-index.md`
6. `{{MONOLITH_ROOT}}/protocols/governance/memory-governance.md`
7. Relevant skill from `{{MONOLITH_ROOT}}/skills/` (resolved via routing-map)
8. `{{MONOLITH_ROOT}}/learning/injection-map.md` — load relevant lessons
9. `{{MONOLITH_ROOT}}/protocols/cognition/cognitive-modes.md` — apply behavioral constraints

10. Run `monolith spec status`. `Onboarding: OFFER` / `RESUME` means project intent is not yet established: follow
    `{{MONOLITH_ROOT}}/skills/project-discovery/SKILL.md`. Do not implement the application before the owner has approved
    the specification (`monolith spec approve`). `NOT_APPLICABLE`: do not start onboarding unprompted.

See full sequence: `{{MONOLITH_ROOT}}/protocols/boot/boot-sequence.md`

**Phase authority.** The active project phase MUST be determined exclusively from the `Active Phase` field in the `Current Focus` section of `{{MONOLITH_ROOT}}/context/maps/roadmap-index.md`. Working-memory documents MUST NOT independently define or override the active phase. If the roadmap is unavailable, report that explicitly; if no active phase is declared, do not assign one (no guessing from story or phase statuses). The current story and working context live in `{{MONOLITH_ROOT}}/memory/working/active.md`.

---

## Navigation

| What              | Where                                               |
| ----------------- | --------------------------------------------------- |
| Active story      | `{{MONOLITH_ROOT}}/memory/working/active.md`        |
| Project map       | `{{MONOLITH_ROOT}}/context/maps/project-map.md`     |
| Routing decisions | `{{MONOLITH_ROOT}}/context/maps/routing-map.md`     |
| Skills            | `{{MONOLITH_ROOT}}/skills/INDEX.md`                 |
| Protocols         | `{{MONOLITH_ROOT}}/protocols/boot/boot-sequence.md` |
| Roadmap           | `{{MONOLITH_ROOT}}/context/maps/roadmap-index.md`   |
| Lessons           | `{{MONOLITH_ROOT}}/learning/INDEX.md`               |
| Governance rules  | `{{MONOLITH_ROOT}}/governance/`                     |

---

## Mission Lifecycle (Coordinatorium v0.1)

```
monolith mission start --title "..." --system "..."
monolith mission list
monolith mission show <id>
monolith mission finish <id> --result completed|failed|cancelled [--summary "..."]
monolith mission checkpoint <missionId> --summary "..." [--remaining "..." ...] [--context "..."]
monolith mission checkpoints <missionId>
```

This records development missions in the project's operational state (by
default one `state.json` shared by all Git worktrees, stored in the Git common
directory; `{{MONOLITH_ROOT}}/state.json` only outside Git or in isolated mode;
`monolith brief` shows where), independent of any single AI session's memory. **This is not
runtime-enforced in v0.1:** nothing prevents an AI session from editing
code without ever calling `mission start`/`finish`. It is a recommended
discipline, not a gate.

---

## Project Brief

```
monolith brief [--max-chars N] [--strict]
```

Prints a deterministic, read-only, bounded summary of current project
state (State Keeper status, active missions and latest checkpoints,
mandatory protocols, current story, accepted ADRs), with the source of
each section. It supplements the Boot Sequence; it does not replace it.
The first line is `Completeness: COMPLETE` or `INCOMPLETE`; exit code 2
under `--strict` means INCOMPLETE. ADR directories are
listed in `monolith.config.json` under `contextGateway.adrDirs`; a new instance
sets `["docs/adr"]`, the only ADR location.

**Mission Checkpoints (COORDINATORIUM-002):** an `in_progress` mission can
accumulate durable, append-only checkpoints (`summary` required,
`remainingSteps` via repeated `--remaining`, optional `context`) —
immutable once created, no update/delete command. Rejected for a
completed/failed/cancelled mission; `mission checkpoints` keeps listing a
finished mission's history regardless.

---

{{MANAGED_BOOTSTRAP}}

---

## Core Rule

One story at a time. Vertical slice first. No autonomous capability expansion.

Read `{{MONOLITH_ROOT}}/protocols/governance/core-invariants.md` before starting any task.
