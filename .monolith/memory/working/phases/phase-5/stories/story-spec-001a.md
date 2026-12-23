---
type: story-capsule
id: story-spec-001a
phase: phase-5
title: "Conversational project discovery slice and first-contact hook"
date: 2026-12-23
status: COMPLETED
---

# STORY SPEC-001A — Conversational project discovery slice and first-contact hook

## Objective

Deliver: Conversational project discovery slice and first-contact hook.

## Implementation Summary

Retroactive finalization (MEMORY-RECONSTRUCTION-001): the work was merged earlier; the date of this record is the finalization date, not the merge date. Merged 2026-12-08…2026-12-09 on main; git refs 5541c12, ce92f02, 394204d (subjects: feat(spec): conversational project discovery slice (SPEC-001A) | feat(init): install SessionStart-only Claude hook so project discovery is offered on first contact | fix(init): SessionStart discovery hook reports a missing or pre-spec monolith instead of failing silently).

## Files Changed

- AGENTS.md
- docs/reference/cli.md
- docs/reference/project-discovery.md
- src/cli/index.ts
- src/hooks/index.ts
- src/spec/cli.ts
- src/spec/format.ts
- src/spec/spec.test.ts
- src/spec/store.ts
- templates/default-instance/instruction/CLAUDE.md
- templates/default-instance/monolith/skills/INDEX.md
- templates/default-instance/monolith/skills/project-discovery/SKILL.md
- (+4 more files; see the git refs)

## Tests

No Story-specific verification result is recorded in the repository for this work. Current verification is the project-wide integrity and governance Evidence cited in the `evidence` section of this campaign manifest (OBSERVED, recorded by `monolith evidence run` at the approved HEAD); it is not a Story-specific acceptance test.

## Key Decisions

None recorded in an ADR.

## ADRs Written

None

## Lessons Learned

None recorded at the time; reconstructed retroactively (MEMORY-RECONSTRUCTION-001), no lessons are invented.
