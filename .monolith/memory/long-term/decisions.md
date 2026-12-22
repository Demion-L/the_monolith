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
**Status:** Active

**Context:** `v0.2.0-beta.6` is tagged on an earlier commit and was never published; the code has moved on since.
**Decision:** The owner approved `0.2.0-beta.7` as the version of the public Hyper Release. Beta 6 remains an unpublished development stage and the existing tag `v0.2.0-beta.6` is not moved.
**Consequences:** `package.json`, documentation, release notes, the acceptance checklist and the npm artifact are prepared as beta.7 ([checklist](../../../docs/release/0.2.0-beta.7-acceptance.md)). Nothing is published until the owner decides.
