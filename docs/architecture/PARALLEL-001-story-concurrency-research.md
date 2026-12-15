# PARALLEL-001 — Story Concurrency: research and plan

> **Integration note (2026-12-15):** this research was found unmerged on branch `research/story-concurrency-001` (MIS-0007, owner context UNKNOWN) and copied to `main` unchanged below this note so it is not lost. The baseline (`d80196b`) is outdated: `main` has since gained Mission Continuity, Project Observer and others, so line references in Finding 2 must be re-checked before P1. Slices P1–P6 are **not started**: the plan itself requires the Core architect's confirmation of the multi-line Story identity design first. MIS-0007 and its worktree were left untouched.


**Authorization:** owner decision 2026-12-09 (research and the following removal of the "one active Story" limitation in MONOLITH Core; recorded in MONOLITH Enterprise, `docs/research/ENT-007C-story-concurrency-cancellation.md`). The rule itself is cancelled organization-wide; no replacement limit may be introduced.
**Status:** research complete, **no code changed**. Baseline: local `main` at `d80196b` (origin/main is ahead at `5d652ba`; rebase before implementation).
**Method:** reading the committed source in this worktree (`src/`, `templates/`, `docs/adr`). No behaviour was run against a multi-Story fixture; "verified by test" below means only that the code path is read, not executed.

## Target state (owner)

Parallel Stories are the normal mode; no artificial cap; governance, Mission Control, finalization and evidence distinguish parallel Stories; canonical templates and protocols no longer contain the cancelled rule; existing managed projects are updated; history and earlier evidence are preserved.

## Finding 1 — what already supports parallel work

| Area | Evidence |
|---|---|
| Missions | ADR-008 (l. 305, 786): Coordinatorium "does not enforce one story at a time"; several Missions may be `in_progress`. Ownership is per (agent, worktree) (`src/coordinatorium/enrollment.ts`), so parallel Stories in separate worktrees already get separate Missions. |
| Durable state | `state.json` is shared by all worktrees (Git common dir). |
| Handover model | `currentStory: { kind: 'none' \| 'ids' \| 'unknown'; ids: string[] }` (`src/handover/types.ts`, `recovery.ts`) is already a list. |
| Evidence | `monolith evidence run --story <ID>` is Story-scoped; the handover reports completion per Story. |

## Finding 2 — real technical limits (not text)

All of them come from one design decision: **the identity of the "active story" is the single structural `**Story:**` line of `active.md`; zero, several or malformed lines give no identity (fail closed).**

| # | Where | Behaviour |
|---|---|---|
| T1 | `src/finalize/core.ts` `activeStoryIdentity` (l. ~568–590), `structuralStoryFields` | more than one `**Story:**` line → `{ ok:false }`: **finalization of any Story is refused** |
| T2 | `src/finalize/core.ts` `editActive` (l. ~410) | finalization **replaces the whole** `## Current Story` section with "No active story recorded" and writes a single-slot `## Last Finalization`: finalizing one Story would erase the others |
| T3 | `src/finalize/proposal.ts` (l. 37, 170) `expectedCurrentStory` | expectation is "none" or one `contains` text; no way to say "this Story among several" |
| T4 | `src/governance/check.ts` (l. 217–229) | several ids → `ACTIVE_STORY_UNRESOLVED` WARNING "exactly one is required"; `ACTIVE_STORY_UNCLASSIFIED` |
| T5 | `src/readmodel/dashboard.ts` (l. 275), `story-state.ts` (l. 316) | `activeStory` is resolved only when `ids.length === 1`; otherwise `null` |
| T6 | `src/hooks/index.ts` `activeStoryIdForHook`, `src/coordinatorium/context.ts` | the Story signal for Mission enrollment is used only when unambiguous; with several lines there is no signal |
| T7 | `src/coordinatorium/enrollment.ts` (l. ~72) | a context that already has an active Mission linked to another Story gets **CONFLICT** ("finish it or hand it off"): a Story switch inside one worktree is refused. Parallel Stories therefore require one worktree (or Mission owner context) per Story |
| T8 | `src/brief/*` (render, freshness l. 172, reconcile) | the brief and its freshness/reconcile logic read one declared Story |
| T9 | `ui/` (`DiagnosticsPanel.vue`, `live/validate.ts`, fixtures) | the dashboard payload carries a single `activeStory` |
| T10 | `active.md` is a tracked file | parallel branches editing the same lines will conflict at merge; this is an operational risk, not a validation rule |

