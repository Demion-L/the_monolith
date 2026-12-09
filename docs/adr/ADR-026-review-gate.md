---
type: adr
id: ADR-026
title: Review Gate v1 — read-only advisory assessment of a specific Git change set
status: proposed
date: 2026-12-09
related_adrs:
  - ADR-003
  - ADR-021
  - ADR-022
  - ADR-025
  - ADR-024
---

# ADR-026 — Review Gate v1 (advisory)

## Status

**Proposed — revised.** Owner decision of 2026-12-09: Review Gate is accepted as a future Core
capability; this ADR is REVISED to a minimal advisory v1. The original draft is **not**
approved and the experimental implementation is **not** authorized. Nothing is implemented; this
ADR does not authorize implementation, which needs its own Story. Two items need explicit owner
approval before implementation: the ADR-021 amendment (section 6) and the v1 outcome names
(section 4).

## Context

Today nothing identifies which exact change a review or a "done" claim refers to, nor which
review requirements apply and which evidence is missing. Review Gate v1 answers those
questions for one Git change set. It does not decide whether a change may be integrated.

## Decision

### 1. Advisory, read-only, no authority
Review Gate v1 is a read-only assessment. It writes nothing and calls no model. It **must not**:

- block Git commits or merges, Mission completion, or `finalize`;
- present any outcome as an authorization to integrate;
- claim that an independent review occurred unless that is established by evidence it can verify;
- claim authenticated owner approval or verified reviewer identity;
- require an LLM, a language analyzer (ADR-024, deferred), a findings journal, signed
  attestations (ADR-025 §4) or key custody;
- be wired into the CLI, build, hooks or CI until a Story authorizes it.

Advisory results are labelled `advisory` wherever shown. Names reserved for future enforcement
(`PASS`, `BLOCKED`, `REWORK_REQUIRED`) are **not** used by v1.

### 2. Change-set identity
A change set is `(repositoryId, targetRef, baseCommit, headCommit, baseTree, headTree)` plus a
digest over a canonical encoding of those fields. Git trees, not commits, define content: a
rebased or re-committed identical tree is the same content; any content edit changes the
digest; a record bound to the digest cannot be carried to another repository or branch.
`baseCommit` must be an ancestor of `headCommit` (bounded walk; failure to prove it is
`NOT_VERIFIED`, not "not an ancestor"). Gitlinks (submodules) in the diff, SHA-256
repositories, and unsupported path shapes are refused, not approximated.

### 3. What the assessment reports
1. The exact change set (section 2) and the Git tool version used.
2. Changed paths, computed from Git objects by Core itself, never taken from the Developer.
3. Review requirements that apply: which changed paths fall under owner-listed protected or
   human-review paths (conservative matching, section 5).
4. Missing evidence and verification gaps, each named: no review record bound to this change;
   review content unattested; identity only claimed; no test evidence recorded by
   `monolith evidence run` for this revision; impact not analyzed; owner approval not
   verifiable.
5. A conservative advisory assessment (section 4) with its limitations printed next to it.

Test evidence is taken from existing Evidence records (observed execution results); the Gate
does not run tests and does not reinterpret REPORTED evidence as verification.

### 4. Advisory outcomes
Proposed names (owner to confirm at implementation time):

| Outcome | Meaning |
|---|---|
| `GAPS_FOUND` | at least one requirement is unmet or a recorded review has open blocking findings |
| `NOT_VERIFIED` | the change set or a requirement could not be established (fail closed) |
| `NO_KNOWN_GAPS` | nothing missing was found *within the checks performed*; the checks and the unchecked items are listed beside it. It is not approval and says nothing about correctness, independence, or integration permission. |

Anything not established is `NOT_VERIFIED`, never `NO_KNOWN_GAPS`. Exit status must not let a
script mistake `NO_KNOWN_GAPS` for permission (no "success means merge" code).

### 5. Required technical properties (from the research; mandatory for any implementation)
Git reading (condensed from the research requirements GIT-1…14), because the adversary is the
author of the repository under review:

- Accept only full 40-hex SHA-1 ids; no refs or revision expressions.
- Use a private empty bare gitdir with the reviewed object directory attached through
  `objects/info/alternates`; never read the reviewed repository's config, hooks, refs
  (including `refs/replace`), grafts or attributes. Refuse if the object directory itself has
  alternates.
