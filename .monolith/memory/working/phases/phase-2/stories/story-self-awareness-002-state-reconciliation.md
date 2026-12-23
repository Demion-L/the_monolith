---
type: story-capsule
id: story-self-awareness-002
phase: phase-2
title: "State Reconciliation Report: `monolith brief --reconcile`"
date: 2026-12-23
status: COMPLETED
---

# STORY SELF-AWARENESS-002 — State Reconciliation Report: `monolith brief --reconcile`

## Objective

Explain the Freshness verdict: list untracked work items and suspected mismatches with suggested human actions, read-only.

## Implementation Summary

Retroactive finalization (MEMORY-RECONSTRUCTION-001): the work was merged earlier; the date of this record is the finalization date, not the merge date. Implemented 2026-10-27 (commit e21905d) and merged by cc822cf (tech-debt.md calls the integration MONOLITH-INTEGRATION-002). Owner functional acceptance is recorded in roadmap-index.md and HANDOFF.md at commit 49ac866 (2026-10-27): "owner functional acceptance confirmed (date not recorded)".

## Files Changed

- src/brief/reconcile.ts
- src/brief/index.ts
- src/cli/index.ts

## Tests

Original run results are not recorded in the repository. Current verification is the project-wide integrity and governance Evidence cited in the `evidence` section of this campaign manifest (OBSERVED, recorded by `monolith evidence run` at the approved HEAD); it is not a Story-specific acceptance test. `monolith brief --reconcile` was also run on 2026-12-20 and lists the work items that remain unregistered.

## Key Decisions

The report suggests actions for a person; it applies nothing.

## ADRs Written

None

## Lessons Learned

None recorded at the time; reconstructed retroactively (MEMORY-RECONSTRUCTION-001), no lessons are invented.
