---
type: report
id: report-memory-reconstruction-001
authority: informative
---

# MEMORY-RECONSTRUCTION-001 — campaign report, Story matrix and UI recommendation

Work product of Mission MIS-0033 (2026-12-20). **Not a registry and not an authority:** phases and states live in
`roadmap-index.md`; finalized Stories live only in `story-index.md`. This report explains the campaign package
(`memory-reconstruction-001-campaign.manifest.json`) and records why other work is not in it. Nothing here was applied.

## 1. Readiness rule

A work item is **READY** for the campaign only when all hold: it has an identifier that already exists in git, an ADR, a Mission or
a document (no identifier was invented); its commits are merged to `main`; it has no documented open owner decision about the item itself
(a `proposed` ADR it depends on, "not accepted", "not implemented"); it is not an experiment whose only evidence is REPORTED; and it is
not a duplicate of an Idea Store id. READY says nothing about acceptance: finalization is the owner's approval of the digest. "Owner
acceptance" below quotes only what a document already records; an accepted ADR records a **design decision**, not acceptance of the
implementation.

Every proposal's `tests` text says plainly that no Story-specific verification result is recorded for old work; the only current
verification is the project-wide Evidence cited in the manifest.

## 2. READY — in the campaign manifest (48 Stories)

| Id | Phase | Implementation status | Git refs | Missions | ADR | Evidence | Owner acceptance documented | Readiness |
| -- | ----- | --------------------- | -------- | -------- | --- | -------- | --------------------------- | --------- |
| SELF-AWARENESS-001 | 2 | MERGED 2026-10-27 | `8ea1ad2`, `fe6661a` | — | — | none Story-specific | **Documented (functional)**: roadmap-index.md and HANDOFF.md at `49ac866` (2026-10-27); date not recorded | READY |
| SELF-AWARENESS-002 | 2 | MERGED 2026-10-27 | `e21905d`, `cc822cf` | — | — | none Story-specific | **Documented (functional)**: same source, `49ac866`; date not recorded | READY |
| ACCOUNT-001 | 8 | MERGED 2026-11-20 | `63e3b42`, `cfeee2d` | MIS-0002 (completed, linked) | — | EVD-0001…0006 OBSERVED, STALE | none documented | READY |
| AGENT-COMM-001A | 9 | MERGED 2026-12-09 | `6331827`, `87e98c2` | — | — | EVD-0027…0029 OBSERVED, STALE | none documented | READY |
| AGENT-COMM-001B | 9 | MERGED 2026-12-15 | `36cf4f0`, `920564c`, `eca8252`, `cf87831` | MIS-0015 (completed; story link none) | — | EVD-0083…0087 (0087 FAILED, kept), STALE | none documented | READY |
| TRANSPORT-ACCEPT-001 | 9 | MERGED 2026-12-14 | `a358024`, `f3a8ad1`, `cf0f087` | — | — | EVD-0033/34/36…39 OBSERVED, STALE; 0035 FAILED | **Documented design decision** (owner chose Option B, tech-debt.md) | READY |
| KNOWLEDGE-001 | 2 | MERGED 2026-10-28 | `75f15ce` | — | — | none Story-specific | none documented | READY |
| KNOWLEDGE-002 | 2 | MERGED 2026-10-28 | `6aa5fdf` | — | — | none Story-specific | none documented | READY |
| ERG-001A | 2 | MERGED 2026-10-28 | `08a2f98` | — | — | none Story-specific | none documented | READY |
| KNOWLEDGE-003 | 2 | MERGED 2026-10-29 | `98e8ca7` | — | ADR-020 (accepted) | none Story-specific | ADR decision only | READY |
| KA-001 | 2 | MERGED 2026-11-11 | `8f55f69`, `9fe2bbb`, `63decc3`, `f25f23d` | — | ADR-023 (accepted) | none Story-specific | ADR decision only | READY |
| SEC-001A | 3 | MERGED 2026-10-22 | `33bc29c`, `fcd6481` | — | ADR-009 (accepted) | none Story-specific | ADR decision only | READY |
| SEC-002 | 3 | MERGED 2026-10-22 | `a83ba60`, `aa79bbf` | — | ADR-011 (accepted) | none Story-specific | ADR decision only | READY |
| SEC-001B.1 | 3 | MERGED 2026-10-22…2026-10-23 | `f883ff3`, `d006562` | — | — | none Story-specific | none documented | READY |
| SEC-001B.2 | 3 | MERGED 2026-10-23 | `4bc7b9d` | — | ADR-012 (accepted) | none Story-specific | ADR decision only | READY |
| SEC-001B.1-R | 3 | MERGED 2026-10-23 | `5785337`, `c3a428b` | — | ADR-014 (accepted) | none Story-specific | ADR decision only | READY |
| LOCK-FIX-002 | 3 | MERGED 2026-10-28 | `da885f3`, `77b6890`, `2529964` | — | — | none Story-specific | none documented | READY |
| DISCOVERY-001B-1 | 5 | MERGED 2026-10-31 | `99ed44c` | — | ADR-021 (accepted) | none Story-specific | ADR decision only | READY |
| DISCOVERY-001B-2 | 5 | MERGED 2026-10-31 | `2857a25` | — | ADR-021 (accepted) | none Story-specific | ADR decision only | READY |
| DISCOVERY-001B-2D | 5 | MERGED 2026-11-01 | `c04dff3` | — | ADR-021 (accepted) | none Story-specific | ADR decision only | READY |
| DISCOVERY-001B-3 | 5 | MERGED 2026-11-01 | `a4a41b8` | — | ADR-021 (accepted) | none Story-specific | ADR decision only | READY |
| DISCOVERY-001C | 5 | MERGED 2026-11-01 | `0905d3d` | — | ADR-021 (accepted) | none Story-specific | ADR decision only | READY |
| DISCOVERY-001C-G | 5 | MERGED 2026-11-01 | `9d67855` | — | ADR-021 (accepted) | none Story-specific | ADR decision only | READY |
| SPEC-001A | 5 | MERGED 2026-12-08…2026-12-09 | `5541c12`, `ce92f02`, `394204d` | MIS-0006 (links BETA-020; not claimable) | — | EVD-0007…0014 (re-registered 0019…0026) OBSERVED, STALE | none documented | READY |
| UI-001A | 6 | MERGED 2026-10-23 | `da612a4` | — | ADR-010 (accepted) | none Story-specific | ADR decision only | READY |
| UI-001B.1 | 6 | MERGED 2026-10-23 | `c99fa70` | — | ADR-010 (accepted) | none Story-specific | ADR decision only | READY |
| UI-001B.2 | 6 | MERGED 2026-10-23 | `34eb93d` | — | ADR-010 (accepted) | none Story-specific | ADR decision only | READY |
| UI-001B.3 | 6 | MERGED 2026-10-26 | `a7c81a5` | — | ADR-010 (accepted) | none Story-specific | ADR decision only | READY |
| UI-002B | 6 | MERGED 2026-10-27 | `56082ac` | — | — | none Story-specific | none documented | READY |
| UI-002C | 6 | MERGED 2026-10-27 | `4c3e041` | — | — | none Story-specific | none documented | READY |
| UI-002D | 6 | MERGED 2026-10-27 | `7f3e718` | — | — | none Story-specific | none documented | READY |
| UI-002E | 6 | MERGED 2026-10-27 | `571c66a` | — | — | none Story-specific | none documented | READY |
| UI-002F | 6 | MERGED 2026-10-27 | `306edb6` | — | — | none Story-specific | none documented | READY |
| UI-003A | 6 | MERGED 2026-11-04 | `174b41b` | — | — | none Story-specific | none documented | READY |
| UI-003D | 6 | MERGED 2026-11-04 | `c468e56` | — | — | none Story-specific | none documented | READY |
| GOV-EVOLUTION-BETA2 | 7 | MERGED 2026-11-20 | `3cddd2d`, `0d10251`, `183d9d7`, `5f37730` | MIS-0001 (completed; story link none; linked in the manifest) | — | none Story-specific | none documented | READY |
| DOCSYNC-001 | 8 | MERGED 2026-11-03 | `f528c2e` | — | ADR-022 (accepted) | none Story-specific | ADR decision only | READY |
| FIN-001 | 8 | MERGED 2026-11-11 | `cfebeb3` | — | ADR-022 (accepted) | none Story-specific | ADR decision only | READY |
| FIN-002 | 8 | MERGED 2026-11-11 | `1e1c5e5` | — | ADR-022 (accepted) | none Story-specific | ADR decision only | READY |
| FIN-003 | 8 | MERGED 2026-11-21 | `d6f5024` | — | ADR-022 (accepted) | none Story-specific | ADR decision only | READY |
| DOGFOOD-005 | 8 | MERGED 2026-11-04 | `b4cba9d` | — | — | none Story-specific | none documented | READY |
| MONOLITH-SELF-001 | 9 | MERGED 2026-12-14 | `85e3f2f`, `3df630f` | — | — | none Story-specific | none documented | READY |
| RELEASE-001 | 11 | MERGED 2026-10-29 | `47e44f0` | — | — | none Story-specific | none documented | READY |
| DIST-002 | 11 | MERGED 2026-10-29 | `fb0ef14` | — | — | none Story-specific | none documented | READY |
| BRAND-001 | 11 | MERGED 2026-10-29 | `e3066af` | — | — | none Story-specific | none documented | READY |
| DX-UPDATE-001 | 11 | MERGED 2026-11-01 | `462caf5` | — | — | none Story-specific | none documented | READY |
| CLI-UX-001 | 11 | MERGED 2026-11-11 | `077bc36` | — | — | none Story-specific | none documented | READY |
| BETA-001 | 11 | MERGED 2026-11-16 | `2ae5568` | — | — | none Story-specific | none documented | READY |

