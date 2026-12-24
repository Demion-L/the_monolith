---
type: context
id: roadmap-index
topology_role: root
authority: authoritative
---

# Roadmap Index

Navigable index of project phases and their status.

This document is the sole normative source of the active phase (`Active Phase:` in `## Current Focus`). `memory/working/active.md` holds the current story and working context and does not define the phase. Keep the story data in sync with `memory/working/active.md` and `memory/working/story-index.md`.

---

## How to read this roadmap (reconstructed 2026-12-20, updated through `a3e04c4` on 2026-12-23, MEMORY-RECONSTRUCTION-001 / STATE-DRIFT-001)

The phases below were **reconstructed from documented facts** (git history and merge commits, release tags and notes, ADR dates and
statuses, Missions and Evidence records, `tech-debt.md`, earlier versions of this file). Nothing here is an owner decision that was not
recorded before; where a fact is not recorded it says UNKNOWN.

- **Phases are themes, not a strict time line.** Themes overlap; the order is the order of the owner's preliminary architectural
  reference, checked against dates. The arrows Mission Control draws between phases are document order, **not dependencies**.
- **Only `memory/working/story-index.md` records finalized Stories** (42: 41 after campaign MEMORY-RECONSTRUCTION-001 of 2026-12-23, plus BETA-020 the same day; 5 earlier and 36 finalized retroactively; the finalization date is not the merge date). A Story is linked to a Phase by its
  position there. The tables below describe other work **descriptively**; a row in a table is not a registered Story.
- **Phase `Status` uses the existing four values and means one thing: delivery of the phase's own Goal.** `COMPLETE` = every
  deliverable named in the Goal is merged to `main`. `IN PROGRESS` = a deliverable named in the
  Goal is not built or not verified, or development in the phase is active (the `Basis` line of each phase says which). Neither is an acceptance and neither is a formal
  closure: formal closure is only a finalized Story in `story-index.md`, and acceptance is only what the State column cites. A phase is
  never marked active merely because its work still awaits finalization; that is shown per row ("merged · not finalized") and the
  active phase is named only in `## Current Focus`. (Revised 2026-12-20: in the first reconstruction `IN PROGRESS` also covered phases
  whose work was merged and only awaited formal closure; that overload is removed.)
- Finalized Stories of the first period (COORDINATORIUM-001/002, CONTEXT-001A) are filed under **Phase 1** in `story-index.md` and in
  their capsule paths. They are not re-filed (historical identifiers are preserved); thematically they belong to Phases 2 and 5, and
  those phases say so.

**Parser note:** a State cell that is a single bare uppercase word (`PLANNED`, `COMPLETED`) in a phase table is read by Mission Control as a phase-scoped planned row (`parseRoadmapRows`). State cells in this file are composite on purpose; keep them that way.

**State words** (never merged into one another; a merge is not an acceptance):

| Word | Meaning |
| ---- | ------- |
| PLANNED | Only intent or a backlog entry exists. |
| IMPLEMENTED | Code or documents exist on a branch. |
| MERGED | The commit is reachable from `main` (`git`). Says nothing about acceptance. |
| VERIFIED | An `OBSERVED` Evidence record ran the check (`monolith evidence`). Freshness is stated separately: almost all older records are `STALE` for today's `HEAD`; "verified then" is not "verified now". |
| OWNER-ACCEPTED | A document records an explicit owner acceptance or decision (cited). |
| FINALIZED | `monolith finalize apply` ran: capsule + `story-index.md` entry exist. `story-index.md` and the Phase 1 table below write this state as `COMPLETED` (its historical word); the two are the same fact. |

Dates are commit, merge or tag dates. `UNKNOWN` means the repository does not record it.

---

## Phases

### Phase 1 — Cognitive Core & First Evidence

**Status:** COMPLETE

**Goal:** Establish the core cognitive architecture (conceptual layers, governance, protocols), validate the knowledge-ingestion pipeline on MONOLITH's own corpus, and ship the first Mission lifecycle and Context Gateway slices. Period: 2026-06-21 … 2026-10-22.

**Basis:** All deliverables are finalized Stories.

