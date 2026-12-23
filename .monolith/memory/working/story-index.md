---
type: memory
id: memory-working-story-index
category: working
topology_role: root
authority: authoritative
related_protocols:
  - memory-governance
---

# Story Index

## Purpose

Fast navigation index for implementation history.

Use this when you need to know:

- where a feature was implemented
- which story changed a module
- why a decision was made

---

# Stories

<!-- Stories are added here as they are finalized via the finalize-story skill. -->
<!-- Format: ## Phase N — Phase Name / ### STORY X.Y — Story Name -->

## Phase 1 — Cognitive Core & First Evidence

### STORY 1.1 — Cognitive Core Foundation + Webway Dogfood v0

**Date:** 2026-06-26
**Status:** COMPLETED
**Capsule:** `.monolith/memory/working/phases/phase-1/stories/story-1.1-cognitive-core-and-dogfood-v0.md`

**Summary:** Formalized Cognitive Core and Engineering Gate as conceptual layers. Refined H8 (prediction = inference over unknown information; Schliemann/Troy). Ran first WEBWAY corpus experiment (dogfood v0) against 72 markdown files. Derived Story Lifecycle model from dogfood findings — Story as unit of engineering evolution, Decision as terminal state.

**Key outputs:** ADR-002, ADR-003, cognitive-core.md, engineering-gate.md, story-lifecycle.md, webway-dogfood-v0 reports, src/scripts/dogfood.ts

---

### STORY 1.3 — Scriptorium, Explicit Relationship Graph, and Canonical Identity Resolution

**Date:** 2026-06-28
**Status:** COMPLETED
**Capsule:** `.monolith/memory/working/phases/phase-1/stories/story-1.3-scriptorium-erg-canonical-identity.md`

**Summary:** Three-sub-story arc validating the Scriptorium + Explicit Relationship Graph pipeline on MONOLITH's own corpus. Sub-story 1.3.1 established baseline (4 edges, 0% real-to-real). Sub-story 1.3.2 added missing relationship fields and heading-noise filter (32 edges, 13% real-to-real). Sub-story 1.3.3 introduced canonical alias system grounded in explicit frontmatter metadata (0 synthesized nodes, 100% real-to-real). ADR-007 written.

**Key outputs:** src/scriptorium/, src/graph/, src/scripts/dogfood-graph.ts, docs/adr/ADR-007, .monolith/reports/graph-dogfood-v1*.md, 151 tests passing

---

### COORDINATORIUM-001 — Tactical Coordinatorium: Mission Lifecycle MVP

**Date:** 2026-10-21
**Status:** COMPLETED
**Capsule:** `.monolith/memory/working/phases/phase-1/stories/story-coordinatorium-001-tactical-mission-lifecycle.md`

**Summary:** First vertical slice of Coordinatorium — a deterministic, file-based State Keeper (`.monolith/state.json`) and a `monolith mission start|list|show|finish` CLI for registering and closing development missions, independent of any single AI session's self-reported memory. Three same-day hardening passes closed, in turn: a live owner being preemptable purely by lock age, a non-atomic "re-read then delete" recovery race between two challengers, and a non-atomic lock-*creation* path that could leave an empty/partial canonical lock behind on a write failure. Strategic Coordinatorium remains schema-reserved only; mission registration is not runtime-enforced.

**Key outputs:** src/coordinatorium/{types,state-keeper,lock,mission,cli,errors}.ts, docs/adr/ADR-008, 186 tests passing (48 Coordinatorium-specific: 13 state-keeper, 17 mission + CLI, 15 lock — including real multi-process concurrency and TOCTOU/partial-write regression tests — 3 init regression)

---

### COORDINATORIUM-002 — Mission Checkpoints

**Date:** 2026-10-21
**Status:** COMPLETED
**Capsule:** `.monolith/memory/working/phases/phase-1/stories/story-coordinatorium-002-mission-checkpoints.md`

**Summary:** Durable, append-only progress checkpoints for an `in_progress` mission (`tactical.checkpoints` sibling map, `createCheckpoint`/`listCheckpoints`/`getCheckpoint`, `monolith mission checkpoint|checkpoints` CLI), gated on mission activity and serialized through the existing State Keeper lock. A same-day compatibility review found that leaving `schemaVersion` at 1 would let a pre-002 binary silently drop checkpoints on write; fixed by bumping to schemaVersion 2 with an explicit, verified v1→v2 migration and loud old-binary rejection. This finalization pass additionally closed an Init Safety gap found during review: `createEmptyDirs()` could silently truncate a pre-existing `.gitkeep`, now covered by the same preflight-conflict contract as every other tracked file. Documentation (README/AGENTS/CLAUDE/package.json/architecture docs/instruction templates) was synchronized, removing a stale "Cognitive Operating System" framing superseded by the toolkit mission.

