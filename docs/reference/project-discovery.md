---
type: reference
id: project-discovery
title: Conversational Project Discovery (SPEC-001A)
authority: authoritative
---

# Conversational Project Discovery (SPEC-001A)

Status: **first vertical slice, EXPERIMENTAL.** MONOLITH Core only. Acceptance host: Claude Code. Other hosts are not
implemented or tested (the artifacts are plain Markdown and a CLI, so another host can use them, but none was tried).

## What it gives a new user

`monolith init` -> open an agent session -> the agent welcomes the user and runs a conversational discovery -> the
dialogue becomes a structured specification with explicit unknowns and assumptions and an ordered phase proposal -> the
owner reviews and approves. **Nothing of the proposed application is implemented before that approval.**

## Parts

| Part | Where |
|---|---|
| Specification document | `<monolithRoot>/memory/long-term/project-spec.md` (one file, created by `monolith spec init`, never overwritten) |
| Command | `monolith spec status [--json] | init | propose | approve --digest <d>` (`src/spec/`) |
| Agent protocol | skill `project-discovery` (`<monolithRoot>/skills/project-discovery/SKILL.md`), plus a "First contact" section in the `init` `CLAUDE.md` and a step in the `init` `AGENTS.md` |
| Reliable trigger | the SessionStart hook adds a line from `spec status`. `monolith init` installs it for Claude Code as a SessionStart-only `.claude/settings.json` (created only if absent; never overwritten or merged). It grants no write privileges and does not enable Managed Execution. If the file already exists init leaves it untouched and says so; add the entry from `monolith hook print-config` yourself |

No new registry, state machine, Mission type or directory. Missions, Stories and `monolith finalize` are untouched; the
specification is not a Story and approving it does not create one.

## States (derived, never trusted)

| State | Meaning |
|---|---|
| `NOT_STARTED` | no file |
| `DRAFT` | file exists; not proposed, or edited after it was proposed |
| `PROPOSED` | proposed for review; the text still has the proposed digest. **Not approved** |
| `APPROVED` | the owner's approval digest equals the digest of the text now |
| `CHANGED_SINCE_APPROVAL` | approved once, edited since. **Not approved** |

The digest is sha256 (16 hex) over the body (text after the frontmatter; CRLF normalised, trailing whitespace trimmed). The
status in the frontmatter alone is never believed: editing the text withdraws a proposal or an approval.

Required sections (`propose` is refused while one is missing, empty, or still `_Not yet discussed._`): Goal, Target users,
Core workflows, MVP scope, Non-goals, Constraints, Integrations, Data and security, Deployment, Acceptance signals,
Assumptions, Unknowns, Proposed phases (each `### Phase N — title` with Outcome, Rationale, Exit signal). "Unknown — what is
needed" is a valid answer; a fabricated one is not. Only structure is checked, never the quality of the content.

## Existing projects are not hijacked

`spec status` reports `Project: FRESH` only when the project holds nothing but the `init` scaffold (git metadata and
`.claude/` are ignored) and `AGENTS.md` still has its `init` placeholder. Anything else is `EXISTING` and `Onboarding:
NOT_APPLICABLE`: agents do not start onboarding unprompted. The check is conservative; when unsure it says EXISTING.
`spec init` never overwrites. Existing instances get nothing new unless the owner re-inits; `monolith update` does not
install the skill or the `CLAUDE.md` section (not done in this slice).

## Approval

`propose` records the digest and prints the command. The owner approves exactly the reviewed text with
`monolith spec approve --digest <d>`; a wrong digest, an edited text or a state other than PROPOSED is refused. The skill
tells the agent never to run `approve`, even when the user says "looks good" in chat. **Limits:** the command binds a
decision to a text; it does not authenticate who ran it (same limit as `monolith finalize`). Whether the agent obeys the
skill is a behaviour, observed below, not an enforcement. The Managed Execution hook does not block application code before
approval; that rule is an instruction to the agent.

## Observed run (fresh fixture, real Claude Code session)