| Story | Title | State | Date |
| ----- | ----- | ----- | ---- |
| 1.1 | Cognitive Core Foundation + Webway Dogfood v0 (ADR-002, ADR-003) | COMPLETED | 2026-06-26 |
| 1.3 | Scriptorium, ERG, and Canonical Identity Resolution (ADR-007, later superseded by ADR-020) | COMPLETED | 2026-06-28 |
| COORDINATORIUM-001 | Tactical Coordinatorium: Mission Lifecycle MVP (ADR-008) | COMPLETED | 2026-10-21 |
| COORDINATORIUM-002 | Mission Checkpoints (incl. Schema v2 migration, Init Safety `.gitkeep` closure) | COMPLETED | 2026-10-21 |
| CONTEXT-001A | MONOLITH Context Gateway: `monolith brief` | COMPLETED | 2026-10-22 |

Git shows the project's first commit on 2026-06-21 (`validate` prototype, Webway foundation), Stories 1.1 and 1.3 on 2026-06-26 and
2026-06-28, an audit and `init` instruction-file work on 2026-06-29, and the extraction of Webway into its own repository on
2026-10-20 (`b4fc586`). There is no commit between 2026-06-29 and 2026-10-20. Next-story placeholder `1.?` removed: it named no work.

---

### Phase 2 — Mission Lifecycle & Engineering Memory

**Status:** IN PROGRESS

**Goal:** Durable, deterministic engineering memory: Missions, Checkpoints, brief freshness and reconciliation, canonical knowledge routing, the Idea Store. Period: 2026-10-21 … ongoing. Finalized foundation (COORDINATORIUM-001/002, CONTEXT-001A) is filed under Phase 1.

**Basis:** Memory lifecycle work named in the Goal is not built (STATE-001, MEM-001); STATE-DRIFT-001 is mitigated, not solved; this reconstruction is active.

| Item | What git / documents show | State | Date | Evidence |
| ---- | ------------------------- | ----- | ---- | -------- |
| Init Safety | `createEmptyDirs()` `.gitkeep` truncation closed; part of the COORDINATORIUM-002 capsule | COMPLETED (inside COORDINATORIUM-002) | 2026-10-21 | merge `bcb5a64` |
| SELF-AWARENESS-001 | `monolith brief` Freshness | MERGED · OWNER-ACCEPTED (functional; date not recorded; source: roadmap-index.md and HANDOFF.md at commit `49ac866`) · FINALIZED 2026-12-23 (accepted with limitations) | 2026-10-27 | `8ea1ad2`, merge `fe6661a` |
| SELF-AWARENESS-002 | `monolith brief --reconcile` | MERGED · OWNER-ACCEPTED (functional; date not recorded; source: roadmap-index.md and HANDOFF.md at commit `49ac866`) · FINALIZED 2026-12-23 | 2026-10-27 | merge `cc822cf` |
| KNOWLEDGE-001, -002, -002B | Canonical knowledge routing; ownership alignment (Webway split); hypothesis migration | MERGED · not finalized · acceptance UNKNOWN | 2026-10-28 | merges `75f15ce`, `6aa5fdf` |
| ERG-001A | Canonical identity and deterministic resolution (supersedes ADR-007) | MERGED · FINALIZED 2026-12-23 (accepted with limitations) | 2026-10-28 | merge `08a2f98` |
| KNOWLEDGE-003 | ADR-020 canonical knowledge identity (`accepted`) | MERGED · FINALIZED 2026-12-23 (accepted with limitations) | 2026-10-29 | merge `98e8ca7` |
| IDEA-001A…F, IDEA-002A/B | Idea Store (`monolith idea`), `CAPTURE_IDEA` route, parked ideas in `brief` | MERGED · not finalized · acceptance UNKNOWN | 2026-10-30…31 | merges `88a3f57`, `24ff6f2`, `6bb4045` |
| KA-001 | Independent knowledge attribution (ADR-023 `accepted`) | MERGED · FINALIZED 2026-12-23 (accepted with limitations) | 2026-11-11 | `8f55f69`, review `9fe2bbb`, `63decc3`, `f25f23d` |
| STATE-001, MEM-001 | State retention & compaction; memory lifecycle | PLANNED (backlog, registration only; first step is an AUDIT) | 2026-10-22 | `tech-debt.md` |
| IDEA-001, IDEA-002 | Project History Bootstrap; Decision Lineage & Supersession Tracking | PLANNED (Idea Store, `inbox`); this reconstruction is a manual instance of IDEA-001 | 2026-10-30 | `monolith idea list` |