**Key outputs:** src/coordinatorium/checkpoint.ts, src/init/scaffold.ts (GITKEEP_DIRS fix), docs/adr/ADR-008 (two addenda), 252 tests passing (checkpoint 40, state-keeper 21, init-safety 12, mission 17, init 3, init-args 6, lock 15, scriptorium 75, graph 63), LESSON-2026-0007

---

### CONTEXT-001A — MONOLITH Context Gateway: `monolith brief`

**Date:** 2026-10-22
**Status:** COMPLETED
**Capsule:** `.monolith/memory/working/phases/phase-1/stories/story-context-001a-monolith-brief.md`

**Summary:** A deterministic, read-only `monolith brief [--max-chars N] [--strict]` command that gives an AI session a compact, bounded, provenance-carrying summary of project state (State Keeper status, active missions and latest checkpoints, mandatory protocols, current story, accepted ADRs) in place of reading many governance files. Explicit `Completeness: COMPLETE|INCOMPLETE`, explicit truncation markers, exit codes 0/1/2, all project-controlled strings sanitized. Two review remediation rounds (F-1…F-7, N-1/N-3) were folded in before integration. `monolith context <topic>` (CONTEXT-001B) is not implemented; SEC-001 (`monolithRoot` containment) is registered and OPEN.

**Key outputs:** src/brief/, monolith.config.json (`contextGateway.adrDirs`), tech-debt SEC-001 + TD-009, LESSON-2026-0008, 374 tests passing (brief 122)

## Phase 2 — Mission Lifecycle & Engineering Memory

### SELF-AWARENESS-001 — Project State Freshness in `monolith brief`

**Date:** 2026-12-23
**Status:** COMPLETED
**Capsule:** `.monolith/memory/working/phases/phase-2/stories/story-self-awareness-001-state-freshness.md`

**Summary:** Added Freshness verdict to `monolith brief` (SELF-AWARENESS-001, merged fe6661a 2026-10-27).

**Key outputs:** src/brief/freshness.ts, src/brief/git-signals.ts

---

### SELF-AWARENESS-002 — State Reconciliation Report: `monolith brief --reconcile`

**Date:** 2026-12-23
**Status:** COMPLETED
**Capsule:** `.monolith/memory/working/phases/phase-2/stories/story-self-awareness-002-state-reconciliation.md`

**Summary:** Added `monolith brief --reconcile` (SELF-AWARENESS-002, merged cc822cf 2026-10-27).

**Key outputs:** src/brief/reconcile.ts

---

### ERG-001A — Canonical identity and deterministic resolution (ERG)

**Date:** 2026-12-23
**Status:** COMPLETED
**Capsule:** `.monolith/memory/working/phases/phase-2/stories/story-erg-001a.md`

**Summary:** Canonical identity and deterministic resolution (ERG) (ERG-001A, 08a2f98).

**Key outputs:** package.json

---

### KNOWLEDGE-003 — ADR-020 canonical knowledge identity; docs aligned with the ownership split

**Date:** 2026-12-23
**Status:** COMPLETED
**Capsule:** `.monolith/memory/working/phases/phase-2/stories/story-knowledge-003.md`

**Summary:** ADR-020 canonical knowledge identity; docs aligned with the ownership split (KNOWLEDGE-003, 98e8ca7).

**Key outputs:** .monolith/adr/.gitkeep

---

### KA-001 — Independent knowledge attribution via registered ideas

**Date:** 2026-12-23
**Status:** COMPLETED
**Capsule:** `.monolith/memory/working/phases/phase-2/stories/story-ka-001.md`

**Summary:** Independent knowledge attribution via registered ideas (KA-001, 8f55f69, 9fe2bbb, 63decc3, f25f23d).

**Key outputs:** docs/adr/ADR-023-independent-knowledge-attribution.md

---

## Phase 8 — Evidence & Deterministic Finalization

### ACCOUNT-001 — Autonomous accountability: evidence store, handover check, recovery packet