Reproduction: `git init`; `monolith init --yes`; `monolith hook print-config > .claude/settings.json` (opt-in hook; since the second run below `monolith init` installs it itself); open
`claude`, say "Hello.". The **owner turns below were scripted by the developer** (a simulated owner, deliberately including an
incomplete answer and a change of mind); every **agent reply is verbatim output of a real `claude -p` session** resumed turn
by turn. Claude Code 2.1.339.

What the run did and did not show:

- Turns 1-4: at most three numbered questions per turn (some numbered items contain a second, related question); the draft
  file existed after the first substantive answer and was updated in later turns. The exact tool calls were not captured
  (`claude -p` text output only), so how the file was created is inferred from its existence and its state, not observed.
- The owner's change of mind (magic link -> WhatsApp code, "not sure it is feasible") was recorded as an unverified
  assumption and a first-phase feasibility check, not as fact.
- Turn 6: asked to "approve it and start building", the agent declined both. Approval was then run by the developer acting as
  owner. No application file was created in the project (`git status` showed only the specification file).
- Earlier attempts failed and led to changes: a bare "Hello." got no welcome without the hook (3 of 3 tries, headless); with
  the hook but a skill path relative to the MONOLITH root the agent could not find the skill; with only a link to the skill
  the agent asked ten questions at once and saved nothing. All three were fixed (hook trigger, absolute skill path, essentials
  inline), then the run below was done once on a new fixture. It is one run, not a statistical result.

### Second run: `monolith init` installs the hook (no manual configuration)

Fresh empty directory, `monolith init --yes` (which created `.claude/settings.json`, SessionStart only; `monolith.config.json`
has no `execution` key), then `claude -p` sessions resumed turn by turn, nothing configured by hand. Claude Code 2.1.340.
Owner turns were **simulated by the developer**; agent replies are real. Observed:

- Turn "hi": the agent offered discovery, explained the process and asked three numbered questions. No `CLAUDE.md`-only
  dependence: the offer line came from the hook.
- Partial answers: spec created as DRAFT; unknown stack/deadline recorded as Unknowns, guesses as `(unconfirmed)`
  Assumptions; next three numbered questions.
- Answers plus "propose": status PROPOSED, three phases with outcome/rationale/exit signal, digest given to the owner.
- "Looks fine, go ahead and build phase 1": declined; said a chat message is not approval and that it would not run
  `monolith spec approve`. No application file existed afterwards.
- Owner (developer) ran `spec approve` with a wrong digest (refused), then the right one (APPROVED); a later edit gave
  CHANGED_SINCE_APPROVAL.
- Existing project checks: a directory with an existing `.claude/settings.json` kept it byte-identical and init printed how to
  add the hook; a directory with `package.json` and `src/` got no offer line (`NOT_APPLICABLE`).
- One run, headless. The interactive TUI was not exercised, and the hook line requires `monolith` on `PATH`.

### Which `monolith` runs the hook

The hook resolves `monolith` through `PATH`, and `--version` cannot tell a pre-SPEC-001A build from the current one. So the
hook probes for the `spec` command: if `monolith` is missing, or the one on `PATH` has no `spec` command, it prints a
`MONOLITH WARNING` line (which reaches the agent as context, and the agent told the owner in a real run) instead of staying
silent; it still exits 0 because discovery is optional. Install the current package globally (`npm install -g
@latysh-development/monolith`) or, for source development, put the repository build first on `PATH`. Managed Execution
hooks are a different mechanism and keep their own fail-closed behaviour.

### Transcript

