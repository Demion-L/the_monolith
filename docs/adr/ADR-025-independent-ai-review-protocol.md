---
type: adr
id: ADR-025
title: Independent AI Review Protocol — review content, identity claims, evidence binding, attestations
status: proposed
date: 2026-12-09
related_adrs:
  - ADR-003
  - ADR-022
  - ADR-024
  - ADR-026
---

# ADR-025 — Independent AI Review Protocol

## Status

**Proposed — revised.** The owner decided on 2026-12-09 to REVISE (direction approved, original
draft not approved). Nothing here is implemented. This revision replaces the original draft
(six editions on branch `research/independent-review-gate-001`, since removed).

Review Gate v1 (ADR-026) is advisory and **does not require this protocol**. Sections 4 and 5
describe a future layer; they are not implemented guarantees.

## Context

Independent review is practised manually (a fresh-context subagent reviews a change; this found a
real defect in DISCOVERY-TS-IMPACT-002). The result is free text, and nothing records that the
review took place or what it covered. ADR-022 states the weakness for finalization: "still a
self-report, not an independent verification".

MONOLITH Core calls no LLM (AGENTS.md, Out of Scope) and must not depend on a model provider.

## Decision

Keep four things apart. Conflating them is the main way a review record misleads.

### 1. Review content
What the reviewer says: findings (severity, path, text), the scope it claims to have covered,
and a verdict. It is data authored by a reviewer, human or model, and is **untrusted input**.
It may contain prompt injection and terminal control characters; Core treats it as quoted data
and sanitises it before display.

### 2. Reviewer identity claims
Strings such as "reviewer-agent-7" or "different model". They are claims. Comparing two
execution ids is not an independence control, because they are only strings. Core may display a
claim; it must label it `CLAIMED`, never `VERIFIED`, unless section 4 applies.

### 3. Evidence binding
A review refers to a specific change set (ADR-026 §2: pair of Git trees plus repository and
target ref), and to the review requirements derived for it. The binding is written by the
component that assembled the review package, not by the reviewer, so a reviewer cannot
attach its verdict to a different change. A review bound to another change set is ignored, not
reinterpreted. Binding is structural: it says the review text was submitted for this change, not
that anyone read it.

### 4. Independently verifiable attestations (future)
A signed attestation is a record signed by a key that the owner placed in the policy of the
protected base commit.

> **A valid signature can establish that a trusted key attested to a review. It does not prove
> that the review was correct, independent in substance, or performed by a different model.**

What an attestation can add, if it is ever required: tamper-evidence, a verifiable link
between a key and a role, and a refusal of unsigned or foreign-change-set records. What it
cannot add: review quality, reviewer independence, honest coverage claims, or protection when
the key holder, the launcher, or the Developer's machine is compromised. The only strengthening
that is checkable is a human reviewer key for paths the owner lists.

**Signed attestations are not mandatory for the first advisory slice.** Without them, a review
is reported as `UNATTESTED` content with `CLAIMED` identity.

## Security considerations retained for future enforcement

These were identified by the research and are **not implemented guarantees**:

- Roles map to keys one-to-one (owner, human-reviewer, reviewer-launcher, test-runner); a key
  shared between roles collapses the distinction.
- Policy and keys must be read from the base commit so a change cannot weaken the rules it is
  judged by.
- A Developer-written task statement is `DEVELOPER_INFLUENCED` and cannot be made trusted.
- A review by the same model that wrote the change is not independent in substance, and the
  protocol cannot detect that.
- Prompt injection can produce a false `APPROVE`; binding to one change set limits the damage
  but does not prevent it.
- Re-running a reviewer after a one-byte edit can launder a rejected change unless human
  closure is required; a findings journal slows "forgetting" but does not stop reviewer shopping.
- Key custody (owner and human-reviewer keys out of reach of the Developer's UID) is an
  environmental assumption nobody has verified.

## Out of scope

LLM invocation by Core, key custody, a findings journal, round limits, attestation revocation,
CI integration. Each needs its own decision before enforcement is claimed.

## Owner decision still required

Only before any enforcement work: whether attestations become mandatory for some paths, and who
holds the keys. Not needed for advisory v1.