---

### Phase 3 — Security & Trust Boundaries

**Status:** IN PROGRESS

**Goal:** Contain `monolithRoot`, make reads and writes bounded and explicit, harden locks. Period: 2026-10-22 … 2026-11-15. Open: ADR-013 and ADR-016 are still `proposed` (owner decisions); ADR-015 is `superseded` by ADR-028 (`accepted` 2026-12-22).

**Basis:** A deliverable of the Goal is not built: SEC-001B.3 / TOCTOU hardening (ADR-013 `proposed`); ADR-016 is also `proposed`; ADR-015 was superseded by ADR-028 (2026-12-22). The rest of the Goal is merged. No development is active in this phase.

| Item | What git / documents show | State | Date | Evidence |
| ---- | ------------------------- | ----- | ---- | -------- |
| SEC-001A | `monolithRoot` containment (ADR-009 `accepted`) | MERGED · FINALIZED 2026-12-23 (accepted with limitations; G-LOCK not passed) | 2026-10-22 | `fcd6481` (in the ancestry of merge `4a58dae`) |
| SEC-002 | Static `validate`, no `import()` of project code (ADR-011 `accepted`) | MERGED · FINALIZED 2026-12-23 (accepted with limitations; G-LOCK not passed) | 2026-10-22 | merge `4a58dae` |
| SEC-001B.1 / SEC-001B.1-R | Bounded safe reads; unified read contract (ADR-014 `accepted`) | MERGED · FINALIZED 2026-12-23 (accepted with limitations; G-LOCK not passed) | 2026-10-23 | merges `d006562`, `c3a428b` |
| SEC-001B.2 | Safe writes, explicit write scope (ADR-012 `accepted`) | MERGED · FINALIZED 2026-12-23 (accepted with limitations; G-LOCK not passed) | 2026-10-23 | merge `4bc7b9d` |
| SEC-001B.3 | TOCTOU threat model (ADR-013) | DOCUMENTED only; ADR `proposed`; not implemented | 2026-10-23 | merge `8d67a4b` |
| LOCK-RELEASE-001, LOCK-FIX-001/002 | Lock hardening, `acquireLock` option validation (F-1) | MERGED · LOCK-FIX-002 FINALIZED 2026-12-23 (accepted with limitations), the rest of the row not finalized; ADR-015 superseded by ADR-028 (lock v3, `accepted` 2026-12-22); LOCK-RELEASE-001 open | 2026-10-23…28 | merge `2529964` |
| ADR-016 | Bounded state and checkpoint history | DOCUMENTED only; `proposed` | 2026-10-23 | `docs/adr/` |
| Alpha.4 security remediation | git-evidence parsing hardening (`378db3d`), attribution scope (A4-SEC-03/05), safe-write staging ABA fix (`f9581b7`) | MERGED · reviewed (independent review rounds in commits); owner acceptance UNKNOWN | 2026-11-11…15 | commits cited |

---

### Phase 4 — Durable Execution State

**Status:** IN PROGRESS

**Goal:** A crash-safe, event-log based execution state for long-running tasks (`src/durable/`). Period: 2026-10-24 … 2026-10-31. **Overall security acceptance is NOT recorded**; only Criterion 23 is closed by owner decision.

**Basis:** The durable layer and its stabilization series are merged and in use, but its design ADR-017 is `proposed` and overall security acceptance is NOT recorded (only Criterion 23 was closed by the owner), so the Goal is not verified. No development is active in this phase.

| Item | What git / documents show | State | Date | Evidence |
| ---- | ------------------------- | ----- | ---- | -------- |
| DURABLE-001 (+ DURABLE-FIX-002/003, FIX-004, FIX-004A-B/C-F/D-F) | Event-log layer, failure model (ADR-018 `accepted`), prune-decision register (ADR-019 `accepted`); ADR-017 `proposed` | MERGED · not accepted as a whole | 2026-10-24…27 | `c57b46c`, merge `828ddf4` |
| DURABLE-SEC-001 / -002 | Security findings F-1/F-2 fixed; independent review DURABLE-SEC-002 confirmed | MERGED · reviewed | 2026-10-27 | merge `e72e5f5` |
| DURABLE-SEC-003 … 007I | Stabilization series | MERGED | 2026-10-31 | merge `1f78f78` |
| DURABLE-PIN-RACE-001 | A writer racing a prune is told "pruned" instead of an I/O or corruption error | MERGED · resolved debt (`tech-debt.md`) · not finalized | 2026-12-22 | `a6bbc35`, `3a67009` |
| Criterion 23 | A2-R prune-protocol criterion | OWNER-ACCEPTED (closed by owner decision; closes Criterion 23 only) | 2026-10-31 | `docs/architecture/DURABLE-CRITERION-23-CLOSURE-RECORD.md` |

