---
type: story-capsule
id: story-sec-002
phase: phase-3
title: "Static project validation (no import() of project code)"
date: 2026-12-23
status: COMPLETED
---

# STORY SEC-002 — Static project validation (no import() of project code)

## Objective

Deliver: Static project validation (no import() of project code).

## Implementation Summary

Retroactive finalization (MEMORY-RECONSTRUCTION-001): the work was merged earlier; the date of this record is the finalization date, not the merge date. Merged 2026-10-22 on main; git refs a83ba60, aa79bbf (subjects: fix(SEC-002): make project validation static | fix(SEC-002): bound the instance-tree placeholder scan).

## Files Changed

- .monolith/context/maps/project-map.md
- .monolith/memory/long-term/tech-debt.md
- .monolith/tests/scenarios/validator-verification.md
- AGENTS.md
- README.md
- docs/adr/ADR-009-monolith-root-containment.md
- docs/adr/ADR-011-static-validate.md
- docs/adr/README.md
- src/root/index.ts
- src/types/project-definition.ts
- src/validate/index.ts
- src/validate/validate.test.ts
- (+1 more files; see the git refs)

## Tests

No Story-specific verification result is recorded in the repository for this work. Current verification is the project-wide integrity and governance Evidence cited in the `evidence` section of this campaign manifest (OBSERVED, recorded by `monolith evidence run` at the approved HEAD); it is not a Story-specific acceptance test.

## Key Decisions

ADR-011 (accepted) records the design decision. Known limitations recorded at retrospective acceptance (2026-12-23): TOCTOU open; an unreadable directory inside the instance makes the walk throw.

## ADRs Written

- ADR-011

## Lessons Learned

None recorded at the time; reconstructed retroactively (MEMORY-RECONSTRUCTION-001), no lessons are invented.