## 3. NOT READY — described in `roadmap-index.md`, deliberately not in the manifest

| Work | Phase | Why not (documented) |
| ---- | ----- | -------------------- |
| SEC-001B.3 (TOCTOU) | 3 | Not implemented; ADR-013 `proposed`. |
| DURABLE-001, DURABLE-FIX-002/003, FIX-004* | 4 | ADR-017 `proposed`; "implemented yes, merged yes, accepted no"; overall security acceptance not recorded. |
| DURABLE-SEC-001…007I | 4 | Owner closure record exists for Criterion 23 only; the series has no single existing Story id (owner must group or name it). |
| IDEA-001A…F, IDEA-002A/B (Idea Store) | 2 | Ids collide with Idea Store ids IDEA-001/002; owner must decide naming. |
| STATE-001, MEM-001, DOCINT-001, SPEC-001, CONTEXT-001B | 2, 5 | Planned/backlog, not built. |
| UI-000 | 6 | Documentation-only (ADR-010 `accepted`); owner may finalize as a docs Story. |
| UI-004, UI-006, Roadmap Navigator, Execution Graph, Project Overview redesign, Semantic Zoom | 6 | Under the open umbrella BETA-020; Mission Control development is continuing (owner decision of 2026-12-20). |
| Managed Execution (MIS-0003), Mission continuity (MIS-0010/0014), IDEA-006 (MIS-0026) | 7 | No Story id exists (IDEA-006 is an Idea Store id); MIS-0003 has no story link, the others link BETA-020. |
| Campaign finalization (MIS-0016) | 8 | No Story id; Mission has no story link. |
| Shared Agent Transport PoC (MIS-0005), Safe Agent Bridge (MIS-0008/0011), Project Observer MCP + TODO (MIS-0009) | 9 | No Story ids; MIS-0008 has no story link, the others link BETA-020; experimental. |
| AGENT-COMM-001D | 9 | PoC; Evidence REPORTED only (EVD-0044…0048); verdict PARTIALLY_FEASIBLE; not merged. |
| ADR-025 / ADR-026 Review Gate | 9 | ADRs `proposed`. |
| PARALLEL-001 | 10 | Research Mission, "not a Story completion"; ADR-027 `proposed`. |
| Codex host (MIS-0018), Qwen/Kiro (MIS-0021) | 10 | No Story ids; Missions link BETA-020; real-agent verification missing or REPORTED only. |
| Alpha/Beta releases, MIS-0017 (Beta 5 publication), Beta 6 | 11 | Release engineering under BETA-020; Beta 6 not published. |
| BETA-020 | 6–11 | Open umbrella Story (owner: stays open). |