---

### Phase 5 — Context Awareness & Project Recovery

**Status:** IN PROGRESS

**Goal:** Give a session and an owner an accurate picture of a project and a way back after a crash or compaction: discovery, project map, brief, recovery packet. Period: 2026-10-22 … 2026-12-09. The finalized CONTEXT-001A (Phase 1 in the index) is this phase's first slice.

**Basis:** Not built: CONTEXT-001B (`monolith context <topic>`) and the Interactive Specification Gateway beyond slice SPEC-001A.

| Item | What git / documents show | State | Date | Evidence |
| ---- | ------------------------- | ----- | ---- | -------- |
| DISCOVERY-001B-1 … 001C-G | Safe traversal, deterministic fact extraction, documentation analyzer, project map renderer and composer, unified orchestration (ADR-021 `accepted`; ADR-024 optional language analyzers `deferred`) | MERGED · 001B-1, -2, -2D, -3 FINALIZED 2026-12-23 (accepted with limitations); 001C and 001C-G not finalized | 2026-10-31…11-01 | merges `99ed44c`, `2857a25`, `a4a41b8`, `c04dff3`, `0905d3d`, `9d67855` |
| Shared operational state | Mission state in the git common dir (schema v3), `state adopt` | MERGED | 2026-11-16 | `465c7cb` |
| Recovery packet, PreCompact hook | Part of the handover/evidence work | MERGED · not finalized | 2026-11-20 | `63e3b42` |
| SPEC-001A | Conversational project discovery slice; first-contact hook | MERGED · VERIFIED then (EVD-0007…0014, re-registered as EVD-0019…0026, `STALE` now) · linked Mission MIS-0006 (umbrella BETA-020) · FINALIZED 2026-12-23 | 2026-12-08…09 | `5541c12`, `ce92f02` |
| SPEC-001 | Interactive Specification Gateway | PLANNED (IDEA-004, `inbox`) | 2026-11-18 | `monolith idea list` |
| DOCINT-001 | Documentation reference integrity | PLANNED (candidate, feasibility study only) | 2026-11-04 | `tech-debt.md` |

---

### Phase 6 — Mission Control & Visualization

**Status:** IN PROGRESS

**Goal:** A local, read-only Mission Control UI (ADR-010 `accepted`): dashboard, roadmap, execution graph, history, handover. Period: 2026-10-22 … ongoing.

**Basis:** Handover dashboard and Galaxy View are integrated and recorded as accepted (2026-12-22). The last recorded owner statement about the phase (2026-12-20) is that Mission Control development continues; closing the phase is an open owner question.