**Date:** 2026-12-23
**Status:** COMPLETED
**Capsule:** `.monolith/memory/working/phases/phase-8/stories/story-account-001-autonomous-accountability.md`

**Summary:** Added evidence store, handover check and recovery packet (ACCOUNT-001, Mission MIS-0002).

**Key outputs:** src/handover/

---

### DOCSYNC-001 — Deterministic story finalization (monolith finalize plan / apply)

**Date:** 2026-12-23
**Status:** COMPLETED
**Capsule:** `.monolith/memory/working/phases/phase-8/stories/story-docsync-001.md`

**Summary:** Deterministic story finalization (monolith finalize plan / apply) (DOCSYNC-001, f528c2e).

**Key outputs:** .monolith/skills/finalize-story/SKILL.md

---

### FIN-001 — Formatter-stable capsule and format-equivalent re-finalization

**Date:** 2026-12-23
**Status:** COMPLETED
**Capsule:** `.monolith/memory/working/phases/phase-8/stories/story-fin-001.md`

**Summary:** Formatter-stable capsule and format-equivalent re-finalization (FIN-001, cfebeb3).

**Key outputs:** docs/reference/cli.md

---

### FIN-002 — State consistency report after finalization

**Date:** 2026-12-23
**Status:** COMPLETED
**Capsule:** `.monolith/memory/working/phases/phase-8/stories/story-fin-002.md`

**Summary:** State consistency report after finalization (FIN-002, 1e1c5e5).

**Key outputs:** docs/reference/cli.md

---

### FIN-003 — Compare capsule frontmatter by decoded value

**Date:** 2026-12-23
**Status:** COMPLETED
**Capsule:** `.monolith/memory/working/phases/phase-8/stories/story-fin-003.md`

**Summary:** Compare capsule frontmatter by decoded value (FIN-003, d6f5024).

**Key outputs:** docs/reference/cli.md

---

### DOGFOOD-005 — Update verdict fix from dogfooding

**Date:** 2026-12-23
**Status:** COMPLETED
**Capsule:** `.monolith/memory/working/phases/phase-8/stories/story-dogfood-005.md`

**Summary:** Update verdict fix from dogfooding (DOGFOOD-005, b4cba9d).

**Key outputs:** docs/reference/cli.md

---

## Phase 9 — MCP, Agent Communication & Project Observer

### AGENT-COMM-001A — Agent Transport: versioned reports and review feedback

**Date:** 2026-12-23
**Status:** COMPLETED
**Capsule:** `.monolith/memory/working/phases/phase-9/stories/story-agent-comm-001a-reports-and-review.md`

**Summary:** Added versioned reports and review feedback (AGENT-COMM-001A, merge 87e98c2).

**Key outputs:** src/transport/

---

### AGENT-COMM-001B — Agent Transport: opt-in asyncRewake waiter

**Date:** 2026-12-23
**Status:** COMPLETED
**Capsule:** `.monolith/memory/working/phases/phase-9/stories/story-agent-comm-001b-async-rewake.md`

**Summary:** Added opt-in asyncRewake waiter (AGENT-COMM-001B, merge cf87831).

**Key outputs:** src/transport/wake.ts

---

### TRANSPORT-ACCEPT-001 — Close the Durable Task when a report is accepted

**Date:** 2026-12-23
**Status:** COMPLETED
**Capsule:** `.monolith/memory/working/phases/phase-9/stories/story-transport-accept-001-close-on-accept.md`

**Summary:** Closed the Durable Task on accepted review (TRANSPORT-ACCEPT-001, merge cf0f087).

**Key outputs:** src/transport/service.ts

---

### MONOLITH-SELF-001 — Read-only project self-inspection MCP tools

**Date:** 2026-12-23
**Status:** COMPLETED
**Capsule:** `.monolith/memory/working/phases/phase-9/stories/story-monolith-self-001.md`

**Summary:** Read-only project self-inspection MCP tools (MONOLITH-SELF-001, 85e3f2f, 3df630f).

**Key outputs:** src/transport/cli.ts

---

## Phase 3 — Security & Trust Boundaries

### SEC-001A — Contain monolithRoot via a single shared resolver

**Date:** 2026-12-23
**Status:** COMPLETED
**Capsule:** `.monolith/memory/working/phases/phase-3/stories/story-sec-001a.md`

