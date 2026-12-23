---
type: memory
id: memory-long-term-execution-history
category: long-term
authority: authoritative
append_only: true
---

# Execution History

Append-only log of completed story finalizations.

Each entry is written by the finalize-story skill at story completion.

---

## History

<!-- Entries are appended here. Do not edit or delete existing entries. -->
<!-- Format: ## STORY X.Y — Story Name (YYYY-MM-DD) -->

## STORY 1.1 — Cognitive Core Foundation + Webway Dogfood v0 (2026-06-26)

**Phase:** 1 — Cognitive Core & First Evidence
**Decision:** Cognitive Core and Engineering Gate established as conceptual layers (ADR-002, ADR-003). H8 refined. Story Lifecycle formalized from dogfood finding. v0 officially closed.
**Build:** PASS — 13/13 tests, tsc clean.
**Capsule:** `.monolith/memory/working/phases/phase-1/stories/story-1.1-cognitive-core-and-dogfood-v0.md`

---

## STORY 1.3 — Scriptorium, Explicit Relationship Graph, and Canonical Identity Resolution (2026-06-28)

**Phase:** 1 — Cognitive Core & First Evidence
**Decision:** Explicit-only identity resolution in the ERG — aliases registered from frontmatter `id:` and `title:` only, no fuzzy matching (ADR-007). Graph pipeline validated on MONOLITH corpus: 481 real nodes, 0 synthesized, 32 edges, 100% real-to-real.
**Build:** PASS — 151/151 tests (webway: 13, scriptorium: 75, graph: 63), typecheck clean.
**Capsule:** `.monolith/memory/working/phases/phase-1/stories/story-1.3-scriptorium-erg-canonical-identity.md`

---

## COORDINATORIUM-001 — Tactical Coordinatorium: Mission Lifecycle MVP (2026-10-21)

**Phase:** 1 — Cognitive Core & First Evidence
**Decision:** First vertical slice of Coordinatorium — deterministic, file-based State Keeper (`.monolith/state.json`, cross-process lock + atomic temp-file+rename write, no lost updates) and `monolith mission start|list|show|finish` CLI (ADR-008). Three same-day hardening passes: (1) stale-lock recovery made liveness-only, no age fallback, after a live owner was found preemptable purely by elapsed time; (2) recovery of a specific stale lock serialized by a dedicated `<lockPath>.recovery` mutex, after "re-read then delete" was found non-atomic across two forked processes; (3) lock *creation* itself made safe via a staging file + atomic hard-link publish (`createAndPublish`, `LockCreationError`), after a write failure/short write was found able to leave an empty/partial canonical lock behind. Strategic Coordinatorium remains schema-reserved only; mission registration is not runtime-enforced.
**Build:** PASS — 186/186 tests (scriptorium 75, graph 63, coordinatorium 48 — state-keeper 13, mission+CLI 17, lock 15, init regression 3 — unchanged modules unaffected), typecheck clean, build clean.
**Capsule:** `.monolith/memory/working/phases/phase-1/stories/story-coordinatorium-001-tactical-mission-lifecycle.md`

---

## COORDINATORIUM-002 — Mission Checkpoints (2026-10-21)