| Item | What git / documents show | State | Date | Evidence |
| ---- | ------------------------- | ----- | ---- | -------- |
| UI-000 | Architecture (ADR-010) | DOCUMENTED · ADR accepted | 2026-10-22 | merge `1ff4d5d` |
| UI-001A, UI-001B.1/.2/.3 | Dashboard skeleton, typed read model, loopback HTTP API, live data | MERGED · FINALIZED 2026-12-23 (001A and 001B.2 accepted with limitations) | 2026-10-23…26 | `da612a4`, `c99fa70`, `34eb93d`, `a7c81a5` |
| UI-002B…F, UI-003A/D | Skin infrastructure, sidebar shell, Cosmic Glass, visual audit, animated navigation, appearance and typography | MERGED · not finalized | 2026-10-27…11-04 | merges `56082ac`…`306edb6`, `174b41b`, `c468e56` |
| `monolith ui` launcher | CLI launcher and README | MERGED | 2026-10-28 | merge `838e3ff` |
| BETA-020 Mission Control phases 1–3 | Structured overview/roadmap, interactive diagnostics, Roadmap Navigator, hypotheses/ADR (UI-004, UI-006) | MERGED · umbrella Story BETA-020 FINALIZED 2026-12-23 | 2026-11-12…17 | `75bc380`, `214bc4a`, `c9d32b6`, merges `e3eb1e9`, `462f93e` |
| Execution Graph | Constellation graph (`820598f`), status colours and phase sequence (`1577ec9`), Semantic Zoom with Strategic view (`7317855`; the Strategic view was removed again by `c0614b0`, galaxy-spiral layout and nebulae follow), roadmap-link emphasis (`bcb70f6`) | MERGED · VERIFIED then at `ce64bcd` (EVD-0138…0143; freshness is HEAD-bound) · not finalized | 2026-11-19…12-20 | Missions MIS-0024, MIS-0032 |
| Development History, Knowledge Lab, Handover section | Read models and panels | MERGED · not finalized | 2026-11-20 | `eb6748c`, `8596be9`, `f5ab0ca` |
| Project Overview redesign | Mission Control overview | MERGED | 2026-12-17 | `a992c7b` |
| Handover dashboard (v1, v2) | Progressive disclosure, attention cards, project state donuts | MERGED · OWNER-ACCEPTED (visual, DEC-2026-0004) · not finalized | 2026-12-20…22 | `60b6126`, `b7bb5dc`, merge `1a3b911`; Mission MIS-0036 |
| Galaxy View | Execution Graph visuals: galaxy layout, star sky, canvas details window, story nodes | MERGED · OWNER-ACCEPTED (visual, DEC-2026-0004) · VERIFIED then · not finalized | 2026-12-20…22 | `41f7987`, merge `876f90c`; Missions MIS-0034, MIS-0035, MIS-0044 |

---

### Phase 7 — Managed Execution & Governance

**Status:** IN PROGRESS

**Goal:** Make autonomous work traceable: governance checks, format contracts, Mission enrollment, ownership and handoff, host hooks. Period: 2026-11-18 … ongoing.

**Basis:** Development continued through 2026-12-22 (Managed Execution reliability). The gate G-LOCK passed on 2026-12-24 after independent AI re-verification (DEC-2026-0010); ADR-016 stays `proposed` and STATE-003 is not started.

| Item | What git / documents show | State | Date | Evidence |
| ---- | ------------------------- | ----- | ---- | -------- |
| Roadmap is the sole active-phase authority | `monolith governance` rule | MERGED | 2026-11-18 | `8736d10` |
| GOV-EVOLUTION-BETA2 | Governance check, format docs and templates, opt-in hooks, honest diagnostics | MERGED · completed Mission MIS-0001 · FINALIZED 2026-12-23 | 2026-11-20 | `183d9d7`, `3cddd2d`, `5f37730` |
| Managed Execution (Beta 3) | Mission enrollment, ownership, handoff, PreToolUse adapter | MERGED · completed Mission MIS-0003 · not finalized | 2026-11-21 | `527d832`, `ff57aad` |
| Session attribution, managed core | Superseded sessions, `--require-managed`, repo-local `monolith` | MERGED · not finalized | 2026-12-07…08 | merges `32f5892`, `67191a1` |
| Mission continuity | Never displace a live owner session silently; session-end release; handoff | MERGED · completed Mission MIS-0010 (and MIS-0014) · not finalized | 2026-12-14 | `85656c9`, merge `0879f9b` |
| IDEA-006 | Diagnostics and own-worktree bootstrap for a blocked session | MERGED · completed Mission MIS-0026 · VERIFIED then (EVD-0125/0126) | 2026-12-20 | `52cfff2`, `c153568` |
| Managed Execution reliability (IDEA-025/026/027) | State lock v3 reboot and crash recovery, Mission closeout dead end, fail-closed command classification and `apply_patch` paths | MERGED · VERIFIED then (EVD-0201…0234) · lock contract OWNER-ACCEPTED (ADR-028, DEC-2026-0001); no acceptance of the implementation as a whole recorded · not finalized | 2026-12-22 | `351dd78`, `e8152ed`, `3a67009`, `39a63ea`; Missions MIS-0041, MIS-0042, MIS-0043 |
| ADR-016 | Bounded state history (ADR-015 superseded by ADR-028, 2026-12-22) | `proposed` (owner decision) | 2026-10-23 | `docs/adr/` |

---

### Phase 8 — Evidence & Deterministic Finalization

**Status:** COMPLETE

