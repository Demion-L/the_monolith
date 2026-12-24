---
type: memory
id: memory-working-active
category: working
stability: volatile
authority: authoritative
topology_role: root
related_protocols:
  - memory-governance
referenced_by:
  - skill-finalize-story
  - skill-current-status
  - skill-global-status
---

# Active Working Memory

## Active Phase

Authoritative source: `.monolith/context/maps/roadmap-index.md`,
section `Current Focus`, field `Active Phase`.

This document does not independently define the active phase.

---

## Current Story

No active story recorded.

Previous recorded story: **BETA-020 — Interactive Mission Control & Project Universe** (COMPLETED 2026-12-23)

---

## Last Finalization

**Story:** BETA-020 — Interactive Mission Control & Project Universe
**Date:** 2026-12-23
**Capsule:** `.monolith/memory/working/phases/phase-11/stories/interactive-mission-control.md`

---

## Current Operational Focus

As of 2026-12-24: the stable release `0.2.0` ("The Hyper Release", DEC-2026-0009) is prepared from the never-published beta.7 candidate (roadmap Phase 11). Publishing to npm and creating the tag `v0.2.0` wait for the owner. G-LOCK (ADR-016 §14.2) passed on 2026-12-24 (DEC-2026-0010); STATE-003 is not authorized. The owner authorized publication of the `0.2.0` artifact (DEC-2026-0011). BETA-020 is finalized (DEC-2026-0008); no Story is active. Registered, finalized Stories: 42. Feature freeze: no new functional or hardening campaigns. MIS-0031 and MIS-0051 are completed; in-progress Missions are listed by `monolith mission list`.

Older focus text (CONTEXT-001A, 2026-10-22, 374 tests) is history and is kept in the capsule `phases/phase-1/stories/story-context-001a-monolith-brief.md`, not here. It said SEC-001 and the Mission UI were "not started": **that is no longer true** — SEC-001A/B (ADR-009, ADR-012, ADR-014) and Mission Control (ADR-010) are merged; see `roadmap-index.md` Phases 3 and 6.

Still open (not started, not decisions): CONTEXT-001B (`monolith context <topic>`), SEC-001B.3/TOCTOU (ADR-013 `proposed`), TD-009, TD-007b, STATE-001, MEM-001, DOCINT-001, Review Gate v1 (ADR-026 `proposed`). Open owner decisions on `proposed` ADRs: ADR-013, 016, 017, 025, 026, 027 (ADR-015 is superseded by ADR-028).

---

## Phase Closure

Phase status means delivery of the phase Goal (see `roadmap-index.md`, "How to read"): Phases 1 and 8 — COMPLETE (only Phase 1 has finalized Stories); Phases 2–7 and 9–11 — IN PROGRESS (each phase's `Basis` line says why). The active phase is defined only there (`Current Focus`).

