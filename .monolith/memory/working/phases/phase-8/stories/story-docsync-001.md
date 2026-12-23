---
type: story-capsule
id: story-docsync-001
phase: phase-8
title: "Deterministic story finalization (monolith finalize plan / apply)"
date: 2026-12-23
status: COMPLETED
---

# STORY DOCSYNC-001 — Deterministic story finalization (monolith finalize plan / apply)

## Objective

Deliver: Deterministic story finalization (monolith finalize plan / apply).

## Implementation Summary

Retroactive finalization (MEMORY-RECONSTRUCTION-001): the work was merged earlier; the date of this record is the finalization date, not the merge date. Merged 2026-11-03 on main; git refs f528c2e (subjects: Merge branch 'feat/docsync-001').

## Files Changed

- .monolith/skills/finalize-story/SKILL.md
- docs/adr/ADR-022-deterministic-story-finalization.md
- docs/adr/README.md
- docs/reference/cli.md
- project.definition.mjs
- src/cli/index.ts
- src/finalize/cli.ts
- src/finalize/core.ts
- src/finalize/finalize.test.ts
- src/finalize/identity.test.ts
- src/finalize/index.ts
- src/finalize/proposal.ts
- (+3 more files; see the git refs)

## Tests

No Story-specific verification result is recorded in the repository for this work. Current verification is the project-wide integrity and governance Evidence cited in the `evidence` section of this campaign manifest (OBSERVED, recorded by `monolith evidence run` at the approved HEAD); it is not a Story-specific acceptance test.

## Key Decisions

ADR-022 (accepted) records the design decision. Known limitations recorded at retrospective acceptance (2026-12-23): TOCTOU window before rename; integrity and governance are attestations.

## ADRs Written

- ADR-022

## Lessons Learned

None recorded at the time; reconstructed retroactively (MEMORY-RECONSTRUCTION-001), no lessons are invented.
