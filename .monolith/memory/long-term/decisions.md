---
type: memory
id: memory-long-term-decisions
category: long-term
authority: authoritative
related_protocols:
  - memory-governance
---

# Decisions

Project decisions that are **not** ADRs (`DEC-…` records). Architecture Decision Records are not listed or summarised here: the only index of MONOLITH's ADRs is [`docs/adr/README.md`](../../../docs/adr/README.md), and the records are in `docs/adr/` (ADR-001 … 003: `.monolith/adr/`).

Updated by the finalize-story skill when a story records a decision that is not an ADR.

---

## Decision Template

```
### DEC-YYYY-XXXX — Decision Title

**Date:** YYYY-MM-DD
**Story:** STORY X.Y — Story Name
**Status:** Active | Superseded | Deprecated

**Context:** Why this decision was needed.
**Decision:** What was decided.
**Consequences:** What changes as a result.
```

---

## Decisions

### DEC-2026-0001 — Owner approval of the state lock v3 contract

**Date:** 2026-12-22
**Story:** BETA-020 — Beta 6 release readiness (Mission MIS-0020)
**Status:** Active

**Context:** The implemented lock v3 behaviour reversed parts of a proposed ADR; the owner was asked for four decisions.
**Decision:** The owner accepted D1–D4. The contract, the decisions and their obligations are recorded in ADR-028 — see the ADR index ([`docs/adr/README.md`](../../../docs/adr/README.md)); they are not repeated here.
**Consequences:** The earlier lock ADR is superseded. LOCK-RELEASE-001, LOCK-RESIDUAL-001 and the ADR-016 gate G-LOCK remain open.

### DEC-2026-0002 — The public Hyper Release is 0.2.0-beta.7

**Date:** 2026-12-23
**Story:** BETA-020 — Beta 6 release readiness (Mission MIS-0020)
**Status:** Superseded by DEC-2026-0009

**Context:** `v0.2.0-beta.6` is tagged on an earlier commit and was never published; the code has moved on since.
**Decision:** The owner approved `0.2.0-beta.7` as the version of the public Hyper Release. Beta 6 remains an unpublished development stage and the existing tag `v0.2.0-beta.6` is not moved.
**Consequences:** `package.json`, documentation, release notes, the acceptance checklist and the npm artifact are prepared as beta.7 ([checklist](../../../docs/release/0.2.0-beta.7-acceptance.md)). Nothing is published until the owner decides.

---

### DEC-2026-0003 — Owner approval of ADR-029 (retroactive finalization)

**Date:** 2026-12-23
**Story:** BETA-020 — Beta 6 release readiness (Mission MIS-0033; implementation MIS-0052)
**Status:** Active

**Context:** The 48-Story memory-reconstruction campaign could not be finalized while BETA-020 stays active.
**Decision:** The owner approved ADR-029 and ordered its implementation and integration — see the ADR index ([`docs/adr/README.md`](../../../docs/adr/README.md)). The approval covers the decision, not the campaign: `campaign apply` still needs the owner's approval of the current digest.
**Consequences:** `expectedCurrentStory: {"preserve": "<id>"}` exists; BETA-020 stays open and is not finalized. (`DEC-2026-0002` is reserved by an unmerged commit of Mission MIS-0020.)

---

### DEC-2026-0004 — Owner visual acceptance of the Handover Dashboard and Galaxy View

**Date:** 2026-12-22 (given); recorded 2026-12-23 on the owner's instruction
**Story:** BETA-020 — Beta 6 release readiness (recording: Mission MIS-0033)
**Status:** Active

**Context:** Both acceptances existed only in Mission history, written by the agents that did the work.
**Decision:** The owner accepted the visual result of (1) the Handover Dashboard — Mission MIS-0036, checkpoint MIS-0036-CKPT-0008 (2026-12-22T13:34Z) and the MIS-0036 summary; (2) the Execution Graph / Galaxy View — Mission MIS-0044 summary, integrated at checkpoint MIS-0044-CKPT-0005 (2026-12-22T22:04Z, `5f37bb8`).
**Consequences:** Visual acceptance only. It is not a security or functional acceptance of other work, it finalizes nothing, and it does not extend to the earlier UI Stories (UI-001…UI-003).

---

### DEC-2026-0005 — ADR-029 results accepted; no blanket acceptance of the 48 Stories

**Date:** 2026-12-23
**Story:** BETA-020 — Beta 6 release readiness (Mission MIS-0033)
**Status:** Active

**Context:** After MIS-0052 the 48-Story campaign was ready to apply.
**Decision:** The owner accepted ADR-029 and the implementation results of MIS-0052. The owner did **not** approve all 48 Stories: a retrospective acceptance per Story comes first, without re-developing delivered subsystems.
**Consequences:** `campaign apply` is not authorized. The matrix is `.monolith/reports/memory-reconstruction-001-acceptance.md`; BETA-020 is not finalized.


---

## DEC-2026-0006 — Retrospective acceptance of 36 Stories and approval of their campaign

**Date:** 2026-12-23
**Story:** BETA-020 — memory reconstruction (Mission MIS-0033)
**Status:** Active

