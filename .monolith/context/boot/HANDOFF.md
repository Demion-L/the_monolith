---
type: context
id: context-boot-handoff
category: boot
stability: volatile
authority: authoritative
---

# Session Handoff

Transfer capsule for the next AI session.

Update this file at the end of each work session before closing.

---

## Active Story

**BETA-020** — open umbrella Story (registered 2026-11-16, not finalized). See `active.md` and the "Open umbrella Story" section of
`roadmap-index.md`. Last finalized Story: CONTEXT-001A (2026-10-22). Registered, finalized Stories: 5.

---

## Objective (2026-12-20 — MEMORY-RECONSTRUCTION-001, Mission MIS-0033, STATE-DRIFT-001 / backlog IDEA-008)

The project memory was rebuilt from documented facts. `roadmap-index.md` now defines 11 phases (Phase 11, Public Beta & Product Maturity, is
active) and lists every merged item with its own state: MERGED, VERIFIED (then, mostly `STALE` now), OWNER-ACCEPTED (only where a
document records it) and FINALIZED are kept apart. **A merge is not an acceptance.** `story-index.md` is unchanged on purpose: only
`monolith finalize` writes it, and nothing was finalized by hand.

A campaign package (manifest + per-Story proposals, 48 Stories) for `monolith finalize campaign` is prepared in
`.monolith/reports/memory-reconstruction-001-campaign.manifest.json`; the matrix of every candidate work item, the items deliberately left out and
the recommendation for the Mission Control agent are in `.monolith/reports/memory-reconstruction-001-report.md`. **It has not been applied.** The 11-phase
roadmap was accepted by the owner as the working structure (2026-12-20); BETA-020 stays open by owner decision. Applying it needs the owner to read the
`campaign plan` output and approve its digest (see "Next Step").

---

## Historical: the CONTEXT-001A session (2026-10-22) — kept for lineage, superseded by the sections above

- Integrated CONTEXT-001A into `main` by local fast-forward merge of
  `feat/context-001a-brief` (commits `3a68109` implementation, `ac85bf5`
  review remediation F-1…F-7, `b8c4f1c` N-1 sanitization / N-3 contract /
  SEC-001 / ADR dogfood config). Nothing was pushed.
- `monolith brief [--max-chars N] [--strict]` is implemented: deterministic,
  read-only, character-budgeted, provenance per section, explicit
  `Completeness: COMPLETE|INCOMPLETE`, exit codes 0/1/2, all
  project-controlled strings sanitized. See `AGENTS.md` → Project Brief and
  the capsule `.monolith/memory/working/phases/phase-1/stories/story-context-001a-monolith-brief.md`.
- `monolith.config.json` gained `contextGateway.adrDirs: ["docs/adr"]`, so
  the brief lists ADR-001/002/003 and ADR-007/008.
- Registered SEC-001 and TD-009 in `tech-debt.md` (both OPEN).
- Wrote LESSON-2026-0008 (sanitize at the output boundary; hostile-model test).
- Documentation Synchronization: README.md, AGENTS.md (also corrected a
  stale coordinatorium test count, 234 → 93), CLAUDE.md, docs/architecture/
  toolkit-pipeline.md, the scaffold `templates/default-instance/projectroot/AGENTS.md`,
  roadmap-index.md, story-index.md, execution-history.md, integrity-result.md.
  `package.json` verified unchanged-and-current.
- Validation on `main`: typecheck, build, 374/374 tests, `git diff --check`.

---

## Constraints

- **Do not publish Beta 6.** `v0.2.0-beta.6` is tagged; publication is held by the owner (Mission MIS-0020, another worktree).
- Missions MIS-0020 and MIS-0031 belong to other worktrees; do not checkpoint or finish them.
- The Execution Graph UI code belongs to another executor; this reconstruction changed no UI code.
- SEC-001 (root containment) was resolved by SEC-001A (ADR-009, 2026-10-22) and the SEC-001B series; the old "SEC-001 OPEN" constraint here is obsolete. SEC-001B.3/TOCTOU (ADR-013) is documented only.
- `proposed` ADRs awaiting owner decision: ADR-013, 015, 016, 017, 025, 026, 027 (ADR-017-followups.md lacks frontmatter — governance warning).
- Missions link to the umbrella BETA-020, not to per-item Stories, so Mission → Story → Evidence cannot be read from `state` alone;
  the roadmap tables carry the mapping descriptively. Do not invent per-Story acceptance criteria or owner decisions retroactively.
- `monolith evidence` freshness is tied to `HEAD`: re-run checks at the commit being approved before `campaign plan`.

---

## Next Step

Owner decisions (nothing below was done on the owner's behalf):

1. Review `roadmap-index.md` (phase structure and per-item states). Accept, or ask for a different split.
2. (Real plan today: NOT_READY with exactly one blocker, the active Story BETA-020; a rehearsal without it was READY for all 48.) Run `monolith finalize campaign plan --manifest .monolith/reports/memory-reconstruction-001-campaign.manifest.json` at the commit you approve,
   after re-running the cited Evidence (`monolith evidence run`), then decide whether to `campaign apply --approve <digest>`.
   Applying overwrites the Current Story section of `active.md`; choose option A (restore the BETA-020 block after `apply`) or B (tool change) — report section 4.
3. BETA-020 stays open (decided). Only its eventual closure/split/retitle remains an owner decision, later.
4. Decide whether the remaining merged-but-unfinalized items are finalized retroactively, or accepted as git-recorded only.
5. Decide the `proposed` ADRs (list above).

---

## Idea Store

IDEA-008 ("Согласовать active.md, story-index, roadmap и HANDOFF", `inbox`, `proposal: true`) lives in the main checkout's idea store, not in this branch. It was not duplicated or edited here. Its acceptance ("consistent records and a re-run handover/governance") is what this Mission delivered; its status can only be changed by the owner (no `idea status` command exists: IDEA-STATUS-001).

---

## Files in Flight

Branch `worktree/memory-reconstruction` (worktree `/home/demion/projects/AI/MONOLITH/worktrees/memory-reconstruction`), Mission MIS-0033, in progress
until the owner has reviewed the result.