**Goal:** Close Stories through checked, owner-approved transitions backed by observed Evidence. Period: 2026-11-02 … 2026-12-15.

**Basis:** All deliverables named in the Goal (finalize, evidence store, handover, campaign finalization) are merged. ADR-027 (`proposed`) concerns Mission outcome semantics and is outside this Goal.

| Item | What git / documents show | State | Date | Evidence |
| ---- | ------------------------- | ----- | ---- | -------- |
| DOCSYNC-001…007, ADR-022 | `monolith finalize plan` / `apply` (ADR-022 `accepted`) | MERGED · DOCSYNC-001 FINALIZED 2026-12-23 (accepted with limitations); -002…007 are not separate records | 2026-11-02 | merge `f528c2e` |
| DOGFOOD-002/003/005, PSC-002/004/004A | Parser and core hardening, update verdict | MERGED · DOGFOOD-005 FINALIZED 2026-12-23; the others not finalized | 2026-11-04 | merges `c46b8d0`, `b4cba9d`, `d243d86`, `35f48af`, `e80835a` |
| FIN-001, FIN-002, FIN-003 | Formatter-stable capsules, state consistency report, frontmatter comparison | MERGED · FINALIZED 2026-12-23 | 2026-11-11…21 | `cfebeb3`, `1e1c5e5`, `d6f5024` |
| ACCOUNT-001 / Evidence store | Evidence store with freshness, handover check | MERGED · completed Mission MIS-0002 (linked story ACCOUNT-001) · EVD-0001…0006 `OBSERVED` but `STALE` · FINALIZED 2026-12-23 (accepted with limitations) | 2026-11-20 | `63e3b42`, `cfeee2d` |
| Campaign finalization | `monolith finalize campaign plan` / `apply` | MERGED · completed Mission MIS-0016 · EVD-0088…0093 (`STALE`; EVD-0090 is a FAILED full-suite run kept as history) · not finalized | 2026-12-15 | merge `d97e01a` |
| Retroactive finalization (ADR-029) | `expectedCurrentStory: {"preserve": "<id>"}`: merged work is finalized while another story stays active | MERGED · VERIFIED then (EVD-0351…0358) · design OWNER-ACCEPTED (DEC-2026-0003) · not finalized | 2026-12-23 | Mission MIS-0052, `9240b4c`…`a3e04c4` |
| ADR-027 | Research Mission outcome | `proposed` | 2026-12-15 | merge `b8841a6` |

---

### Phase 9 — MCP, Agent Communication & Project Observer

**Status:** IN PROGRESS

**Goal:** Let a planning agent and the local executor exchange owner-approved tasks, reports and review feedback, and let an agent observe project state read-only. Period: 2026-12-08 … 2026-12-15. ADR-025 and ADR-026 are `proposed`.

**Basis:** Not built or not accepted: Review Gate v1 (ADR-026 `proposed`), Terminal Bridge (AGENT-COMM-001D, PoC with REPORTED evidence only).

| Item | What git / documents show | State | Date | Evidence |
| ---- | ------------------------- | ----- | ---- | -------- |
| Shared Agent Transport PoC | MCP + CLI on Durable State (experimental) | MERGED · completed Mission MIS-0005 · not finalized | 2026-12-08 | merge `23d653a` |
| AGENT-COMM-001A | Versioned reports and review feedback | MERGED · VERIFIED then (EVD-0027…0029, `STALE`) · FINALIZED 2026-12-23 (accepted with limitations) | 2026-12-09 | `6331827`, merge `87e98c2` |
| AGENT-COMM-001B | Opt-in asyncRewake waiter | MERGED · completed Mission MIS-0015 · VERIFIED then (EVD-0083…0087; EVD-0087 is a FAILED run kept as history) · FINALIZED 2026-12-23 (accepted with limitations) | 2026-12-15 | merge `cf87831` |
| AGENT-COMM-001D | Terminal Bridge PoC | EVIDENCE REPORTED only (EVD-0044…0048, verdict PARTIALLY_FEASIBLE); no merge found · not accepted | 2026-12-14 | `5ead287`, `a9d326f` |
| TRANSPORT-ACCEPT-001 | Close the Durable Task on accepted review | MERGED · OWNER-ACCEPTED design (owner chose Option B, `tech-debt.md`) · VERIFIED then (EVD-0033/0034/0036…0039, `STALE`) · FINALIZED 2026-12-23 | 2026-12-14 | merge `cf0f087` |
| MONOLITH-SELF-001, Project Observer MCP, TODO over Idea Store | Read-only self-inspection and observer tools | MERGED · completed Mission MIS-0009 · EVD-0067/0068/0070 `OBSERVED` (EVD-0069 failed, kept) · MONOLITH-SELF-001 FINALIZED 2026-12-23 (accepted with limitations) | 2026-12-14 | `85e3f2f`, `171e158`, merge `d506be8` |
| Safe Agent Bridge | Executor inbox, review feedback, watch | MERGED · completed Missions MIS-0008, MIS-0011 · not finalized | 2026-12-14 | `fa3a854` |
| ADR-025, ADR-026 | Independent AI review protocol; Review Gate | `proposed` (owner decisions); Review Gate v1 TODO is registered in the transport inbox | 2026-12-09 | `docs/adr/` |