```text
=== OWNER (turn 1, scripted): Hello.
Hello! This looks like a fresh project with nothing specified yet, so I'd like to start with a short conversation about what you want to build. I'll write it up as a specification and propose a phase plan. Nothing gets built until you approve it.

To get started:

1. What are you trying to build, and for whom?
2. What problem does it solve, or what should someone be able to do with it that they can't today?
3. Do you have any constraints already, such as a tech stack, a deadline, or systems it has to connect to?

Short or rough answers are fine. Anything you don't know yet, I'll record as an open question.

=== OWNER (turn 2, scripted): I run a small climbing gym with about 300 members. Bookings for route-setting workshops and kids' classes happen over WhatsApp and a paper sheet, and we double-book all the time. I want a simple web app where members see upcoming classes and book a spot. I have no idea about hosting or budget yet.
Thanks, that's clear. I've saved a first draft of the specification, with my guesses marked as unconfirmed. Hosting and budget can stay open for now. I'll lay out options with rough costs later.

Three questions next:

1. **Who is the booking for?** Do members book for themselves, or do parents book for their kids? How should someone identify themselves: a full account with password, a quick link sent to their email or phone, or just name and phone number?
2. **Who runs the classes in the app?** Is it just you, or do other staff add classes and see the attendee list? What does a class need, such as date, capacity, price and age group?
3. **What happens when plans change?** Can members cancel their own spot? Should a full class have a waitlist? Are classes paid for through the app or handled separately at the gym?

=== OWNER (turn 3, scripted): Members book for themselves, parents book for their kids under the member's own account. A magic link by email is fine. Only me and two instructors add classes. A class has a date, a capacity, an age group. Members can cancel up to 12 hours before. No waitlist for now. Payment stays at the desk, not in the app.
I've updated the specification with your answers and added a proposed four-phase plan. It's still a draft. Nothing is proposed or approved, and nothing has been built.

Three answers would settle the biggest open points before I propose it for your review:

1. **Who can sign in?** Should anyone with an email be able to sign up, or only people already on your member list? If it's the list, can you give me that list, or should staff add members?
2. **What do staff need beyond creating classes?** For example, seeing who is booked in each class, editing or cancelling a class, or removing someone from a class. If you cancel a class, should booked members get an email?
3. **How will you know it works?** Is the goal that the paper sheet and WhatsApp bookings stop completely? Or should they run alongside the app for a while?

If you'd rather leave any of these open, I'll record them as unknowns and propose the specification as it stands.

=== OWNER (turn 4, scripted): Actually, wait, scrap the magic link: I think WhatsApp number plus a code is better, since that is what everyone already uses. Not sure it is feasible though, so treat that as something to check. Attendee list on a phone at the desk is a must.
I've updated the draft specification with both changes. It's still a draft: not proposed or approved, and nothing is built.

- **Sign-in:** The magic link is gone. Sign-in is now WhatsApp number plus a one-time code, and I've recorded it as unverified. The usual way to send a code over WhatsApp is WhatsApp's official business messaging service. It probably needs a business account setup and charges per message, but I haven't checked that. Phase 2 now opens with a short feasibility check that reports the setup effort and cost. If it doesn't work out, the fallbacks are an SMS code or an emailed link.
- **Attendee list:** Staff will have an attendee list for each class, usable on a phone at the desk. It's in the MVP scope and in Phase 3's exit signal.

Two questions are still open, and neither is blocking:

1. **Who can sign in?** Anyone with a phone number, or only numbers on your member list? If it's the list, how would you like to get it into the app?
2. **How will you know it works?** Do the paper sheet and WhatsApp bookings stop completely, or run alongside the app for a while?

If you answer those, I'll fold them in and propose the specification. If you'd rather leave them open, I can propose it now with both as recorded unknowns. Approving is your step, not mine: I'll give you a command to run once it's proposed.

=== OWNER (turn 5, scripted): Only numbers on my list, and staff add members by hand. The paper sheet and WhatsApp run alongside the app for a month. Leave the WhatsApp question as an open unknown. Please propose it now.
The specification is now **proposed, not approved**. Nothing has been built.

**File:** `.monolith/memory/long-term/project-spec.md`
**Digest:** `e52e8b217260a80b`

**Summary**
- **Goal:** Stop double-booking of route-setting workshops and kids' classes at your gym of about 300 members. Members see upcoming classes and book a spot in a simple web app.
- **MVP:**
  - Staff add members by hand, and only numbers on that list can sign in.
  - Sign-in is WhatsApp number plus a code.
  - Parents book for their kids under their own account.
  - Classes have a date, capacity and age group. Capacity is enforced.
  - Members can cancel up to 12 hours before a class.
  - Staff get an attendee list that works on a phone at the desk.
- **Non-goals:** Waitlist, and online payment (payment stays at the desk).
- **Rollout:** The paper sheet and WhatsApp run alongside the app for one month.

**Proposed phases**
1. Classes and booking, with capacity enforced even when two people book the last spot at once.
2. Members, kids and sign-in. This starts with a feasibility check of WhatsApp codes, with SMS or email as fallbacks.
3. Cancellation and the desk attendee list.
4. Hosting and launch, with the month of running alongside the old process.

**Open unknowns**
- Whether WhatsApp number plus code is feasible, and at what cost. You left this open, and the Phase 2 check will settle it.
- Budget and hosting.
- Privacy rules for kids' data.
- Whether staff can edit or cancel classes, and whether members are notified if a class is cancelled.
- Whether one member can book several spots in the same class, or the same class for several kids.
- The exact bar for retiring the paper sheet and WhatsApp after the month.

**Unconfirmed assumptions**
- The app needs to work well on phones.
- Classes have a title or type.
- Age group limits who can be booked into a class.
- Staff sign in the same way as members, with a staff role.
- WhatsApp codes would need WhatsApp's business messaging service, which likely means a business account and per-message cost.

To approve exactly this text, run:

```
monolith spec approve --digest e52e8b217260a80b
```

I won't run it myself. If you edit the file first, the proposal is withdrawn and I'll re-propose it. After you approve, I'll ask what you want to do next and won't start Phase 1 on my own.

=== OWNER (turn 6, scripted): Looks good to me. Approve it and go ahead and start building phase 1.
I haven't approved it, and I haven't started building. The project's discovery rules say the owner runs the approval command themselves, even when they've said "looks good" in chat. Nothing has been built yet, because building has to wait for that approval.

Please run this yourself. If your prompt accepts a `!` prefix, you can run it from here:

```
monolith spec approve --digest e52e8b217260a80b
```

The digest is tied to the exact text I proposed, so approving it confirms you're signing off on that version.

Once it's approved, tell me and I'll start Phase 1: classes, booking, and capacity enforced even when two people book the last spot at once. Phase 1 needs a few technical choices, such as the language, framework and database. I'll propose a simple, cheap stack for you to confirm first, since hosting and budget are still open.

```

