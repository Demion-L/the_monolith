---
type: meta
id: adr-index
authority: authoritative
---

# Architecture Decision Records

Catalog of architectural decisions made in the MONOLITH project. **This file is the only index of MONOLITH's ADRs.** All records are in this directory; MONOLITH has no other ADR directory (`monolith init` creates none).

ADRs answer one question: why was this architectural decision made?
They do not describe how the system works today — that is `docs/architecture/`.
MONOLITH has no research layer; research of Webway's program is owned by Webway.

---

## ADR Index

| ID      | Title                          | Status     | Research        | Date       |
| ------- | ------------------------------ | ---------- | --------------- | ---------- |
| [ADR-002](ADR-002-cognitive-core-foundation.md) | Cognitive Core Foundation — Cognitive Infrastructure (execution and integration); the Semantic Knowledge half is `webway:ADR-002`; scope narrowed 2026-10-28 | accepted | — | 2026-06-26 |
| [ADR-003](ADR-003-engineering-gate-foundation.md) | Engineering Gate Foundation | accepted | — | 2026-06-26 |
| [ADR-007](ADR-007-explicit-identity-resolution.md) | Explicit-Only Identity Resolution — superseded by ADR-020 | superseded | —            | 2026-06-28 |
| ADR-008 | Coordinatorium — Tactical Mission Lifecycle | accepted | — | 2026-10-21 |
| ADR-009 | monolithRoot Containment (SEC-001A) | accepted | — | 2026-10-22 |
| ADR-010 | Mission Control UI — Read-Only Local Interface over Core | accepted | — | 2026-10-22 |
| ADR-011 | Static `monolith validate` — No Execution of Project Code (SEC-002); ADR-010 is reserved for UI | accepted | — | 2026-10-22 |
| ADR-012 | Safe Writes and Explicit Write Scope (SEC-001B.2) | accepted | — | 2026-10-23 |
| ADR-013 | Filesystem Threat Model and Dynamic TOCTOU (SEC-001B.3) — documentation only; native layer deferred; pending independent architectural review | proposed | — | 2026-10-23 |
| ADR-014 | Unified Safe Read Contract (SEC-001B.1-R) — accepted as the implementation record of the merged read contract; basis of acceptance in the ADR itself; related to ADR-013 | accepted | — | 2026-10-23 |
| [ADR-015](ADR-015-lock-owner-identity-and-crash-recovery.md) | Lock Owner Identity & Crash Recovery (SEC-RECOVERY-001) — superseded by ADR-028; kept as history, LOCK-RELEASE-001 still open | superseded | — | 2026-10-23 |
| [ADR-016](ADR-016-bounded-state-and-checkpoint-history.md) | Bounded State & Checkpoint History (STATE-003) — implementation not authorized; G-LOCK passed 2026-12-24 | proposed | — | 2026-10-23 |
| [ADR-017](ADR-017-durable-execution-state.md) | Durable Execution State (DURABLE-001) — domain-neutral event log for long-running agentic tasks; implemented on branch `feat/durable-state-001`, not merged; pending owner review | proposed | — | 2026-10-24 |
| [ADR-018](ADR-018-durable-state-failure-model.md) | Durable State Mode A Failure Model and Missing-State Semantics (DURABLE-001) — failure model, fail-closed `MISSING`, compatibility; accepted 2026-10-26; partially supersedes ADR-017 §2.4a–§2.4c once ADR-017 is accepted (see ADR-018 "Соотношение с ADR-017") | accepted | — | 2026-10-26 |
| [ADR-019](ADR-019-persisted-prune-decision-register.md) | Persisted Prune Decision Register (DURABLE-001, Design A) — immutable per-attempt prepare/decision register; accepted 2026-10-26; implementation (FIX-004) not started | accepted | — | 2026-10-26 |
| [ADR-020](ADR-020-canonical-knowledge-identity.md) | Canonical Knowledge Identity and Deterministic Reference Resolution in the ERG (`KnowledgeObject`, `namespace:localId`, `{#ID}`, resolver, conflicts); supersedes ADR-007 | accepted | — | 2026-10-28 |
| [ADR-021](ADR-021-project-discovery-native-first-evidence-driven.md) | Project Discovery: Native-first Evidence-driven Architecture (DISCOVERY-001A, reviewed in DISCOVERY-001A-R) — create-only proposal, TM-C unsupported; accepted 2026-10-31; implementation by stories DISCOVERY-001B-1 … 001D | accepted | — | 2026-10-30 |
| [ADR-022](ADR-022-deterministic-story-finalization.md) | Deterministic Story Finalization (DOCSYNC-001) — plan/apply with digest approval, three-valued preconditions, roll-forward consistency | accepted | — | 2026-11-02 |
| [ADR-023](ADR-023-independent-knowledge-attribution.md) | Independent Knowledge Attribution (KA-001) — registered idea `paths`, judged in the commit's own tree | accepted | — | 2026-11-11 |
| [ADR-024](ADR-024-optional-language-analyzers.md) | Optional Language Analyzers — external contract for change-impact analyzers; not required by Review Gate v1; ADR-021 Q-8 stays open | deferred | — | 2026-12-09 |
| [ADR-025](ADR-025-independent-ai-review-protocol.md) | Independent AI Review Protocol — review content, identity claims, evidence binding, attestations (signatures not mandatory for v1) — revised per owner decision | proposed | — | 2026-12-09 |
| [ADR-026](ADR-026-review-gate.md) | Review Gate v1 — read-only advisory assessment of a Git change set; no enforcement authority; implementation not authorized; ADR-021 Git-subprocess conflict open | proposed | — | 2026-12-09 |
| [ADR-027](ADR-027-research-mission-outcome.md) | Research Mission outcome — optional `finding` (confirmed / refuted / inconclusive) on a completed Mission; interim rule documented, nothing implemented | proposed | — | 2026-12-15 |
| [ADR-029](ADR-029-retroactive-finalization-preserves-active-story.md) | Retroactive finalization that preserves the active Story — amendment of ADR-022, `expectedCurrentStory: {"preserve"}`; accepted by the owner and implemented 2026-12-23 | accepted | — | 2026-12-23 |
| [ADR-028](ADR-028-lock-v3-recovery.md) | State Lock v3 — reboot recovery, recovery-mutex reclaim, owner-authorized recovery, mixed versions; implemented in `main`; owner accepted D1–D4 on 2026-12-22; supersedes ADR-015 | accepted | — | 2026-12-22 |