**Summary:** Contain monolithRoot via a single shared resolver (SEC-001A, 33bc29c, fcd6481).

**Key outputs:** .monolith/memory/long-term/tech-debt.md

---

### SEC-002 — Static project validation (no import() of project code)

**Date:** 2026-12-23
**Status:** COMPLETED
**Capsule:** `.monolith/memory/working/phases/phase-3/stories/story-sec-002.md`

**Summary:** Static project validation (no import() of project code) (SEC-002, a83ba60, aa79bbf).

**Key outputs:** .monolith/context/maps/project-map.md

---

### SEC-001B.1 — Bounded and safe file reads

**Date:** 2026-12-23
**Status:** COMPLETED
**Capsule:** `.monolith/memory/working/phases/phase-3/stories/story-sec-001b-1.md`

**Summary:** Bounded and safe file reads (SEC-001B.1, f883ff3, d006562).

**Key outputs:** .monolith/memory/long-term/tech-debt.md

---

### SEC-001B.2 — Safe writes with an explicit write scope

**Date:** 2026-12-23
**Status:** COMPLETED
**Capsule:** `.monolith/memory/working/phases/phase-3/stories/story-sec-001b-2.md`

**Summary:** Safe writes with an explicit write scope (SEC-001B.2, 4bc7b9d).

**Key outputs:** .monolith/memory/long-term/decisions.md

---

### SEC-001B.1-R — Unified safe read contract

**Date:** 2026-12-23
**Status:** COMPLETED
**Capsule:** `.monolith/memory/working/phases/phase-3/stories/story-sec-001b-1-r.md`

**Summary:** Unified safe read contract (SEC-001B.1-R, 5785337, c3a428b).

**Key outputs:** .monolith/memory/long-term/tech-debt.md

---

### LOCK-FIX-002 — Lock hardening and acquireLock option validation

**Date:** 2026-12-23
**Status:** COMPLETED
**Capsule:** `.monolith/memory/working/phases/phase-3/stories/story-lock-fix-002.md`

**Summary:** Lock hardening and acquireLock option validation (LOCK-FIX-002, da885f3, 77b6890, 2529964).

**Key outputs:** AGENTS.md

---

## Phase 5 — Context Awareness & Project Recovery

### DISCOVERY-001B-1 — Safe traversal

**Date:** 2026-12-23
**Status:** COMPLETED
**Capsule:** `.monolith/memory/working/phases/phase-5/stories/story-discovery-001b-1.md`

**Summary:** Safe traversal (DISCOVERY-001B-1, 99ed44c).

**Key outputs:** src/discovery/index.ts

---

### DISCOVERY-001B-2 — Deterministic fact extraction

**Date:** 2026-12-23
**Status:** COMPLETED
**Capsule:** `.monolith/memory/working/phases/phase-5/stories/story-discovery-001b-2.md`

**Summary:** Deterministic fact extraction (DISCOVERY-001B-2, 2857a25).

**Key outputs:** src/discovery/contracts.ts

---

### DISCOVERY-001B-2D — Documentation analyzer

**Date:** 2026-12-23
**Status:** COMPLETED
**Capsule:** `.monolith/memory/working/phases/phase-5/stories/story-discovery-001b-2d.md`

**Summary:** Documentation analyzer (DISCOVERY-001B-2D, c04dff3).

**Key outputs:** src/discovery/docs.test.ts

---

### DISCOVERY-001B-3 — Project map renderer

**Date:** 2026-12-23
**Status:** COMPLETED
**Capsule:** `.monolith/memory/working/phases/phase-5/stories/story-discovery-001b-3.md`

**Summary:** Project map renderer (DISCOVERY-001B-3, a4a41b8).

**Key outputs:** src/discovery/index.ts

---

### SPEC-001A — Conversational project discovery slice and first-contact hook

**Date:** 2026-12-23
**Status:** COMPLETED
**Capsule:** `.monolith/memory/working/phases/phase-5/stories/story-spec-001a.md`

**Summary:** Conversational project discovery slice and first-contact hook (SPEC-001A, 5541c12, ce92f02, 394204d).

**Key outputs:** AGENTS.md

---

## Phase 6 — Mission Control & Visualization

### UI-001A — Mission Control dashboard skeleton

**Date:** 2026-12-23
**Status:** COMPLETED
**Capsule:** `.monolith/memory/working/phases/phase-6/stories/story-ui-001a.md`