---

### Phase 10 — Multi-Agent Integration

**Status:** IN PROGRESS

**Goal:** Govern more than one coding agent in the same project. Period: 2026-12-15 … 2026-12-17. Codex is "new, less mature"; Qwen Code and Kiro are experimental (synthetic tests only); see `docs/reference/supported-agents.md`.

**Basis:** Qwen Code and Kiro hosts have no real-agent verification; Codex verification is REPORTED, not OBSERVED.

| Item | What git / documents show | State | Date | Evidence |
| ---- | ------------------------- | ----- | ---- | -------- |
| PARALLEL-001 | Story concurrency research | RESEARCH preserved (completed Mission MIS-0007, "not a Story completion"); no implementation | 2026-12-15 | merge `39fbae4` |
| Codex host | `--host codex` adapter, `apply_patch` classification, `CODEX_THREAD_ID` identity, sandbox config, cross-agent continuity | MERGED · completed Mission MIS-0018 · EVD-0105…0109 `OBSERVED` (`STALE`); real `codex exec` check EVD-0110 is `REPORTED` · not finalized | 2026-12-16 | `f8e7eec`, `9036794` |
| Qwen Code, Kiro CLI | Experimental hosts | MERGED · completed Mission MIS-0021 · no real-agent verification · not finalized | 2026-12-17 | `0d94203`, merge `3d36da3` |

---

### Phase 11 — Public Beta & Product Maturity

**Status:** IN PROGRESS

**Goal:** Package, document and publish MONOLITH as a usable pre-release toolkit. Period: 2026-10-29 … ongoing. Publication is the owner's step; nothing after 0.2.0-beta.5 is published yet.

**Basis:** The release is prepared but not published: the owner promoted `0.2.0-beta.7` to the stable `0.2.0` (DEC-2026-0009, [acceptance](../../../docs/release/0.2.0-acceptance.md)); publication and the tag wait for the owner. The npm `beta` tag points to `0.2.0-beta.5` (checked 2026-12-23).

| Item | What git / documents show | State | Date | Evidence |
| ---- | ------------------------- | ----- | ---- | -------- |
| RELEASE-001, DIST-002, BRAND-001, `monolith update` (DX-UPDATE-001…008) | Alpha packaging, README, instance updater | MERGED · RELEASE-001, DIST-002, DX-UPDATE-001 FINALIZED 2026-12-23 (DX-UPDATE-001 accepted with limitations); BRAND-001 and DX-UPDATE-002…008 not finalized | 2026-10-29…11-01 | merges `47e44f0`, `462caf5` |
| CLI-UX-001, BETA-001 | CLI output style; structured update/validate/reconcile output, version 0.2.0-beta.1 | MERGED · FINALIZED 2026-12-23 | see capsules | `phases/phase-11/stories/` |
| Alpha tags | `v0.1.0-alpha.0` (10-29), `.1` (11-02), `.2` (11-03), `.3` (11-05), `.4` (11-15) | TAGGED; publication of each alpha not re-verified here | see left | `git tag` |
| `0.2.0-beta.1` | Mission Control, structured read models | TAGGED 2026-11-19; release notes say PUBLISHED | 2026-11-19 | `docs/release/0.2.0-beta.1.md` |
| `0.2.0-beta.2`, `.4`, `.5` | Governance/Handover; Managed Execution line; Multi-agent line | TAGGED; `AGENTS.md` records them as published betas (`beta.5` published, Mission MIS-0017) | 2026-11-20…12-16 | tags |
| `0.2.0-beta.3` | | TAGGED 2026-11-21, never published | 2026-11-21 | `AGENTS.md` |
| `0.2.0-beta.6` | Single-source version (IDEA-011), release-version gate, Codex/multi-agent docs | TAGGED `v0.2.0-beta.6` (2026-12-17); **not published**; stays unpublished, its changes ship in beta.7 (DEC-2026-0002) | 2026-12-17 | `863d395`; Missions MIS-0020, MIS-0031 |
| `0.2.0-beta.7` — Hyper Release | Public release approved by the owner (DEC-2026-0002) | Release candidate, **never tagged or published**; promoted to 0.2.0 (DEC-2026-0009) | 2026-12-23 | `fc22bfd`, `docs/release/0.2.0-beta.7-acceptance.md`, EVD-0420…0440 |
| `0.2.0` — The Hyper Release | Stable release, no new functional scope (DEC-2026-0009) | PREPARED · **not tagged, not published** | 2026-12-24 | `docs/release/0.2.0-acceptance.md` |

