---
type: story-capsule
id: story-account-001
phase: phase-8
title: "Autonomous accountability: evidence store, handover check, recovery packet"
date: 2026-12-23
status: COMPLETED
---

# STORY ACCOUNT-001 — Autonomous accountability: evidence store, handover check, recovery packet

## Objective

Make an autonomous agent's report checkable: observed Evidence with freshness, a handover check, a recovery packet and a PreCompact hook.

## Implementation Summary

Retroactive finalization (MEMORY-RECONSTRUCTION-001): the work was merged earlier; the date of this record is the finalization date, not the merge date. Implemented in commit 63e3b42 (2026-11-20) under completed Mission MIS-0002 (story link ACCOUNT-001): evidence store with freshness classification, `monolith handover check`, recovery packet, PreCompact hook, mission-story diagnostics. Mission MIS-0002 reports it implemented and verified on its own date (see its summary).

## Files Changed

- src/handover/evidence.ts
- src/handover/check.ts
- src/handover/recovery.ts
- src/handover/cli.ts
- src/hooks/index.ts
- src/governance/check.ts

## Tests

Original: EVD-0001…0006 are OBSERVED pass records for ACCOUNT-001 (typecheck, typecheck:ui, build integrity, package check, test:ui) and are STALE for today's HEAD. Current verification is the project-wide integrity and governance Evidence cited in the `evidence` section of this campaign manifest (OBSERVED, recorded by `monolith evidence run` at the approved HEAD); it is not a Story-specific acceptance test.

## Key Decisions

The evidence store is not tamper-evident (documented in docs/reference). Known limitations recorded at retrospective acceptance (2026-12-23): evidence store is not tamper-evident; HANDOVER-DUP-001.

## ADRs Written

None

## Lessons Learned

None recorded at the time; reconstructed retroactively (MEMORY-RECONSTRUCTION-001), no lessons are invented.