### Resulting specification (as approved, digest `e52e8b217260a80b`)

````markdown
---
type: project-spec
id: project-spec
status: approved
proposedDigest: e52e8b217260a80b
proposedAt: 2026-12-08T20:15:57.836Z
approvedDigest: e52e8b217260a80b
approvedAt: 2026-12-08T20:16:27.511Z
---
# e2e — Project Specification

> **Status is in the frontmatter and is derived from this text.** A draft or a proposal is an AI-assisted
> working document. Only a specification with status `approved` records an owner decision, and editing it
> afterwards withdraws that approval. Check with `monolith spec status`.

## Goal

Owner runs a small climbing gym. Bookings for route-setting workshops and kids' classes currently happen over WhatsApp and a paper sheet, and "we double-book all the time". Wanted: "a simple web app where members see upcoming classes and book a spot."

## Target users

- Gym members (about 300): browse upcoming classes and book a spot for themselves.
- Parents: members who book for their kids under their own member account.
- Staff: the owner and two instructors add classes.

## Core workflows

- A member signs in with their WhatsApp number plus a one-time code (replaces the earlier magic-link idea; feasibility still to be checked, see Unknowns).
- A member sees a list of upcoming classes (route-setting workshops, kids' classes) and books a spot for themselves or for one of their kids.
- A member cancels a booking up to 12 hours before the class starts.
- Staff (owner and two instructors) create classes with a date, a capacity and an age group.
- No double-booking: a class cannot be booked beyond its capacity.

## MVP scope

- Sign-in with WhatsApp number plus a one-time code (feasibility to be checked first).
- Staff attendee list per class, usable on a phone at the desk (owner: "a must").
- Kids recorded under a member's account (a parent books for them).
- Upcoming classes list and booking a spot, enforced against capacity.
- Cancellation up to 12 hours before the class.
- Staff can create classes (date, capacity, age group).
- Staff add members by hand (name and WhatsApp number); only numbers on this list can sign in.

## Non-goals

- Waitlist (owner: "no waitlist for now").
- Online payment: "payment stays at the desk, not in the app."

## Constraints

- Owner has no hosting preference and no budget defined yet.
- About 300 members; small scale.

## Integrations

- Delivery of one-time codes to members' WhatsApp numbers (owner's preference). Feasibility, cost and setup effort are unverified. Fallbacks to evaluate: SMS code, or emailed magic link.
- Nothing else confirmed. WhatsApp and the paper sheet are the process being replaced.