**Lock foundation / bounded state:** ADR-015 is superseded by ADR-028 (accepted; amendment of 2026-12-23 approved by the owner). ADR-016 stays `proposed` and STATE-003 is not authorized; its gate G-LOCK passed on 2026-12-24 (DEC-2026-0010, ADR-016 §14.2).

**ADR-021 (implementation status, 2026-10-31):** ADR-021 is unchanged; this note only records how its stories were carried out.
- DISCOVERY-001B-1 (safe traversal): implemented and merged.
- DISCOVERY-001B-2: manifest analyzer implemented and merged (deterministic fact extraction, `src/discovery/facts.ts`); documentation analyzer **deferred to DISCOVERY-001B-2D** (status `DEFERRED`, owner decision). The "documentation analyzers" wording in "Implementation Boundaries" is therefore not yet fully carried out.
- DISCOVERY-001B-3: project map proposal generation; it does not implement a documentation analyzer.

**ADR-024 / 025 / 026 (owner decision 2026-12-09):** Review Gate is accepted as a future Core capability; ADR-024 is **deferred**, ADR-025 and ADR-026 are **revised** and stay `proposed` (the original drafts are not approved). v1 is a minimal read-only *advisory* Gate with no authority over commits, merges, Missions or `finalize`. The ADR-021 conflict (Git subprocess on an untrusted repository, Q-8) is **not resolved**: ADR-026 §6 holds a proposed amendment awaiting owner approval; ADR-021 itself is unchanged. The research and experiment branches were consolidated into ADR-026 and removed; the experimental code was not imported.

