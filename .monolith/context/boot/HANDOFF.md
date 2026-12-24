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

None. **BETA-020** was finalized on 2026-12-23 (DEC-2026-0008). Registered, finalized Stories: 42; the 12 items excluded from
MEMORY-RECONSTRUCTION-001 stay unfinalized with reasons in `roadmap-index.md`.

---

## Objective (2026-12-23 — Mission MIS-0020, "The Hyper Release")

`0.2.0-beta.7` is prepared and passed its acceptance checklist on `fc22bfd` ([checklist](../../../docs/release/0.2.0-beta.7-acceptance.md)).
Tarball sha256 `def4a3edca1b95263ae1d3d5cc7818650bcff87e03dcc2dd0b845d42c9ca1176`. **Nothing is published or tagged.**
On the way IDEA-031 (pending-prune TEST-5) turned out to be a real prune race; fixed in `a1ce7fe`, not independently reviewed.

---

## Update 2026-12-24 — stable 0.2.0 (DEC-2026-0009)

The beta.7 text above is history. `0.2.0` is prepared ([checklist](../../../docs/release/0.2.0-acceptance.md)); nothing is
published or tagged. Waiting for the owner: confirmation of the artifact, npm login and publication, the tag, and the two
G-LOCK items ([report](../../../docs/architecture/G-LOCK-CLOSEOUT-REPORT.md)).

---

Later the same day: G-LOCK passed (DEC-2026-0010) and publication was authorized (DEC-2026-0011).
**Published** 2026-12-24: npm `latest`/`beta` → `0.2.0`, tag `v0.2.0`, GitHub Release (EVD-0485). The "nothing is
published" text above is history; no release step is open.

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

- **Do not publish to npm and do not create `v0.2.0-beta.7`** without the owner's explicit permission. `v0.2.0-beta.6` is not moved.
- Feature freeze: no new functional or hardening campaigns.
- G-LOCK (ADR-016 §14.2) is **NOT PASSED**; STATE-003 does not start. Durable State security acceptance is open.
- Private Ideas are not published.
- `proposed` ADRs awaiting owner decision: ADR-013, 016, 017, 025, 026, 027. `ADR-017-followups.md` lacks frontmatter and MIS-0007 names
  story PARALLEL-001 that no document lists (two known governance warnings).
- Missions were linked to the umbrella BETA-020, not to per-item Stories. Do not invent per-Story acceptance criteria or owner decisions retroactively.
- `monolith evidence` freshness is tied to `HEAD`.

---

## Next Step

Owner decisions:

1. Publish or not: `npm publish <tarball> --tag beta` from the accepted tarball, then tag `v0.2.0-beta.7` on the release commit.
2. After publication: update "not published" in the release notes and CHANGELOG, and refresh the `dist-tag` statements.
3. `proposed` ADRs; DISCOVERY-PUBLISH-001; the 11 UNKNOWN items.

---

## Idea Store

IDEA-008 ("Согласовать active.md, story-index, roadmap и HANDOFF", `inbox`, `proposal: true`) lives in the main checkout's idea store, not in this branch. It was not duplicated or edited here. Its acceptance ("consistent records and a re-run handover/governance") is what this Mission delivered; its status can only be changed by the owner (no `idea status` command exists: IDEA-STATUS-001).

---

## Files in Flight

Branch `worktree/memory-reconstruction` (worktree `/home/demion/projects/AI/MONOLITH/worktrees/memory-reconstruction`), Mission MIS-0033, in progress
until the owner has reviewed the result.
