---
type: story-capsule
id: story-transport-accept-001
phase: phase-9
title: "Close the Durable Task when a report is accepted"
date: 2026-12-23
status: COMPLETED
---

# STORY TRANSPORT-ACCEPT-001 — Close the Durable Task when a report is accepted

## Objective

After `accept_report` the Durable Task stayed active; close it without a fence-free Durable State change.

## Implementation Summary

Retroactive finalization (MEMORY-RECONSTRUCTION-001): the work was merged earlier; the date of this record is the finalization date, not the merge date. Implemented 2026-12-14 (commits a358024, f3a8ad1), merged by cf0f087. The owner chose Option B (recorded in tech-debt.md): the transport claims the task as reserved owner `transport-accept` and calls the fenced `complete`.

## Files Changed

- src/transport/service.ts
- src/transport/review.test.ts

## Tests

Original: EVD-0033, 0034, 0036…0039 OBSERVED pass; EVD-0035 is a failed full-suite run at the same commit (one unidentified test, not reproduced). Current verification is the project-wide integrity and governance Evidence cited in the `evidence` section of this campaign manifest (OBSERVED, recorded by `monolith evidence run` at the approved HEAD); it is not a Story-specific acceptance test.

## Key Decisions

Owner chose Option B (no Durable State change). Residual: a crash between recorded acceptance and completion leaves the task open until an identical accept retry.

## ADRs Written

None

## Lessons Learned

None recorded at the time; reconstructed retroactively (MEMORY-RECONSTRUCTION-001), no lessons are invented.
