---
type: story-capsule
id: story-ka-001
phase: phase-2
title: "Independent knowledge attribution via registered ideas"
date: 2026-12-23
status: COMPLETED
---

# STORY KA-001 — Independent knowledge attribution via registered ideas

## Objective

Deliver: Independent knowledge attribution via registered ideas.

## Implementation Summary

Retroactive finalization (MEMORY-RECONSTRUCTION-001): the work was merged earlier; the date of this record is the finalization date, not the merge date. Merged 2026-11-11 on main; git refs 8f55f69, 9fe2bbb, 63decc3, f25f23d (subjects: feat(brief): KA-001 independent knowledge attribution via registered ideas | fix: address independent review round 1 (FIN-001/002, KA-001) | fix(knowledge): restrict independent attribution scope (A4-SEC-03/05)).

## Files Changed

- docs/adr/ADR-023-independent-knowledge-attribution.md
- docs/adr/README.md
- docs/reference/cli.md
- src/brief/collect.ts
- src/brief/freshness.ts
- src/brief/git-signals.ts
- src/brief/ka001.test.ts
- src/brief/knowledge.ts
- src/brief/reconcile.ts
- src/ideas/cli.ts
- src/ideas/format.ts
- src/ideas/store.ts
- (+6 more files; see the git refs)

## Tests

No Story-specific verification result is recorded in the repository for this work. Current verification is the project-wide integrity and governance Evidence cited in the `evidence` section of this campaign manifest (OBSERVED, recorded by `monolith evidence run` at the approved HEAD); it is not a Story-specific acceptance test.

## Key Decisions

ADR-023 (accepted) records the design decision. Known limitations recorded at retrospective acceptance (2026-12-23): non-ASCII file names are never attributed (fail closed).

## ADRs Written

- ADR-023

## Lessons Learned

None recorded at the time; reconstructed retroactively (MEMORY-RECONSTRUCTION-001), no lessons are invented.
