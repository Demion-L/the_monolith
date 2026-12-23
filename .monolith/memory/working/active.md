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

**Story:** BETA-020
**Title:** Interactive Mission Control & Project Universe (registered 2026-11-16 as "MONOLITH v0.2.0-beta.1")
**Goal:** Interactive Mission Control & Project Universe
**Status:** IN PROGRESS — open **umbrella** Story; **not finalized**, not in `story-index.md`
**Branch:** no single branch. Registered on `feat/beta-020-development` (2026-11-16); since then the work ran as Missions MIS-0004…MIS-0053 in separate worktrees and was merged to `main`.
**Current milestone:** Beta VII, the Hyper Release (`0.2.0-beta.7`; not prepared yet; `v0.2.0-beta.6` stays tagged and unpublished). Handover dashboard, Galaxy View and Managed Execution reliability are integrated into `main`. The "Phase 3 — Interactive Diagnostics" milestone that this file used to name is BETA-020's own internal phase 3 (merged 2026-11-16), not a roadmap phase.

**Reconstruction note (2026-12-20, MEMORY-RECONSTRUCTION-001, Mission MIS-0033):** this file said "Beta 1" and "Phase 2 accepted" — both stale. The title above is kept as registered (identifiers are preserved); the scope has since grown across Beta 1…6 (roadmap Phases 6–11). Whether BETA-020 is closed, split or retitled is an **owner decision**. The roadmap phases and the state of every merged item are in `roadmap-index.md` (reconstructed from git, ADRs, tags, Missions and Evidence; `STATE-DRIFT-001` in `tech-debt.md`).

Registered, finalized Stories: 5 (`story-index.md`, all in Phase 1). Merged but **not finalized** work is the large majority; a campaign package for 36 of 48 reviewed Stories is prepared for owner approval (`.monolith/reports/memory-reconstruction-001-campaign.manifest.json`, explained in `memory-reconstruction-001-report.md`) and **has not been applied**. BETA-020 stays open by owner decision; the campaign keeps this section unchanged through `{"preserve": "BETA-020"}` (ADR-029, accepted 2026-12-23) and waits for the owner's acceptance and digest approval. Do not remove this Story to get past a gate.

---

## Last Finalization

**Story:** CONTEXT-001A — MONOLITH Context Gateway: `monolith brief`
**Date:** 2026-10-22
**Capsule:** `.monolith/memory/working/phases/phase-1/stories/story-context-001a-monolith-brief.md`

---

## Current Operational Focus

As of 2026-12-23 (`main` at `a3e04c4` + this update): Public Beta preparation for Beta 7 (roadmap Phase 11) and memory reconstruction (MIS-0033). In-progress Missions are listed by `monolith mission list`; Missions MIS-0020 (Beta 6 release) and MIS-0031 (closeout) belong to other worktrees and are not this file's to close.

Older focus text (CONTEXT-001A, 2026-10-22, 374 tests) is history and is kept in the capsule `phases/phase-1/stories/story-context-001a-monolith-brief.md`, not here. It said SEC-001 and the Mission UI were "not started": **that is no longer true** — SEC-001A/B (ADR-009, ADR-012, ADR-014) and Mission Control (ADR-010) are merged; see `roadmap-index.md` Phases 3 and 6.

Still open (not started, not decisions): CONTEXT-001B (`monolith context <topic>`), SEC-001B.3/TOCTOU (ADR-013 `proposed`), TD-009, TD-007b, STATE-001, MEM-001, DOCINT-001, Review Gate v1 (ADR-026 `proposed`). Open owner decisions on `proposed` ADRs: ADR-013, 016, 017, 025, 026, 027 (ADR-015 is superseded by ADR-028).

---

## Phase Closure

Phase status means delivery of the phase Goal (see `roadmap-index.md`, "How to read"): Phases 1 and 8 — COMPLETE (only Phase 1 has finalized Stories); Phases 2–7 and 9–11 — IN PROGRESS (each phase's `Basis` line says why). The active phase is defined only there (`Current Focus`).

