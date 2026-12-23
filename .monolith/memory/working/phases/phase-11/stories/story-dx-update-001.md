---
type: story-capsule
id: story-dx-update-001
phase: phase-11
title: "Full instance updater (monolith update)"
date: 2026-12-23
status: COMPLETED
---

# STORY DX-UPDATE-001 — Full instance updater (monolith update)

## Objective

Deliver: Full instance updater (monolith update).

## Implementation Summary

Retroactive finalization (MEMORY-RECONSTRUCTION-001): the work was merged earlier; the date of this record is the finalization date, not the merge date. Merged 2026-11-01 on main; git refs 462caf5 (subjects: merge: integrate DX-UPDATE full instance updater (monolith update)).

## Files Changed

- docs/reference/cli.md
- src/cli/index.ts
- src/ideas/agent-integration.test.ts
- src/init/init-safety.test.ts
- src/init/scaffold.ts
- src/managed/index.ts
- src/managed/managed.test.ts
- src/root/index.ts
- src/update/cli.ts
- src/update/index.ts
- src/update/update.test.ts
- templates/default-instance/instruction/CLAUDE.md
- (+8 more files; see the git refs)

## Tests

No Story-specific verification result is recorded in the repository for this work. Current verification is the project-wide integrity and governance Evidence cited in the `evidence` section of this campaign manifest (OBSERVED, recorded by `monolith evidence run` at the approved HEAD); it is not a Story-specific acceptance test.

## Key Decisions

None recorded in an ADR. Known limitations recorded at retrospective acceptance (2026-12-23): monolith update does not add the lock ignore rule to older instances.

## ADRs Written

None

## Lessons Learned

None recorded at the time; reconstructed retroactively (MEMORY-RECONSTRUCTION-001), no lessons are invented.