**Phase:** 1 — Cognitive Core & First Evidence
**Decision:** Durable, append-only Mission Checkpoints added as a sibling `tactical.checkpoints` map (not nested in `Mission`), gated on the target mission being `in_progress`, serialized through the existing `mutateState()` lock — no new lock/mutex/daemon. `state.json` schemaVersion bumped to 2 (same-day compatibility fix) with an explicit, verified v1→v2 in-memory migration on read and loud rejection by a pre-002 binary against a v2 file, after an independent review found the original cut (schemaVersion left at 1) would let an old binary silently drop checkpoints. ADR-008 amended with two dated addenda rather than a new ADR. This same finalization pass closed an Init Safety gap: `createEmptyDirs()` could silently truncate a pre-existing `.gitkeep` — the 10 affected paths are now covered by the shared `planScaffoldConflicts()` preflight (`GITKEEP_DIRS` single source of truth), same no-overwrite contract as every other tracked file, `--yes` included. Documentation (README.md, AGENTS.md, CLAUDE.md, package.json, docs/architecture/toolkit-pipeline.md, the three scaffold instruction templates) was synchronized, removing a stale "Cognitive Operating System" framing superseded 2026-10-21 by the toolkit mission (MANIFESTO.md). `finalize-story` skill amended with a mandatory Documentation Synchronization step (5.5).
**Build:** PASS — 252/252 tests (scriptorium 75, graph 63, coordinatorium/checkpoint 40, coordinatorium/state-keeper 21, init/init-safety 12, coordinatorium/mission 17, init/init 3, cli/init-args 6, coordinatorium/lock 15 — `lock.test.ts` run 5× consecutively, no flakes), typecheck clean, build clean.
**Capsule:** `.monolith/memory/working/phases/phase-1/stories/story-coordinatorium-002-mission-checkpoints.md`

---

## CONTEXT-001A — MONOLITH Context Gateway: `monolith brief` (2026-10-22)

**Phase:** 1 — Cognitive Core & First Evidence
**Decision:** Read-only, deterministic, character-budgeted `monolith brief` over a collect → model → render pipeline that reads `state.json` once, never writes, and reports `Completeness` honestly; `brief` supplements (does not replace) the Boot Sequence. `contextGateway.adrDirs` added as the minimal config extension. SEC-001 (`monolithRoot` trust boundary) registered OPEN, behavior unchanged.
**Build:** PASS — 374/374 tests (scriptorium 75, graph 63, coordinatorium 93, brief 122, init 15, cli 6), typecheck clean, build clean, tracked dist current.
**Capsule:** `.monolith/memory/working/phases/phase-1/stories/story-context-001a-monolith-brief.md`

---

## SELF-AWARENESS-001 — Project State Freshness in `monolith brief` (2026-12-23)

**Phase:** 2 — Mission Lifecycle & Engineering Memory
**Decision:** Retroactive finalization, pending owner approval of the campaign digest. Functional acceptance by the owner is quoted in roadmap-index.md and HANDOFF.md at commit 49ac866 (2026-10-27): "owner functional acceptance confirmed (date not recorded)".
**Build:** No per-Story build run; project-wide Evidence is cited in the manifest
**Capsule:** `.monolith/memory/working/phases/phase-2/stories/story-self-awareness-001-state-freshness.md`

---

## SELF-AWARENESS-002 — State Reconciliation Report: `monolith brief --reconcile` (2026-12-23)

**Phase:** 2 — Mission Lifecycle & Engineering Memory
**Decision:** Retroactive finalization, pending owner approval of the campaign digest. Functional acceptance by the owner is quoted in roadmap-index.md and HANDOFF.md at commit 49ac866 (2026-10-27): "owner functional acceptance confirmed (date not recorded)".
**Build:** No per-Story build run; project-wide Evidence is cited in the manifest
**Capsule:** `.monolith/memory/working/phases/phase-2/stories/story-self-awareness-002-state-reconciliation.md`

---

## ACCOUNT-001 — Autonomous accountability: evidence store, handover check, recovery packet (2026-12-23)

**Phase:** 8 — Evidence & Deterministic Finalization
**Decision:** Retroactive finalization, pending owner approval of the campaign digest; no earlier owner acceptance record exists.
**Build:** No per-Story build run; project-wide Evidence is cited in the manifest
**Capsule:** `.monolith/memory/working/phases/phase-8/stories/story-account-001-autonomous-accountability.md`

---

## AGENT-COMM-001A — Agent Transport: versioned reports and review feedback (2026-12-23)

**Phase:** 9 — MCP, Agent Communication & Project Observer
**Decision:** Retroactive finalization, pending owner approval of the campaign digest; no earlier owner acceptance record exists.
**Build:** No per-Story build run; project-wide Evidence is cited in the manifest
**Capsule:** `.monolith/memory/working/phases/phase-9/stories/story-agent-comm-001a-reports-and-review.md`