- Environment allowlist; `--no-replace-objects`, no commit-graph or multi-pack-index, no
  fsmonitor, no lazy fetch, no network, hooks disabled.
- The only Git command is `cat-file --batch` / `--batch-check` (type and size admitted before
  content is read). Core parses commits and trees itself, builds the tree diff itself and walks
  ancestry itself.
- Recompute the SHA-1 of every object read and compare with its id; any mismatch is a refusal.
  (Git does not re-verify hashes on read; forged objects, commit-graph and replace refs were
  observed to change answers of other Git commands on git 2.53.0.)
- Strict parsing: reject duplicate/unsorted/empty tree entries, bad modes, odd commit headers;
  do not dereference symlinks; strict JSON (no duplicate keys, bounded size and depth).
- Time, memory, count and depth limits; exceeding one is a refusal, never truncation. Nonzero
  exit **or any stderr output** from Git is a refusal. Child process group is killed on timeout.
- Strings from the repository, reviewers or tools are sanitised for terminals (control, bidi,
  tag characters) and quoted as data.

Path matching (protected/human-review paths) must be **conservative**: a result may say a path
is not covered only if applicability of every pattern to every changed path was established
exactly. Otherwise `NOT_VERIFIED`. Concretely: compare per component with case and Unicode
(NFKC, default-ignorable, trailing dot/space, NTFS `:stream`) folding, treat folded twins as
matches, refuse alias-shaped components (`NAME~N.EXT`) that could be an NTFS 8.3 short name
beside a short-name-capable pattern, and enforce an operation budget and deadline. **Do not
emulate NTFS 8.3 names**: a short name depends on the creating volume, collisions and code
page and cannot be reconstructed from a Git tree; the emulator produced a new bypass in every
review round and was abandoned for refusal-when-ambiguous. Measured over about 7,300 tracked
paths plus several hundred thousand other files, alias-shaped names occurred 0 times, so the
refusal costs ordinary projects nothing.

### 6. Relationship to other mechanisms and the ADR-021 conflict

| Mechanism | Responsibility | Not the same as |
|---|---|---|
| ADR-003 Engineering Gate (accepted, not implemented) | prepares and authorizes a task **before** implementation | Review Gate |
| Review Gate (this ADR) | assesses a specific change set **after** implementation | Engineering Gate; Evidence |
| Evidence (`monolith evidence run/report`) | records observed execution results and their revision | a review; an approval |

These stay separate mechanisms. Review Gate reads Evidence; it neither produces nor upgrades it.

**ADR-021 conflict — unresolved, visible.** ADR-021 §1 ("no subprocess", no AST, no new
mandatory dependency) is written for Project Discovery (`src/discovery/`), and its Q-8 leaves
`git ls-files` as a file source for a separate decision because Git on an untrusted repository
is risky. Review Gate needs Git objects of an untrusted repository, so it is exactly that risk.
Read literally, the ADR text is not violated if the Gate lives outside `src/discovery/`; in
substance the Q-8 concern applies and is not answered by this ADR. Existing code already runs a
read-only `git` (`brief`, `handover`) with weaker isolation than section 5 requires; that code
is not a precedent for the Gate.

*Proposed minimal amendment — requires owner approval, NOT applied; ADR-021 is unchanged:*
add to ADR-021 a note that (a) its no-subprocess rule binds `src/discovery/` only; (b) a Git
subprocess is allowed in other modules solely through the isolated single-command reader of
ADR-026 §5; (c) Q-8 (`git ls-files` for Discovery, and the TypeScript analyzer dependency)
remains open. Until the owner approves this or an alternative, **implementation of the Git
reader must not start**. If the owner prefers no Git subprocess at all, the reader would have to
parse packfiles and loose objects directly, a different and larger design.

## Evidence retained from the research (not a claim of verification)

Sources: branches `research/independent-review-gate-001` (head `fe6719e`) and
`feat/review-gate-impl-001a` (head `8aa6919`), both from `main@4a24f1a`, removed on
2026-12-09 after this consolidation. Commit ids are provenance only and become unreachable
once the branches are gone.

