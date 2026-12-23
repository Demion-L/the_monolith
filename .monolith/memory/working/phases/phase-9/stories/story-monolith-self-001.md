---
type: story-capsule
id: story-monolith-self-001
phase: phase-9
title: "Read-only project self-inspection MCP tools"
date: 2026-12-23
status: COMPLETED
---

# STORY MONOLITH-SELF-001 — Read-only project self-inspection MCP tools

## Objective

Deliver: Read-only project self-inspection MCP tools.

## Implementation Summary

Retroactive finalization (MEMORY-RECONSTRUCTION-001): the work was merged earlier; the date of this record is the finalization date, not the merge date. Merged 2026-12-14 on main; git refs 85e3f2f, 3df630f (subjects: feat(transport): read-only project self-inspection MCP tools (MONOLITH-SELF-001) | fix(transport): review fixes for self-inspection (prefix ids, rename count, per-record dashboard reads)).

## Files Changed

- src/transport/cli.ts
- src/transport/inspect.test.ts
- src/transport/inspect.ts
- src/transport/mcp.test.ts
- src/transport/mcp.ts
- src/transport/server.ts

## Tests

No Story-specific verification result is recorded in the repository for this work. Current verification is the project-wide integrity and governance Evidence cited in the `evidence` section of this campaign manifest (OBSERVED, recorded by `monolith evidence run` at the approved HEAD); it is not a Story-specific acceptance test.

## Key Decisions

None recorded in an ADR. Known limitations recorded at retrospective acceptance (2026-12-23): part of the experimental MCP transport; read-only.

## ADRs Written

None

## Lessons Learned

None recorded at the time; reconstructed retroactively (MEMORY-RECONSTRUCTION-001), no lessons are invented.
