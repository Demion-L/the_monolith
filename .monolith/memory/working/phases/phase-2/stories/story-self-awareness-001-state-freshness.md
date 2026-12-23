---
type: story-capsule
id: story-self-awareness-001
phase: phase-2
title: "Project State Freshness in `monolith brief`"
date: 2026-12-23
status: COMPLETED
---

# STORY SELF-AWARENESS-001 — Project State Freshness in `monolith brief`

## Objective

Let `monolith brief` say whether the recorded project state is stale relative to git, instead of reporting "COMPLETE, no active story" over a drifted project (STATE-DRIFT-001).

## Implementation Summary

Retroactive finalization (MEMORY-RECONSTRUCTION-001): the work was merged earlier; the date of this record is the finalization date, not the merge date. Implemented 2026-10-27 in commit 8ea1ad2 and merged by fe6661a: a deterministic Freshness verdict in `brief` computed from git signals against the last state-document update. Owner functional acceptance is recorded in roadmap-index.md and HANDOFF.md at commit 49ac866 (2026-10-27): "owner functional acceptance confirmed (date not recorded)".

## Files Changed

- src/brief/freshness.ts
- src/brief/git-signals.ts
- src/brief/collect.ts
- src/brief/render.ts
- src/brief/freshness.test.ts

## Tests

Original verification: freshness.test.ts added with the commit (371 lines); no run results from 2026-10-27 are recorded in the repository. Current verification is the project-wide integrity and governance Evidence cited in the `evidence` section of this campaign manifest (OBSERVED, recorded by `monolith evidence run` at the approved HEAD); it is not a Story-specific acceptance test.

## Key Decisions

Freshness reports STALE/FRESH with evidence and never edits a document; mitigation of STATE-DRIFT-001, not a fix. Known limitations recorded at retrospective acceptance (2026-12-23): an unbolded id in prose is no longer an active-story claim (9e78d8f); mitigation of STATE-DRIFT-001, not a fix.

## ADRs Written

None

## Lessons Learned

None recorded at the time; reconstructed retroactively (MEMORY-RECONSTRUCTION-001), no lessons are invented.