**Summary:** Mission Control dashboard skeleton (UI-001A, da612a4).

**Key outputs:** package.json

---

### UI-001B.1 — Typed read model

**Date:** 2026-12-23
**Status:** COMPLETED
**Capsule:** `.monolith/memory/working/phases/phase-6/stories/story-ui-001b-1.md`

**Summary:** Typed read model (UI-001B.1, c99fa70).

**Key outputs:** src/readmodel/dashboard.test.ts

---

### UI-001B.2 — Read-only loopback HTTP API

**Date:** 2026-12-23
**Status:** COMPLETED
**Capsule:** `.monolith/memory/working/phases/phase-6/stories/story-ui-001b-2.md`

**Summary:** Read-only loopback HTTP API (UI-001B.2, 34eb93d).

**Key outputs:** src/http/index.ts

---

### UI-001B.3 — Mission Control live data (GET /api/dashboard)

**Date:** 2026-12-23
**Status:** COMPLETED
**Capsule:** `.monolith/memory/working/phases/phase-6/stories/story-ui-001b-3.md`

**Summary:** Mission Control live data (GET /api/dashboard) (UI-001B.3, a7c81a5).

**Key outputs:** package.json

---

## Phase 7 — Managed Execution & Governance

### GOV-EVOLUTION-BETA2 — Governance evolution: format docs and templates, honest diagnostics, governance check, opt-in hooks

**Date:** 2026-12-23
**Status:** COMPLETED
**Capsule:** `.monolith/memory/working/phases/phase-7/stories/story-gov-evolution-beta2.md`

**Summary:** Governance evolution: format docs and templates, honest diagnostics, governance check, opt-in hooks (GOV-EVOLUTION-BETA2, 3cddd2d, 0d10251, 183d9d7, 5f37730).

**Key outputs:** .monolith/context/templates/adr-template.md

---

## Phase 11 — Public Beta & Product Maturity

### RELEASE-001 — First alpha release integration (0.1.0-alpha.0)

**Date:** 2026-12-23
**Status:** COMPLETED
**Capsule:** `.monolith/memory/working/phases/phase-11/stories/story-release-001.md`

**Summary:** First alpha release integration (0.1.0-alpha.0) (RELEASE-001, 47e44f0).

**Key outputs:** .monolith/context/maps/project-map.md

---

### DIST-002 — Alpha packaging

**Date:** 2026-12-23
**Status:** COMPLETED
**Capsule:** `.monolith/memory/working/phases/phase-11/stories/story-dist-002.md`

**Summary:** Alpha packaging (DIST-002, fb0ef14).

**Key outputs:** .monolith/context/maps/project-map.md

---

### DX-UPDATE-001 — Full instance updater (monolith update)

**Date:** 2026-12-23
**Status:** COMPLETED
**Capsule:** `.monolith/memory/working/phases/phase-11/stories/story-dx-update-001.md`

**Summary:** Full instance updater (monolith update) (DX-UPDATE-001, 462caf5).

**Key outputs:** docs/reference/cli.md

---

### CLI-UX-001 — Semantic terminal colour and Mission Control launch block

**Date:** 2026-12-23
**Status:** COMPLETED
**Capsule:** `.monolith/memory/working/phases/phase-11/stories/story-cli-ux-001.md`

**Summary:** Semantic terminal colour and Mission Control launch block (CLI-UX-001, 077bc36).

**Key outputs:** src/brief/cli.ts

---

### BETA-001 — Structured update/validate/reconcile output; version 0.2.0-beta.1

**Date:** 2026-12-23
**Status:** COMPLETED
**Capsule:** `.monolith/memory/working/phases/phase-11/stories/story-beta-001.md`

**Summary:** Structured update/validate/reconcile output; version 0.2.0-beta.1 (BETA-001, 2ae5568).

**Key outputs:** AGENTS.md

---

### BETA-020 — Interactive Mission Control & Project Universe

**Date:** 2026-12-23
**Status:** COMPLETED
**Capsule:** `.monolith/memory/working/phases/phase-11/stories/interactive-mission-control.md`

**Summary:** Mission Control and the release line up to 0.2.0-beta.7, prepared and accepted against its checklist; publication is pending the owner.

**Key outputs:** ui/, docs/release/0.2.0-beta.7.md, docs/release/0.2.0-beta.7-acceptance.md, CHANGELOG.md

---