---

## AGENT-COMM-001B — Agent Transport: opt-in asyncRewake waiter (2026-12-23)

**Phase:** 9 — MCP, Agent Communication & Project Observer
**Decision:** Retroactive finalization, pending owner approval of the campaign digest; no earlier owner acceptance record exists.
**Build:** No per-Story build run; project-wide Evidence is cited in the manifest
**Capsule:** `.monolith/memory/working/phases/phase-9/stories/story-agent-comm-001b-async-rewake.md`

---

## TRANSPORT-ACCEPT-001 — Close the Durable Task when a report is accepted (2026-12-23)

**Phase:** 9 — MCP, Agent Communication & Project Observer
**Decision:** Retroactive finalization; the design decision was the owner's (tech-debt.md).
**Build:** No per-Story build run; project-wide Evidence is cited in the manifest
**Capsule:** `.monolith/memory/working/phases/phase-9/stories/story-transport-accept-001-close-on-accept.md`

---

## ERG-001A — Canonical identity and deterministic resolution (ERG) (2026-12-23)

**Phase:** 2 — Mission Lifecycle & Engineering Memory
**Decision:** Retroactive finalization, pending owner approval of the campaign digest. No owner acceptance of this implementation is documented before this campaign.
**Build:** No per-Story build run; project-wide Evidence is cited in the manifest
**Capsule:** `.monolith/memory/working/phases/phase-2/stories/story-erg-001a.md`

---

## KNOWLEDGE-003 — ADR-020 canonical knowledge identity; docs aligned with the ownership split (2026-12-23)

**Phase:** 2 — Mission Lifecycle & Engineering Memory
**Decision:** Retroactive finalization, pending owner approval of the campaign digest. No owner acceptance of this implementation is documented before this campaign.
**Build:** No per-Story build run; project-wide Evidence is cited in the manifest
**Capsule:** `.monolith/memory/working/phases/phase-2/stories/story-knowledge-003.md`

---

## KA-001 — Independent knowledge attribution via registered ideas (2026-12-23)

**Phase:** 2 — Mission Lifecycle & Engineering Memory
**Decision:** Retroactive finalization, pending owner approval of the campaign digest. No owner acceptance of this implementation is documented before this campaign.
**Build:** No per-Story build run; project-wide Evidence is cited in the manifest
**Capsule:** `.monolith/memory/working/phases/phase-2/stories/story-ka-001.md`

---

## SEC-001A — Contain monolithRoot via a single shared resolver (2026-12-23)

**Phase:** 3 — Security & Trust Boundaries
**Decision:** Retroactive finalization, pending owner approval of the campaign digest. No owner acceptance of this implementation is documented before this campaign.
**Build:** No per-Story build run; project-wide Evidence is cited in the manifest
**Capsule:** `.monolith/memory/working/phases/phase-3/stories/story-sec-001a.md`

---

## SEC-002 — Static project validation (no import() of project code) (2026-12-23)

**Phase:** 3 — Security & Trust Boundaries
**Decision:** Retroactive finalization, pending owner approval of the campaign digest. No owner acceptance of this implementation is documented before this campaign.
**Build:** No per-Story build run; project-wide Evidence is cited in the manifest
**Capsule:** `.monolith/memory/working/phases/phase-3/stories/story-sec-002.md`

---

## SEC-001B.1 — Bounded and safe file reads (2026-12-23)

**Phase:** 3 — Security & Trust Boundaries
**Decision:** Retroactive finalization, pending owner approval of the campaign digest. No owner acceptance of this implementation is documented before this campaign.
**Build:** No per-Story build run; project-wide Evidence is cited in the manifest
**Capsule:** `.monolith/memory/working/phases/phase-3/stories/story-sec-001b-1.md`

---