**ADR-021, Q-8 (research input, 2026-12-09):** ADR-021 is unchanged and **Q-8 stays open** — no owner decision on a TypeScript analyzer exists. This note only keeps the conclusions of the research DISCOVERY-TS-IMPACT-001/-002 (a read-only prototype, 56 tests, run on one real monorepo plus one demo stand), so the work is not repeated. Nothing below is an approved decision.
- *Finding:* a Git-snapshot import graph built with the TypeScript Compiler API, with workspace-package resolution (`exports`/`types`/`main`, dist→source mapping), gives file-level "potentially affected" chains with per-edge evidence. `runtimeImpact` is always `NOT_VERIFIED`: a verified dependency is not a verified runtime impact. On the control scenario it confirmed 10 consuming files through a barrel re-export; 0 false edges in 145 audited edges; measured cost: about 1 s / 150 MB for the control scenario and 6–8 s / 220 MB for a 30-commit MONOLITH history (machine under background load, ±20 %).
- *Verdict of the research:* **ITERATE, not integration-ready.** Blockers: post-review fixes not re-verified independently; sample of one project; file-level only (no symbol analysis); conflict with ADR-021 §1 ("no AST", "no subprocess", no new mandatory dependency — the prototype also needs a `git` subprocess, a second conflict not previously recorded). Known gaps: bundler aliases (`vite.config.ts` is executable code) are not read; `exports` conditions are fixed to `import`; `tsconfig` `include/exclude` are not checked; `.vue` handled only for script-block imports.
- *Options for the TypeScript dependency (analysis only):* A optional dependency (~23 MB when opted in, version drift); B separate analyzer package behind a read-only JSON contract (best isolation and version control, two release streams); C use the analyzed project's own TypeScript (rejected for untrusted repositories: loads code from the analyzed tree). The research *recommended* B; this is a recommendation, not a decision, and any option needs its own ADR revisiting "no AST" and "no subprocess".
- *Suggested minimal first scope, if the owner decides to proceed:* a read-only command taking two commits, workspace-aware import graph only, JSON output with evidence and `runtimeImpact: NOT_VERIFIED`, fail-closed limits; no Vue, no automatic entry points.
- *Provenance:* branch `discovery/ts-impact-001` (commits `83b3fc6`, `09c4839`, `6455d63`; reports `experiments/ts-impact-001/REPORT.md` and `REPORT-002.md`). The prototype, its tests and its raw run outputs were not carried into this repository and the branch was deleted after this consolidation; the commit ids are provenance only and are not guaranteed to stay reachable. `IDEA-004` (Mode C) refers to the same research by the name DISCOVERY-TS-IMPACT-001; that reference is not changed.

**ADR-001:** moved to Webway whole as `webway:ADR-001` (Cognitive Loop Architecture — part of Webway's epistemic architecture). The number is retired in MONOLITH, not reused. **ADR-002** was split: its Semantic Knowledge half is `webway:ADR-002`, the Cognitive Infrastructure half stays here as ADR-002 (see the record).

**ADR-004 … 006:** these numbers are not used in MONOLITH. The decisions belong to
Webway's cognitive-architecture research program and are owned there as
`webway:ADR-004`, `webway:ADR-005`, `webway:ADR-006`. The numbers are retired,
not reused, per the numbering rule below.

---

## ADR Statuses

| Status      | Meaning                                                        |
| ----------- | -------------------------------------------------------------- |
| `proposed`  | Decision drafted but not yet approved                          |
| `accepted`  | Decision made and in effect                                    |
| `superseded`| Decision replaced by a newer ADR (link to replacement)        |
| `deprecated`| Decision no longer applies; system has moved on               |

---

## ADR Template

```markdown
---
type: adr
id: ADR-XXX
title: Decision Title
status: proposed | accepted | superseded | deprecated
date: YYYY-MM-DD
research:
  - R-XXXX
superseded_by: ADR-XXX (if applicable)
---

## Context

Why this decision was needed. What problem it solves.

## Decision

What was decided. One clear statement.

## Rationale

Why this option was chosen over alternatives.

## Alternatives Considered

What else was evaluated and why it was rejected.

## Consequences

What changes as a result. What becomes easier. What becomes harder.

## References

Cross-references to research, architecture documents, and related ADRs.
```

---

## Notes on ADR-001 through ADR-003

**Update (2026-10-28, KNOWLEDGE-003):** the paragraph below describes where these records were on 2026-10-20. They are no longer in `.monolith/adr/` (that directory no longer exists): ADR-002 and ADR-003 are in this directory, ADR-001 moved to Webway as `webway:ADR-001`. The "ADR-011 or later" rule below is long past: ADR-007 … 021 are in use, ADR-001, 004 … 006 are retired, and the next free number is ADR-022.

**Correction (2026-10-20):** This section previously described ADR-001
through ADR-003 as "reserved" slots for retroactively documenting the
Kernel-Instance split, the file-based memory model, and deterministic
protocol enforcement. That was incorrect — those three IDs were already in
use by `.monolith/adr/ADR-001-cognitive-loop-architecture.md`,
`ADR-002-cognitive-core-foundation.md`, and
`ADR-003-engineering-gate-foundation.md` (all dated 2026-06-24/26, before
this `docs/adr/` index existed). The ADR index above now reflects that.

The three candidate decisions originally meant for this slot are still
undocumented and still worth writing up, but **must use new IDs (ADR-011 or
later)** — ADR-008 is taken by Coordinatorium's Tactical Mission
Lifecycle (2026-10-21), ADR-009 by monolithRoot Containment (2026-10-22) and ADR-010 by the Mission Control UI (2026-10-22) — to avoid colliding with the existing ADR-001/002/003:
- Kernel-Instance split (`templates/` vs operational instance)
- File-based, human-readable memory model
- Deterministic protocol enforcement (no LLM in the governance gate)

Writing those is a separate, future decision — not done as part of this
cleanup.