## 4. The campaign cannot be applied while BETA-020 is active (tool limitation, owner decision)

`monolith finalize` assumes the Story being finalized is the active Story. Every proposal therefore declares `expectedCurrentStory:
"none"`, and `apply` writes "No active story recorded" into `active.md`'s Current Story section. With BETA-020 active, `campaign plan`
reports exactly one blocker (`finalize:expected-state`) and everything else PASS. A throw-away rehearsal (section 6) shows the plan
READY once that single line is absent. **BETA-020 was not closed or edited to hide this.**

Options for the owner (none taken):
- **A (no code change):** after approving the digest, `apply`, then restore the `**Story:** BETA-020 …` block in `active.md`
  (UPDATE_WORKING_STATE). BETA-020 is never closed; `active.md` shows no active Story only between those two steps.
- **B (tool change, own Mission + ADR-022 amendment):** let a retroactive finalization declare that the active Story is unrelated and must be
  preserved. Not done here.

## 5. Recommendation for the Mission Control (UI) agent

Question: can Mission Control show current and planned Stories without breaking the Story Index contract and without fake Stories?

Authoritative sources today (read-only):
1. `story-index.md` — **finalized Stories only**; links Story → Phase by position. The graph already draws exactly these.
2. `active.md` — the one current Story (`**Story:**` line); the graph already shows it as an unlinked "current" node (BETA-020, "not in index").
3. `roadmap-index.md` — phases and, in prose tables, descriptive rows. The parser does not treat *phase tables* (header starting with "Phase") as Stories
   (commit `0e9f978`). **Constraint:** `parseRoadmapRows` (`src/readmodel/story-state.ts`) still reads a row inside a phase section as a phase-scoped
   planned row when column 3 is a bare uppercase word (`PLANNED`, `COMPLETED`…). The State cells of this roadmap are composite on purpose (e.g. `MERGED · not
   finalized`) so that none of them is read as a Story; keep it that way.