**Context:** The acceptance matrix proposed 14 Stories as ready, 22 as acceptable with documented limitations, 1 not ready and 11 unknown.
**Decision:** The owner accepted the 14 and the 22 (with their documented limitations) and approved `campaign apply` for digest `82957eaf6a17f40cba33a48ae8fb3a47399716f22c3f3b0cbc036bd25c1c0398` only. BETA-020 stays active; the other 12 are not finalized.
**Consequences:** Applied 2026-12-23 at HEAD `01c5567`. Acceptance of the Security Stories does **not** mean that G-LOCK passed, that SEC-001B.3 / TOCTOU is closed, that any other registered Security debt is resolved, or that STATE-003 is allowed.

---

## DEC-2026-0007 — Owner visual acceptance of the final Mission Control design

**Date:** 2026-12-23
**Story:** BETA-020 — final visual consistency pass (Mission MIS-0051)
**Status:** Active

**Context:** The final visual campaign before the release ended at checkpoint MIS-0051-CKPT-0010.
**Decision:** The owner passed the final visual acceptance and approved all changes: Cosmic Glass; Elegant Glass with the Obsidian Architecture backdrop; Corporate with the Pearl Architecture backdrop; the MONOLITH wordmark for light and dark themes. IDEA-032 (the wordmark) is implemented. Feature freeze: no further design improvements.
**Consequences:** Visual acceptance only: not a security or functional acceptance, and it finalizes nothing — BETA-020 stays open as part of the release campaign. npm is not published and no tag is moved.

---

## DEC-2026-0008 — Conditional owner approval of the BETA-020 finalization

**Date:** 2026-12-23
**Story:** BETA-020 — release readiness (Mission MIS-0020)
**Status:** Active

**Context:** The owner's release instruction of 2026-12-23 ("Operation: The Hyper Release") asked to prepare the finalization of the umbrella Story. No separate acceptance criteria were ever recorded for BETA-020.
**Decision:** The owner allows the finalization if the required checks pass and the acceptance criteria are met. The approval was given in advance, not for a specific plan digest.
**Consequences:** The executing agent read the criteria as checks 1–10 of [`0.2.0-beta.7-acceptance.md`](../../../docs/release/0.2.0-beta.7-acceptance.md) plus the recorded owner visual acceptances (DEC-2026-0004, DEC-2026-0007). Finalizing is not publication: npm and the tag stay the owner's decision. It does not mean G-LOCK passed, Durable State security is accepted, or the 12 excluded Stories are finalized.

---

## DEC-2026-0009 — The Hyper Release is the stable 0.2.0

**Date:** 2026-12-24
**Story:** release promotion (no active Story)
**Status:** Active
**Supersedes:** DEC-2026-0002

**Context:** `0.2.0-beta.7` was prepared and accepted against its checklist but never tagged or published.
**Decision:** The owner promotes it to the stable release `0.2.0`, "The Hyper Release", with no new functional scope. It is published under `latest`; `beta` points to the same version so that older instructions keep working. Existing Git tags are not moved or deleted. Publication waits for the owner's confirmation of the new artifact.
**Consequences:** Stable does not mean that unverified platforms are supported or that technical debt is gone: the known limitations are kept, experimental components stay experimental, and G-LOCK (ADR-016 §14.2) is not passed by this decision.

---

## DEC-2026-0010 — G-LOCK passed: owner approvals for the State Lock Protocol

**Date:** 2026-12-24
**Story:** G-LOCK (ADR-016 §14.2); no active Story
**Status:** Active

**Context:** After the closeout (`docs/architecture/G-LOCK-CLOSEOUT-REPORT.md`) two gate conditions waited for the owner. The original SEC-RECOVERY-001 report is not in the repository.
**Decision:** The owner (1) approves scenarios S1–S7 as the agreed replacement for the missing SEC-RECOVERY-001 scenario; (2) approves the ADR-028 amendment of 2026-12-23 and the described deviations from ADR-015; (3) accepts the documented limitations and the remaining MINOR findings as technical debt; (4) directs that G-LOCK is set to PASSED if all four conditions hold on the integrated revision.
**Consequences:** Checked on `4606a8e` (EVD-0482, 344 tests, none skipped; no `src/` or `dist/` change since the re-audited `b2cc3b8` other than one Durable State test): all four hold, **G-LOCK = PASSED**. The independent reviews were AI agents that did not write the code, not a human. Passing the gate does not accept ADR-016 and does not start STATE-003.

---

## DEC-2026-0011 — Owner authorization to publish MONOLITH 0.2.0

**Date:** 2026-12-24
**Story:** release 0.2.0 (no active Story)
**Status:** Active

**Decision:** The owner authorizes publication of exactly `latysh-development-monolith-0.2.0.tgz`, SHA-256 `a58edc9415f6d34b2e558bc8286f163a82cfb92c806e686731bfeccd618a93ef`, with `latest` and `beta` pointing to `0.2.0`, then the tag `v0.2.0` and the GitHub Release "MONOLITH 0.2.0 — THE HYPER RELEASE". A changed tarball needs a new confirmation.
**Consequences:** Existing tags are not touched. No functional changes, no STATE-003, no SphynX update, no publication of private Ideas.
