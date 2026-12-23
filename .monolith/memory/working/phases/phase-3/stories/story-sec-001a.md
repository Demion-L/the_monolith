---
type: story-capsule
id: story-sec-001a
phase: phase-3
title: "Contain monolithRoot via a single shared resolver"
date: 2026-12-23
status: COMPLETED
---

# STORY SEC-001A — Contain monolithRoot via a single shared resolver

## Objective

Deliver: Contain monolithRoot via a single shared resolver.

## Implementation Summary

Retroactive finalization (MEMORY-RECONSTRUCTION-001): the work was merged earlier; the date of this record is the finalization date, not the merge date. Merged 2026-10-22 on main; git refs 33bc29c, fcd6481 (subjects: fix(SEC-001A): contain monolithRoot via a single shared resolver | fix(SEC-001A): fail closed on a corrupted monolith.config.json).

## Files Changed

- .monolith/memory/long-term/tech-debt.md
- AGENTS.md
- README.md
- docs/adr/ADR-009-monolith-root-containment.md
- docs/adr/README.md
- src/brief/collect.ts
- src/brief/config.ts
- src/brief/docs.ts
- src/brief/types.ts
- src/coordinatorium/cli.ts
- src/init/scaffold.ts
- src/root/index.ts
- (+2 more files; see the git refs)

## Tests

No Story-specific verification result is recorded in the repository for this work. Current verification is the project-wide integrity and governance Evidence cited in the `evidence` section of this campaign manifest (OBSERVED, recorded by `monolith evidence run` at the approved HEAD); it is not a Story-specific acceptance test.

## Key Decisions

ADR-009 (accepted) records the design decision. Known limitations recorded at retrospective acceptance (2026-12-23): TOCTOU (SEC-001B.3) open; a rejected root ends brief with an error rather than an INCOMPLETE brief.

## ADRs Written

- ADR-009

## Lessons Learned

None recorded at the time; reconstructed retroactively (MEMORY-RECONSTRUCTION-001), no lessons are invented.