## Finding 3 — text and propagation

- Rule text: `templates/default-instance/projectroot/AGENTS.md`, `…/protocols/boot/boot-sequence.md`, `…/governance/core-invariants.md`, `…/governance/work-session.md`; Core's own copies in `.monolith/protocols/`; ADR-008 (historical, keep).
- **`monolith update` does not manage these files.** It manages only the `idea-capture` and `finalize-story` skills, `document-formats.md`, the AGENT.md/AGENTS.md/CLAUDE.md entry blocks and the routing/skills-index rows (`src/update/index.ts`). Existing managed projects (Enterprise, FEMIDA, KAIROS, KURAMA-IDE, SECOND BRAIN, STC, SUPPORT-AGENT-OPS ×2, SphynX ×2, webway) have their own copies that nothing refreshes. Propagation needs a new, explicit, reviewable update component (a "story-concurrency cancellation" notice block) — not silent rewriting of protocols.
- MONOLITH Enterprise already carries the local cancellation (commit `f67bab8`); it is the reference wording.

## Design recommendation (to be confirmed by the Core architect before coding)

**Slice-compatible model: zero or more `**Story:**` lines in `## Current Story`.** Backward compatible: one line behaves exactly as today.

- Identity contract becomes a list: every line must start with a valid, **distinct** id. Still fail closed on duplicates, malformed ids, and the contradictory "No active story" + a field. Several distinct valid ids are **not** an error and **not** limited in number.
- `monolith finalize` selects the Story explicitly (the proposal already names `story.id`); it removes only that Story's line, leaves the others, and only writes "No active story" when none remain. `expectedCurrentStory` keeps `contains`, checked against that Story's line.
- `## Last Finalization` stays "the most recent" (full history is in execution-history and capsules; nothing is lost).
- Governance, readmodel, brief, hook and UI consume `ids[]`. The hook gives a Story signal only when the worktree's Mission/branch resolves it unambiguously; otherwise the Mission carries the explicit `--story` (existing mechanism).
- Alternative considered, deferred: one file per active Story (avoids T10 merge conflicts) — larger migration; revisit if T10 hurts in practice.

## Plan (each slice = its own Story/Mission; no slice before the owner is shown the plan result)

1. **P1 — contract and tests first:** characterization tests for the current single-line behaviour (must stay green), then failing tests for N distinct lines (finalize, governance, readmodel, brief, hook, handover).
2. **P2 — identity + finalize** (T1–T3), including preservation of the other Stories' lines and the "last remaining → none" case.
3. **P3 — consumers** (T4–T6, T8, T9): governance, readmodel, brief/freshness/reconcile, hook, UI payload.
4. **P4 — Mission Control** (T7): decide whether several Stories in one worktree are allowed; minimum: unchanged per-worktree ownership with explicit `--story`, documented as the parallel mechanism.
5. **P5 — templates/protocols** (Finding 3): replace the rule by the cancellation notice in the templates and Core's own copies; keep ADR-008 as history with a superseding note.
6. **P6 — propagation:** a managed "cancellation notice" component in `monolith update` (preview first, never overwrites locally edited protocols silently), then apply to each managed project in its own Mission; skip repositories with foreign active Missions or dirty trees until handed off.

## Acceptance

- A project with two or more distinct active Stories passes `monolith governance check` and `monolith handover check`, and each Story can be finalized independently; the others stay active.
- No new limit on the number of active Stories exists anywhere (code, config, text).
- The rule text is absent from the canonical templates (cancellation notice instead); history and earlier evidence (including EVD files) are unchanged.
- Single-Story projects behave exactly as before (characterization tests).
- Every managed project receives the update through its own Mission.

## Risks / open points

- T10 merge conflicts on `active.md`; Mission CONFLICT semantics (T7) need an architect decision.
- The UI contract change (T9) affects the live dashboard schema; version it.
- Core `main` checkout currently has unrelated uncommitted files (14, evidence and ideas): not touched here.
- Nothing above was executed against a multi-Story fixture.