**Experimental implementation (not imported into `main`).** 39 files, 8,029 lines: 3,731 source,
3,800 tests. Experiment-reported results: 200 tests passing (`node --test`, Node 24.19, git
2.53.0, Linux only). The 200/200 was reproduced in an isolated copy on 2026-12-09; it shows the
experiment is internally consistent, not that the Gate is production-ready. Components:
secure Git object reader (about 500 lines), strict parsers, change-set identity and ancestry
walk (about 370), tree diff and conservative path matcher (about 400), signature/evidence
verifier (about 1,000), policy, anchor, tree helpers and plan/check (about 1,200). Only the first three
groups plus plan/check without signatures correspond to v1. The signature verifier belongs to
ADR-025 §4 and is not needed for v1.

**What independent reviews (fresh-context agents) found.**
- No reproducible false `PASS` inside the documented model after the last rounds.
- Each round, however, found a new edge bypass in path matching: case/NFD twins, NTFS trailing
  dot/space, hash-form 8.3 names (`LO8A3F~1.TXT`), substituted-character short names, default
  ignorable code points; plus a quadratic-matching availability problem. This led to the
  refuse-when-ambiguous rule above.
- Signed `INCOMPLETE` review ignored when an `APPROVE` existed (fixed, tested).
- Fixes of the last implementation round were verified by the experiment's own tests and
  one further independent round; earlier fix cycles of the first review (S-1…) were
  **not** independently re-reviewed.

**Adversarial vectors observed on git 2.53.0 (research branch experiment).** A hostile
`core.fsmonitor` ran even under `diff-tree`; `refs/replace` substituted the base; a forged
`commit-graph` made `merge-base --is-ancestor` answer wrongly; Git did not recheck object
hashes on `cat-file`/`rev-list`/`log`; a tree with two entries named `a` is accepted by
`cat-file`/`ls-tree` while `checkout` takes the last. All other vectors in the research were
`DESIGN_ONLY` (reasoned, not executed).

**Threat-model conclusions that still hold** (assumptions TA-1…TA-10 of the research):
- A local `PASS` is forgeable: the Developer controls the machine, files and any "anchor" file.
  A trust anchor pins policy digest but does not authenticate who supplied it, so a
  self-made anchor looks identical in output. Any future enforcement must rest on a record kept
  by the enforcing platform, not on a file or console text.
- MONOLITH cannot forbid a commit or merge; a local check is optional to an external Git flow.
- Between check and integration there is a TOCTOU window the Gate does not close.
- Key custody of `owner` and `human-reviewer` keys outside the Developer's UID is an unverified
  environmental assumption.
- Findings continuity needs external storage; a file in the Developer's hands is not a journal.
- Passing tests (`exitCode 0`) do not show the tests test anything; that is a review subject.

**Known limitations of the experiment.** Linux/POSIX only; SHA-1 only; no SHA-1 collision
detection; no real NTFS volume tested; `git` binary trusted not authenticated; scratch
directories leak if the process dies; class and prototype hardening of error types not
complete; no production wiring, CI, cross-platform or load testing; launcher identity and
anchors unverified.

**Unresolved requirements for any future enforcement (outside v1).** Trusted workflow
(clean clone, platform-provided SHAs, conditional ref update); trust-anchor storage and who
administers it; key custody; findings journal and storage choice (ADR-017 is itself still
`proposed`); round limits and attestation revocation; link to `finalize` (an ADR-022
amendment); treatment of commits that touch `.monolith/**`; generated-artifact policy;
Windows/macOS behaviour.

## Deliberately discarded

The 8,029-line experiment code and tests; the NTFS 8.3 emulator; the signature, policy-anchor
and findings-journal designs (retained only as the constraints above); the original
Russian-language draft ADRs and their companion decision brief, threat model and verification
report; the six-condition CI contract; the Local-vs-Trusted Enforcement matrix as a deliverable.
Rationale: none is needed for v1, and recreating them is cheaper than maintaining 8,000
unused lines. The requirement lists in section 5 are the specification the discarded
reader was built against, which is what a v1 implementation needs.

## Owner decisions still required

1. Approve (or replace) the proposed ADR-021 amendment in section 6 before any Git reader work.
2. Confirm the v1 outcome names in section 4.
3. Authorize a Story for v1 (none exists), including where its code lives and the CLI surface.
