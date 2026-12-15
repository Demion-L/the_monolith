---
type: adr
id: ADR-027
title: Research Mission outcome — separating protocol success from the hypothesis verdict
status: proposed
date: 2026-12-15
related_adrs:
  - ADR-008
---

# ADR-027 — Research Mission outcome (proposal)

## Status

**Proposed.** Nothing in this ADR is implemented. It amends the Mission data model of ADR-008, which needs the owner's
decision. What *is* done without it: the existing statuses are given an explicit meaning in `AGENTS.md`,
`docs/reference/cli.md` and the CLI usage (see "Interim rule").

## Context

A research Mission can execute its protocol correctly and still refute its hypothesis. ADR-008 gives a Mission one of
`completed | failed | cancelled` and does not say what `failed` means. Reading the code (2026-12-15):

- `handover check` reports every `failed` Mission as an attention item (`MISSIONS_FAILED`, `src/handover/check.ts`); an
  agent that closes a refuted-but-correctly-run research Mission as `failed` therefore raises a false engineering alarm.
- An agent that closes it as `completed` loses the verdict: Mission Control and the handover show `completed` and nothing
  distinguishes confirmed, refuted and inconclusive. The verdict lives only in the free-text `summary` and, if the owner
  maintains it, in `memory/long-term/hypotheses.md` (a separate knowledge source, owner-declared status).
- An engineering failure (tooling broke, protocol aborted) and a negative result are therefore not distinguishable by
  structure, only by prose.

The model already separates two of the five things that matter: *protocol executed* (`completed`) versus *could not be
executed* (`failed`). It has no field for *confirmed / refuted / inconclusive*.

## Interim rule (applied now, documentation only)

`completed` = the work or protocol ran to its end whatever it found; `failed` = engineering failure; `cancelled` = stopped
on purpose. The verdict goes into the finish `--summary` and `hypotheses.md`.

## Proposal (needs owner approval)

Add one optional field to a finished Mission: `finding: "confirmed" | "refuted" | "inconclusive"`, accepted only together
with `--result completed`, set once at `mission finish --finding <value>`, shown by `mission show`, Mission Control and
`handover check` as a plain label. It is **not** inferred, **not** a gate, and does not touch Story finalization or Evidence.
No new states, no research platform. Schema: additive optional field (State Keeper bump per ADR-008/ADR-016 rules).

## Alternatives considered

- Extra statuses (`refuted`, `inconclusive`): rejected — they multiply the lifecycle and make `completed` ambiguous.
- Keep prose only: acceptable as the interim rule; not queryable.
- Link the Mission to a `HYP-NNN` and read the verdict from `hypotheses.md`: avoids a schema change but depends on the
  owner maintaining that file; can be added later on top of `finding`.

## Consequences

If approved: one additive field, one CLI flag, three read surfaces, tests for the validation (`finding` only with
`completed`, set once). If rejected: the interim rule stays the convention.