## SEC-001B.2 — Safe writes with an explicit write scope (2026-12-23)

**Phase:** 3 — Security & Trust Boundaries
**Decision:** Retroactive finalization, pending owner approval of the campaign digest. No owner acceptance of this implementation is documented before this campaign.
**Build:** No per-Story build run; project-wide Evidence is cited in the manifest
**Capsule:** `.monolith/memory/working/phases/phase-3/stories/story-sec-001b-2.md`

---

## SEC-001B.1-R — Unified safe read contract (2026-12-23)

**Phase:** 3 — Security & Trust Boundaries
**Decision:** Retroactive finalization, pending owner approval of the campaign digest. No owner acceptance of this implementation is documented before this campaign.
**Build:** No per-Story build run; project-wide Evidence is cited in the manifest
**Capsule:** `.monolith/memory/working/phases/phase-3/stories/story-sec-001b-1-r.md`

---

## LOCK-FIX-002 — Lock hardening and acquireLock option validation (2026-12-23)

**Phase:** 3 — Security & Trust Boundaries
**Decision:** Retroactive finalization, pending owner approval of the campaign digest. No owner acceptance of this implementation is documented before this campaign.
**Build:** No per-Story build run; project-wide Evidence is cited in the manifest
**Capsule:** `.monolith/memory/working/phases/phase-3/stories/story-lock-fix-002.md`

---

## DISCOVERY-001B-1 — Safe traversal (2026-12-23)

**Phase:** 5 — Context Awareness & Project Recovery
**Decision:** Retroactive finalization, pending owner approval of the campaign digest. No owner acceptance of this implementation is documented before this campaign.
**Build:** No per-Story build run; project-wide Evidence is cited in the manifest
**Capsule:** `.monolith/memory/working/phases/phase-5/stories/story-discovery-001b-1.md`

---

## DISCOVERY-001B-2 — Deterministic fact extraction (2026-12-23)

**Phase:** 5 — Context Awareness & Project Recovery
**Decision:** Retroactive finalization, pending owner approval of the campaign digest. No owner acceptance of this implementation is documented before this campaign.
**Build:** No per-Story build run; project-wide Evidence is cited in the manifest
**Capsule:** `.monolith/memory/working/phases/phase-5/stories/story-discovery-001b-2.md`

---

## DISCOVERY-001B-2D — Documentation analyzer (2026-12-23)

**Phase:** 5 — Context Awareness & Project Recovery
**Decision:** Retroactive finalization, pending owner approval of the campaign digest. No owner acceptance of this implementation is documented before this campaign.
**Build:** No per-Story build run; project-wide Evidence is cited in the manifest
**Capsule:** `.monolith/memory/working/phases/phase-5/stories/story-discovery-001b-2d.md`

---

## DISCOVERY-001B-3 — Project map renderer (2026-12-23)

**Phase:** 5 — Context Awareness & Project Recovery
**Decision:** Retroactive finalization, pending owner approval of the campaign digest. No owner acceptance of this implementation is documented before this campaign.
**Build:** No per-Story build run; project-wide Evidence is cited in the manifest
**Capsule:** `.monolith/memory/working/phases/phase-5/stories/story-discovery-001b-3.md`

---

## SPEC-001A — Conversational project discovery slice and first-contact hook (2026-12-23)

**Phase:** 5 — Context Awareness & Project Recovery
**Decision:** Retroactive finalization, pending owner approval of the campaign digest. No owner acceptance of this implementation is documented before this campaign.
**Build:** No per-Story build run; project-wide Evidence is cited in the manifest
**Capsule:** `.monolith/memory/working/phases/phase-5/stories/story-spec-001a.md`

---

## UI-001A — Mission Control dashboard skeleton (2026-12-23)

**Phase:** 6 — Mission Control & Visualization
**Decision:** Retroactive finalization, pending owner approval of the campaign digest. No owner acceptance of this implementation is documented before this campaign.
**Build:** No per-Story build run; project-wide Evidence is cited in the manifest
**Capsule:** `.monolith/memory/working/phases/phase-6/stories/story-ui-001a.md`