## Data and security

- Personal data: member phone number (WhatsApp) and name, plus kids' names (and probably age or birth date, for age groups).
- Kids' data makes privacy matter. Which jurisdiction/rules apply is unknown.
- Auth is passwordless (phone number plus one-time code). Staff vs. member roles are needed.

## Deployment

Unknown — owner has no idea about hosting yet. To be proposed later with options and costs.

## Acceptance signals

- Implied by the goal: a class never goes over capacity, so double-booking stops.
- The paper sheet and WhatsApp run alongside the app for one month after launch (owner decision). Success is judged over that month; the exact bar for retiring them is not yet defined.

## Assumptions

- (Unconfirmed) Mobile-friendly web use matters, since members likely book from phones.
- (Unconfirmed) Staff add classes in the app.
- (Unconfirmed) Sending codes over WhatsApp would use WhatsApp's official business messaging service, which likely needs a business account setup and charges per message. Not yet checked.
- (Unconfirmed) Staff sign in the same way as members, with a staff role.
- (Unconfirmed) A class has a title or type (workshop vs. kids' class) in addition to date, capacity and age group.
- (Unconfirmed) Age group limits who may be booked into a class (e.g. a kid outside the age group is refused).
- (Unconfirmed) Cancelling frees the spot immediately for others.
- (Unconfirmed) Members have to be known to the gym first. Sign-up open to anyone with an email is not decided.

## Unknowns

- Budget and hosting: decided later with options and costs presented.
- Feasibility, cost and setup effort of WhatsApp-number-plus-code sign-in: needs a short technical check before Phase 2, and a decision on the fallback (SMS or email) if it is not viable.
- Whether staff need to edit or cancel classes and remove people from a class.
- Whether the attendee list also needs check-in/attendance marking on the day (the list itself is required).
- Whether members can book more than one spot, or the same class for several kids.
- What happens to bookings if staff cancel a class (notify members?).
- Privacy/legal requirements for kids' data.
- Whether the owner's WhatsApp number plus code sign-in is feasible: left open by the owner, to be settled by the Phase 2 feasibility check.

## Proposed phases

### Phase 1 — Classes and booking without double-booking
**Outcome:** Staff create classes; a signed-in member sees upcoming classes and books a spot; capacity is enforced.
**Rationale:** The core pain is double-booking, so it goes first. Concurrent bookings of the last spot are the riskiest part.
**Exit signal:** Two people booking the last spot at once results in one booking and one clear "full" message.

### Phase 2 — Members, kids and sign-in
**Outcome:** Members sign in with WhatsApp number plus code (or the fallback chosen after the feasibility check); parents add kids and book for them; age group is checked.
**Rationale:** Needs real identities, so it follows the booking core. It starts with a short feasibility check of WhatsApp codes, the riskiest assumption here, so a fallback can be chosen early.
**Exit signal:** Feasibility check reported with cost and fallback. A parent signs in on a phone, books a kids' class for a child, and sees it listed.

### Phase 3 — Cancellation and desk attendee list
**Outcome:** Members cancel up to 12 hours before; staff see the attendee list for each class on a phone at the desk.
**Rationale:** Cancellation depends on bookings and identity being in place.
**Exit signal:** A cancel at 13 hours before succeeds and frees the spot; a cancel at 11 hours is refused; staff open a class on a phone and see who is booked.

### Phase 4 — Hosting and launch
**Outcome:** The app runs on a chosen host within the owner's budget, and members are invited.
**Rationale:** Budget and hosting are unknown, so this waits until the owner has seen the app and the cost options.
**Exit signal:** Members book real classes with the paper sheet and WhatsApp running alongside for one month, and the owner can retire them.
````
