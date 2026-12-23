---
type: story-capsule
id: story-agent-comm-001b
phase: phase-9
title: "Agent Transport: opt-in asyncRewake waiter"
date: 2026-12-23
status: COMPLETED
---

# STORY AGENT-COMM-001B — Agent Transport: opt-in asyncRewake waiter

## Objective

Wake an idle session when an approved task or review feedback arrives, opt-in.

## Implementation Summary

Retroactive finalization (MEMORY-RECONSTRUCTION-001): the work was merged earlier; the date of this record is the finalization date, not the merge date. Implemented 2026-12-09…15 (commits 36cf4f0, 920564c, eca8252), merged by cf87831; completed Mission MIS-0015.

## Files Changed

- src/transport/wake.ts
- src/transport/wake.test.ts
- src/hooks/index.ts

## Tests

Original: EVD-0083…0087 (EVD-0087 is a FAILED full-suite run kept as history; Mission MIS-0015 notes two load-dependent flaky multi-process tests). Current verification is the project-wide integrity and governance Evidence cited in the `evidence` section of this campaign manifest (OBSERVED, recorded by `monolith evidence run` at the approved HEAD); it is not a Story-specific acceptance test.

## Key Decisions

Waiter lock survives a holder released between create and read (eca8252). Known limitations recorded at retrospective acceptance (2026-12-23): proof of concept; the wake notice authorizes nothing.

## ADRs Written

None

## Lessons Learned

None recorded at the time; reconstructed retroactively (MEMORY-RECONSTRUCTION-001), no lessons are invented.