---

## UI-001B.1 — Typed read model (2026-12-23)

**Phase:** 6 — Mission Control & Visualization
**Decision:** Retroactive finalization, pending owner approval of the campaign digest. No owner acceptance of this implementation is documented before this campaign.
**Build:** No per-Story build run; project-wide Evidence is cited in the manifest
**Capsule:** `.monolith/memory/working/phases/phase-6/stories/story-ui-001b-1.md`

---

## UI-001B.2 — Read-only loopback HTTP API (2026-12-23)

**Phase:** 6 — Mission Control & Visualization
**Decision:** Retroactive finalization, pending owner approval of the campaign digest. No owner acceptance of this implementation is documented before this campaign.
**Build:** No per-Story build run; project-wide Evidence is cited in the manifest
**Capsule:** `.monolith/memory/working/phases/phase-6/stories/story-ui-001b-2.md`

---

## UI-001B.3 — Mission Control live data (GET /api/dashboard) (2026-12-23)

**Phase:** 6 — Mission Control & Visualization
**Decision:** Retroactive finalization, pending owner approval of the campaign digest. No owner acceptance of this implementation is documented before this campaign.
**Build:** No per-Story build run; project-wide Evidence is cited in the manifest
**Capsule:** `.monolith/memory/working/phases/phase-6/stories/story-ui-001b-3.md`

---

## GOV-EVOLUTION-BETA2 — Governance evolution: format docs and templates, honest diagnostics, governance check, opt-in hooks (2026-12-23)

**Phase:** 7 — Managed Execution & Governance
**Decision:** Retroactive finalization, pending owner approval of the campaign digest. No owner acceptance of this implementation is documented before this campaign.
**Build:** No per-Story build run; project-wide Evidence is cited in the manifest
**Capsule:** `.monolith/memory/working/phases/phase-7/stories/story-gov-evolution-beta2.md`

---

## DOCSYNC-001 — Deterministic story finalization (monolith finalize plan / apply) (2026-12-23)

**Phase:** 8 — Evidence & Deterministic Finalization
**Decision:** Retroactive finalization, pending owner approval of the campaign digest. No owner acceptance of this implementation is documented before this campaign.
**Build:** No per-Story build run; project-wide Evidence is cited in the manifest
**Capsule:** `.monolith/memory/working/phases/phase-8/stories/story-docsync-001.md`

---

## FIN-001 — Formatter-stable capsule and format-equivalent re-finalization (2026-12-23)

**Phase:** 8 — Evidence & Deterministic Finalization
**Decision:** Retroactive finalization, pending owner approval of the campaign digest. No owner acceptance of this implementation is documented before this campaign.
**Build:** No per-Story build run; project-wide Evidence is cited in the manifest
**Capsule:** `.monolith/memory/working/phases/phase-8/stories/story-fin-001.md`

---

## FIN-002 — State consistency report after finalization (2026-12-23)

**Phase:** 8 — Evidence & Deterministic Finalization
**Decision:** Retroactive finalization, pending owner approval of the campaign digest. No owner acceptance of this implementation is documented before this campaign.
**Build:** No per-Story build run; project-wide Evidence is cited in the manifest
**Capsule:** `.monolith/memory/working/phases/phase-8/stories/story-fin-002.md`

---

## FIN-003 — Compare capsule frontmatter by decoded value (2026-12-23)

**Phase:** 8 — Evidence & Deterministic Finalization
**Decision:** Retroactive finalization, pending owner approval of the campaign digest. No owner acceptance of this implementation is documented before this campaign.
**Build:** No per-Story build run; project-wide Evidence is cited in the manifest
**Capsule:** `.monolith/memory/working/phases/phase-8/stories/story-fin-003.md`

---

## DOGFOOD-005 — Update verdict fix from dogfooding (2026-12-23)

