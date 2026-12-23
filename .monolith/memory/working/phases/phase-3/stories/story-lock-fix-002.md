---
type: story-capsule
id: story-lock-fix-002
phase: phase-3
title: "Lock hardening and acquireLock option validation"
date: 2026-12-23
status: COMPLETED
---

# STORY LOCK-FIX-002 — Lock hardening and acquireLock option validation

## Objective

Deliver: Lock hardening and acquireLock option validation.

## Implementation Summary

Retroactive finalization (MEMORY-RECONSTRUCTION-001): the work was merged earlier; the date of this record is the finalization date, not the merge date. Merged 2026-10-28 on main; git refs da885f3, 77b6890, 2529964 (subjects: fix(LOCK-FIX-002): port LOCK-FIX-001 (H1 identity liveness, M1 bounded recovery) onto current main | fix(LOCK-FIX-002): monotonic deadline, jitter, observed recovery, strict record parsing | Merge fix/lock-fix-002: LOCK-FIX-002 lock hardening and acquireLock option validation (F-1)).

## Files Changed

- AGENTS.md
- src/coordinatorium/errors.ts
- src/coordinatorium/lock-fix-001.test.ts
- src/coordinatorium/lock-release.test.ts
- src/coordinatorium/lock-safe-create.test.ts
- src/coordinatorium/lock.test.ts
- src/coordinatorium/lock.ts
- src/coordinatorium/safe-reads.test.ts
- docs/adr/ADR-008-coordinatorium-tactical-mission-lifecycle.md
- src/coordinatorium/lock-options.test.ts

## Tests

No Story-specific verification result is recorded in the repository for this work. Current verification is the project-wide integrity and governance Evidence cited in the `evidence` section of this campaign manifest (OBSERVED, recorded by `monolith evidence run` at the approved HEAD); it is not a Story-specific acceptance test.

## Key Decisions

None recorded in an ADR. Known limitations recorded at retrospective acceptance (2026-12-23): LOCK-RESIDUAL-001 open; gate G-LOCK is NOT passed; partly superseded by ADR-028.

## ADRs Written

None

## Lessons Learned

None recorded at the time; reconstructed retroactively (MEMORY-RECONSTRUCTION-001), no lessons are invented.