4. Missions (`state.json`) and Evidence — carry `storyId` links; `GET /api/handover` already lists "development progress" with ids such as
   ACCOUNT-001 and PARALLEL-001 classified *not classified*.
5. Ideas — `monolith idea` store.

Findings:
- Mission Control **can** surface unfinalized work without touching the Story Index contract, using source 4: story ids referenced by Missions
  or Evidence but absent from the index. Today that is ACCOUNT-001 and PARALLEL-001 (reported as unmatched / "not classified" by the handover CLI), plus the active BETA-020 which the graph already shows; after the campaign the list changes by itself.
- It **cannot** (and must not) obtain phase membership for planned or merged-but-unfinalized work: no authoritative structured source exists,
  and the Story→Phase link is by definition position in the index. Any such link would be invented.
- Planned Stories exist nowhere structured (the roadmap has prose rows only). That is correct: PLANNED work is not a Story until finalized.

Concrete recommendation (UI code is not mine to change):
1. Keep Story→Phase edges **only** from the story index. No dashed or inferred edges for anything else.
2. Add an optional, visually distinct, **unlinked** layer "Recorded, not finalized" fed by existing handover/mission data (story ids from
   Missions/Evidence not in the index), each labelled with its REPORTED provenance and with no phase placement. Never colour it as complete.
3. Show per phase only what the roadmap parser already reports: its Status and `Basis` text in details. Do not derive a Story count from
   roadmap table rows.
4. Phase status semantics are now defined in `roadmap-index.md` (delivery of the phase Goal, not acceptance). If the UI wants to distinguish
   "active development" from "delivered, awaiting closure", the only honest signal is the Active Phase pointer plus Missions in progress; it
   must not read the word "IN PROGRESS" as "someone is working now".
5. If the owner later wants phase membership of unfinalized work, that needs an explicit owner decision and a format-contract change
   (`document-formats.md`); it is out of scope here.

## 6. Rehearsal and verification

**Rehearsal (2026-12-20, throw-away branch, rolled back, nothing kept):** with `active.md` saying "No active story.", fresh OBSERVED tsc, build-integrity and governance
Evidence at that HEAD, and a manifest citing them, `campaign plan` returned READY: 48 Stories, 0 FAIL, every Story simulated, no consistency finding. The real plan
differs only by the BETA-020 blocker. Evidence is bound to a HEAD: before approving, re-run the Evidence commands at the commit to be approved and cite the new ids in the manifest
(the manifest and the Evidence ids it cites must be committed in that order; the ids are the next free numbers, so check `monolith evidence list` first).
