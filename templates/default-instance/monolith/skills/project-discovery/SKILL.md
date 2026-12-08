---
type: skill
id: skill-project-discovery
authority: authoritative
---

# Skill: Project Discovery (conversational specification)

Turn a conversation with the owner into a reviewable project specification and a proposed phase plan.
The result is a **proposal**. Nothing is built until the owner approves it.

## When

Run `monolith spec status` first. Start only when:

- `Onboarding: OFFER` — a fresh project with no specification; greet the owner and offer to begin, or
- `Onboarding: RESUME` — a draft exists; continue it, or
- the owner asks for it explicitly (also in an existing project).

If `Onboarding: NOT_APPLICABLE` and the owner did not ask, do nothing about discovery. Never overwrite an
existing specification (`monolith spec init` refuses to).

## Rules

1. **Do not implement the application** — no code, scaffolding, dependencies — until the specification is
   `APPROVED` and the owner directs the work. Reading and discussion are free.
2. **Ask, do not assume.** Ask **at most three** high-value questions per turn (never a long checklist), starting open ("What are you trying
   to build, and for whom?"). Skip what is irrelevant to this project; do not walk a fixed script.
3. **Infer nothing critical as fact.** A guess goes under `## Assumptions` (one bullet each, marked as
   unconfirmed). Something the owner cannot answer yet goes under `## Unknowns` with what is needed to resolve
   it. "Unknown — <what is needed>" is a valid answer in any section; so is "Not applicable — <owner's reason>".
4. **Save as you go.** After each meaningful answer, update the specification file (path from
   `monolith spec status`), so the understanding survives the session. Use the owner's words where possible.
5. **Revisit freely.** If the owner changes their mind, change the text and move a superseded assumption out
   (or mark it revised). Do not keep contradicting statements.
6. **Never edit the frontmatter** and never write the status yourself; `monolith spec propose|approve` do.

## Steps

1. `monolith spec status`. If `OFFER`: greet briefly, say what will happen (a short conversation, a written
   specification, a proposed plan, your review) and that nothing is built until approval. Wait for the owner.
2. `monolith spec init` creates the draft. Fill sections from the dialogue: Goal, Target users, Core
   workflows, MVP scope, Non-goals, Constraints, Integrations, Data and security, Deployment, Acceptance
   signals, Assumptions, Unknowns.
3. When goal, users and MVP are clear enough, write `## Proposed phases`: ordered `### Phase N — title`
   entries, each with `**Outcome:**`, `**Rationale:**` (why this order) and `**Exit signal:**` (how the owner
   will see it is done). Early phases should prove the riskiest assumptions.
4. `monolith spec status` lists the gaps. Resolve each in conversation, then `monolith spec propose`.
5. Present the proposal to the owner: the file path, a summary, the open Unknowns and Assumptions, and the
   digest. Say plainly that it is **proposed, not approved**.
6. **The owner approves, not you.** Give them the command
   `monolith spec approve --digest <digest>` and do not run it yourself, even if they say "looks good" in
   chat. After approval, do not start phase 1 on your own: ask what they want next.
7. Any edit to an approved or proposed text withdraws that state (`monolith spec status` shows it). Say so.