**Phase:** 8 — Evidence & Deterministic Finalization
**Decision:** Retroactive finalization, pending owner approval of the campaign digest. No owner acceptance of this implementation is documented before this campaign.
**Build:** No per-Story build run; project-wide Evidence is cited in the manifest
**Capsule:** `.monolith/memory/working/phases/phase-8/stories/story-dogfood-005.md`

---

## MONOLITH-SELF-001 — Read-only project self-inspection MCP tools (2026-12-23)

**Phase:** 9 — MCP, Agent Communication & Project Observer
**Decision:** Retroactive finalization, pending owner approval of the campaign digest. No owner acceptance of this implementation is documented before this campaign.
**Build:** No per-Story build run; project-wide Evidence is cited in the manifest
**Capsule:** `.monolith/memory/working/phases/phase-9/stories/story-monolith-self-001.md`

---

## RELEASE-001 — First alpha release integration (0.1.0-alpha.0) (2026-12-23)

**Phase:** 11 — Public Beta & Product Maturity
**Decision:** Retroactive finalization, pending owner approval of the campaign digest. No owner acceptance of this implementation is documented before this campaign.
**Build:** No per-Story build run; project-wide Evidence is cited in the manifest
**Capsule:** `.monolith/memory/working/phases/phase-11/stories/story-release-001.md`

---

## DIST-002 — Alpha packaging (2026-12-23)

**Phase:** 11 — Public Beta & Product Maturity
**Decision:** Retroactive finalization, pending owner approval of the campaign digest. No owner acceptance of this implementation is documented before this campaign.
**Build:** No per-Story build run; project-wide Evidence is cited in the manifest
**Capsule:** `.monolith/memory/working/phases/phase-11/stories/story-dist-002.md`

---

## DX-UPDATE-001 — Full instance updater (monolith update) (2026-12-23)

**Phase:** 11 — Public Beta & Product Maturity
**Decision:** Retroactive finalization, pending owner approval of the campaign digest. No owner acceptance of this implementation is documented before this campaign.
**Build:** No per-Story build run; project-wide Evidence is cited in the manifest
**Capsule:** `.monolith/memory/working/phases/phase-11/stories/story-dx-update-001.md`

---

## CLI-UX-001 — Semantic terminal colour and Mission Control launch block (2026-12-23)

**Phase:** 11 — Public Beta & Product Maturity
**Decision:** Retroactive finalization, pending owner approval of the campaign digest. No owner acceptance of this implementation is documented before this campaign.
**Build:** No per-Story build run; project-wide Evidence is cited in the manifest
**Capsule:** `.monolith/memory/working/phases/phase-11/stories/story-cli-ux-001.md`

---

## BETA-001 — Structured update/validate/reconcile output; version 0.2.0-beta.1 (2026-12-23)

**Phase:** 11 — Public Beta & Product Maturity
**Decision:** Retroactive finalization, pending owner approval of the campaign digest. No owner acceptance of this implementation is documented before this campaign.
**Build:** No per-Story build run; project-wide Evidence is cited in the manifest
**Capsule:** `.monolith/memory/working/phases/phase-11/stories/story-beta-001.md`

---

## Campaign MEMORY-RECONSTRUCTION-001 — owner approval (2026-12-23)

The 36 entries above dated 2026-12-23 were generated from the manifest as approved. Where an entry says "pending owner
approval of the campaign digest", that was the state when the manifest was written; the owner then approved the 36 Stories
and digest `82957eaf6a17f40cba33a48ae8fb3a47399716f22c3f3b0cbc036bd25c1c0398` (DEC-2026-0006). The entries are kept unchanged.

---

## BETA-020 — Interactive Mission Control & Project Universe (2026-12-23)

**Phase:** 11 — Public Beta & Product Maturity
**Decision:** Finalized under the owner's conditional approval (DEC-2026-0008); publication stays with the owner.
**Build:** PASS
**Capsule:** `.monolith/memory/working/phases/phase-11/stories/interactive-mission-control.md`
