---
type: adr
id: ADR-024
title: Optional Language Analyzers — external contract for change-impact analyzers
status: deferred
date: 2026-12-09
related_adrs:
  - ADR-021
  - ADR-025
  - ADR-026
---

# ADR-024 — Optional Language Analyzers

## Status

**Deferred** by owner decision (2026-12-09). Not accepted, not rejected, not scheduled.

The earlier full draft (research branch `research/independent-review-gate-001`, trust levels
`SCHEMA_VALID` / `EVIDENCE_VERIFIED` / `EXECUTION_TRUSTED`, analyzer pins, per-edge evidence
binding) was removed with that branch. It is not carried here because nothing depends on it.

## Decision

1. Language analyzers are **not required** by the advisory Review Gate v1 (ADR-026). The Gate
   works without them; its report states `impact: NOT_ANALYZED` instead of implying an impact
   review happened.
2. No TypeScript analyzer is approved or to be implemented. **ADR-021 Q-8 stays open**; the
   research input is recorded in `docs/adr/README.md` ("ADR-021, Q-8 (research input)").
   The only existing analyzer is a prototype with verdict `ITERATE` on a sample of one project.
3. No analyzer-report format, trust level or external-package boundary is fixed by this ADR.

## What a future revisit must start from

Only the constraints that were established, not a design:

- A report that cites evidence which does not match Git is a refusal, never a partial result.
- `runtimeImpact` is `NOT_VERIFIED`: a verified dependency is not a verified runtime impact.
- Subprocess is not a sandbox; any isolation claim needs a named mechanism.
- Any option needs its own ADR that revisits ADR-021 ("no AST", "no subprocess", no new
  mandatory dependency) and the Q-8 question about the first runtime dependency.

## Owner decision still required

None now. Revisit only when a concrete need for impact analysis in the Gate exists.