---

## Not finalized after campaign MEMORY-RECONSTRUCTION-001

12 of the 48 reviewed items were excluded by the owner-approved scope (DEC-2026-0006). Basis for each:
`.monolith/reports/memory-reconstruction-001-acceptance.md`.

| Story | Acceptance | Why excluded |
| ----- | ---------- | ------------ |
| DISCOVERY-001C | NOT READY | create-only publication (ADR-021) is not built and no deferral is recorded (DISCOVERY-PUBLISH-001) |
| DISCOVERY-001C-G | UNKNOWN | no recorded specification to check against |
| KNOWLEDGE-001 | UNKNOWN | no specification or criteria; no tests |
| KNOWLEDGE-002 | UNKNOWN | no specification or criteria; documentation work |
| UI-002B | UNKNOWN | no specification; visual acceptance not recorded |
| UI-002C | UNKNOWN | no specification; visual acceptance not recorded |
| UI-002D | UNKNOWN | no specification; visual acceptance not recorded |
| UI-002E | UNKNOWN | no specification; visual acceptance not recorded |
| UI-002F | UNKNOWN | no specification; visual acceptance not recorded |
| UI-003A | UNKNOWN | no specification; visual acceptance not recorded |
| UI-003D | UNKNOWN | no specification; visual acceptance not recorded |
| BRAND-001 | UNKNOWN | no recorded criteria; README assessment is the owner's |

---

## Umbrella Story BETA-020

**BETA-020** (registered 2026-11-16, `38caee5`) was the open umbrella Story for Beta 1 to Beta 7 (Phases 6–11). It was finalized on
2026-12-23 under the owner's conditional approval (DEC-2026-0008), against the `0.2.0-beta.7` checklist; no separate acceptance criteria
had been recorded for it. Its registration title said "MONOLITH v0.2.0-beta.1". Publication of beta.7 is still the owner's step.

**Backlog and candidates** (not decisions): CONTEXT-001B (`monolith context <topic>`), SEC-001 residuals, TD-007b, STATE-001, MEM-001,
DOCINT-001, Review Gate v1 (ADR-026), corpus relationship density, Engineering Gate runtime (ADR-003).
Terra persistence and Webway improvements belong to Webway: https://github.com/Demion-L/webway

---

## Current Focus

Active Phase: 11 — Public Beta & Product Maturity
Active Story: —

---

## Completion Summary

| Phase | Finalized Stories | Status |
| ----- | ----------------- | ------ |
| 1 | 5 (1.1, 1.3, COORDINATORIUM-001/002, CONTEXT-001A) | COMPLETE |
| 2 | 5 own (3 Stories of Phase 1 belong here thematically) | IN PROGRESS |
| 3 | 6 | IN PROGRESS |
| 4 | 0 | IN PROGRESS |
| 5 | 5 | IN PROGRESS |
| 6 | 4 | IN PROGRESS |
| 7 | 1 | IN PROGRESS |
| 8 | 6 | COMPLETE |
| 9 | 4 | IN PROGRESS |
| 10 | 0 | IN PROGRESS |
| 11 | 6 | IN PROGRESS |

Finalization does not change a phase's Status: that means delivery of the phase Goal (see each Basis).
