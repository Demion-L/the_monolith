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

## Objective (2026-12-20, updated 2026-12-23 — MEMORY-RECONSTRUCTION-001, Mission MIS-0033, STATE-DRIFT-001 / backlog IDEA-008)

The project memory was rebuilt from documented facts. `roadmap-index.md` now defines 11 phases (Phase 11, Public Beta & Product Maturity, is
active) and lists every merged item with its own state: MERGED, VERIFIED (then, mostly `STALE` now), OWNER-ACCEPTED (only where a
document records it) and FINALIZED are kept apart. **A merge is not an acceptance.** `story-index.md` is unchanged on purpose: only
`monolith finalize` writes it, and nothing was finalized by hand.

A campaign package (manifest + per-Story proposals, 48 Stories) for `monolith finalize campaign` is prepared in
`.monolith/reports/memory-reconstruction-001-campaign.manifest.json`; the **Campaign Finalization Plan**, the owner acceptance
matrix and the items deliberately left out are in `.monolith/reports/memory-reconstruction-001-report.md`. **It has not been applied.**
Updated 2026-12-23 against `main` `5f37bb8`: the 48 Stories are unchanged; work done since 2026-12-20 belongs to the umbrella
BETA-020 and has no Story id of its own. BETA-020 stays open by owner decision. The owner accepted ADR-029 (DEC-2026-0003);
it is implemented and in `main` (`a3e04c4`, Mission MIS-0052), and the manifest now declares `{"preserve": "BETA-020"}` in all
48 Stories. The owner accepted those results and declined a blanket approval of the 48 (DEC-2026-0005); the retrospective
matrix narrowed the campaign to 36.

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

- **Do not publish to npm.** `v0.2.0-beta.6` is tagged and unpublished; the public Hyper Release is `0.2.0-beta.7` (not prepared). The owner's record of that decision (DEC-2026-0002) is in local commit `827a31c` of `worktree-beta6-release`, not in `main`.
- Missions MIS-0020 and MIS-0031 belong to other worktrees; do not checkpoint or finish them.
- Do not remove or replace BETA-020 in `active.md` to get past a finalization gate. Do not run `campaign apply` without owner approval of the digest. Do not finalize BETA-020. Do not change UI design from this Mission.
- SEC-001 (root containment) was resolved by SEC-001A (ADR-009, 2026-10-22) and the SEC-001B series. SEC-001B.3/TOCTOU (ADR-013) is documented only.
- `proposed` ADRs awaiting owner decision: ADR-013, 016, 017, 025, 026, 027 (ADR-015 is superseded by ADR-028; ADR-017-followups.md lacks frontmatter — governance warning).
- Missions link to the umbrella BETA-020, not to per-item Stories, so Mission → Story → Evidence cannot be read from `state` alone;
  the roadmap tables carry the mapping descriptively. Do not invent per-Story acceptance criteria or owner decisions retroactively.
- `monolith evidence` freshness is tied to `HEAD`: re-run checks at the commit being approved before `campaign plan`.

---

## Next Step

Owner decisions (none made on the owner's behalf):

1. Read `.monolith/reports/memory-reconstruction-001-acceptance.md`. The campaign manifest now holds only the 36 Stories
   recommended for acceptance (14 ready, 22 with recorded limitations); 1 is not ready, 11 are unknown.
2. Run `monolith finalize campaign plan` in this worktree, then approve or reject that exact digest; only then `campaign apply`.
   The digest binds HEAD and `active.md`: any commit or edit of `active.md` here needs new Evidence and a new digest.
3. Decide DISCOVERY-PUBLISH-001 and the `proposed` ADRs; BETA-020 closure/split/retitle stays for later.

---

## Idea Store

IDEA-008 ("Согласовать active.md, story-index, roadmap и HANDOFF", `inbox`, `proposal: true`) lives in the main checkout's idea store, not in this branch. It was not duplicated or edited here. Its acceptance ("consistent records and a re-run handover/governance") is what this Mission delivered; its status can only be changed by the owner (no `idea status` command exists: IDEA-STATUS-001).

---

## Files in Flight

Branch `worktree/memory-reconstruction` (worktree `/home/demion/projects/AI/MONOLITH/worktrees/memory-reconstruction`), Mission MIS-0033, in progress
until the owner has reviewed the result.
