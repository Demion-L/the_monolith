/**
 * Mission enrollment (Autonomous Execution Discipline) — Core semantics.
 *
 * `enrollMission` is the ONE operation that decides whether implementation work gets a Mission: it reuses the
 * Mission of the calling execution context, creates one when there is none, and refuses when ownership is
 * ambiguous. Host adapters (Claude Code hooks, a future Codex adapter, a CLI) only detect that implementation
 * began and call this. They hold no competing logic.
 *
 *  - Idempotent: the same context never gets a second Mission. Creation and lookup happen inside one locked
 *    `mutateState` critical section (the existing lock; no second lock manager), so N concurrent callers produce
 *    exactly one Mission.
 *  - Never captures a foreign Mission: only a Mission owned by the same (agent, worktree) is reused. Manual Missions
 *    and Missions of other worktrees are never joined, even when active on the same branch.
 *  - Sessions: the (agent, worktree) context owns the Mission; `sessionId` says which session is currently driving it.
 *    A NEW session id resumes it ONLY when the owner session is known to have ended (`owner.sessionEndedAt`, set by the
 *    host's SessionEnd event via `releaseSession`) and the displaced id is recorded in `owner.priorSessions`. A new id
 *    while the owner session is not known to have ended is a CONFLICT (a live session is never displaced silently);
 *    after a crash the operator confirms with an explicit `monolith mission handoff`. A session id that was already displaced and shows up again proves that two sessions are
 *    active at once: that is a CONFLICT, never a silent flip back. Assumption (host-dependent): a plain resume keeps the
 *    session id (Claude Code `--resume`/`--continue`; only `--fork-session`, `/clear` or a fresh start issue a new one), so
 *    a displaced id returning *after the displacing session ended* is also refused, and needs an explicit handoff.
 *    Liveness is not guessed: no heartbeat, no timeout; only an explicit end event or an explicit handoff transfers it.
 *  - Never invents history: the title states only what is known; no checkpoint, summary or decision is written.
 */

import { mutateState, readState, type StateReadTarget, type StateWriteTarget } from './state-keeper.js';
import { STORY_ID_RE, MAX_PREVIOUS_OWNERS, MAX_PRIOR_SESSIONS, type CoordinatoriumState, type Mission, type MissionOwner, type PreviousOwner, type PriorSession } from './types.js';
import { ValidationError, MissionNotFoundError, InvalidTransitionError } from './errors.js';
import type { ExecutionContext } from './context.js';
import { nextMissionId } from './mission.js';

/**
 * CREATED     a new Mission was registered for this context.
 * REUSED      the context's existing active Mission is used (no new record).
 * SKIPPED     nothing to enrol: the observed action is not implementation. State untouched.
 * CONFLICT    ownership is ambiguous (several candidates / a different story); an explicit choice is required.
 * UNAVAILABLE enrolment could not be performed (state unreadable, lock, write failure). Nothing is assumed.
 */
export type EnrollmentStatus = 'CREATED' | 'REUSED' | 'SKIPPED' | 'CONFLICT' | 'UNAVAILABLE';

export interface EnrollmentResult {
  status: EnrollmentStatus;
  missionId: string | null;
  reason: string;
  /** CONFLICT: the active Missions of this context that made the choice ambiguous. */
  candidates?: string[];
  /** REUSED across a restart: the previous session id recorded on the Mission. */
  resumedFromSession?: string;
}

export function enrollmentIdentity(ctx: ExecutionContext): string {
  return `${ctx.agent}@${ctx.worktree}`;
}

function validateContext(ctx: ExecutionContext): void {
  if (typeof ctx.agent !== 'string' || ctx.agent.trim() === '' || ctx.agent.length > 64) throw new ValidationError('"agent" must be a non-empty string of at most 64 characters');
  if (typeof ctx.worktree !== 'string' || ctx.worktree === '' || ctx.worktree.length > 4096) throw new ValidationError('"worktree" must be a non-empty path');
  if (typeof ctx.source !== 'string' || ctx.source === '' || ctx.source.length > 64) throw new ValidationError('"source" must be a non-empty string of at most 64 characters');
  if (ctx.storyId !== undefined && !STORY_ID_RE.test(ctx.storyId)) throw new ValidationError(`"storyId" must match ${STORY_ID_RE.source}`);
}

function owned(state: CoordinatoriumState, ctx: ExecutionContext): Mission[] {
  return Object.values(state.tactical.missions)
    .filter((m) => m.status === 'in_progress' && m.owner !== undefined && m.owner.agent === ctx.agent && m.owner.worktree === ctx.worktree)
    .sort((a, b) => a.startedAt.localeCompare(b.startedAt) || a.id.localeCompare(b.id));
}

type Decision = { kind: 'reuse'; mission: Mission } | { kind: 'takeover'; mission: Mission } | { kind: 'conflict'; candidates: Mission[]; reason: string } | { kind: 'create' };

/**
 * Active Missions of THIS worktree that belong to a different HOST agent (sequential multi-agent work in one worktree).
 * Only owners that carry a session id count: a session-less owner (a plain `monolith mission enroll` from a terminal) is
 * not another live agent and must not block a host's own enrolment (historic behaviour: the host gets its own Mission).
 */
function ownedByOtherAgent(state: CoordinatoriumState, ctx: ExecutionContext): Mission[] {
  return Object.values(state.tactical.missions)
    .filter((m) => m.status === 'in_progress' && m.owner !== undefined && m.owner.agent !== ctx.agent && m.owner.sessionId !== undefined && m.owner.worktree === ctx.worktree)
    .sort((a, b) => a.startedAt.localeCompare(b.startedAt) || a.id.localeCompare(b.id));
}

function decide(state: CoordinatoriumState, ctx: ExecutionContext): Decision {
  const mine = owned(state, ctx);
  if (mine.length === 0) {
    // Another agent (e.g. Claude Code after Codex) in the SAME worktree. A session-less caller (plain CLI) keeps the
    // historic behaviour. Otherwise: never a duplicate Mission, never a silent displacement. The other agent's Mission is
    // continued only when its session was reported ended; anything else is a CONFLICT that names the explicit handoff.
    const others = ctx.sessionId === undefined ? [] : ownedByOtherAgent(state, ctx);
    if (others.length === 0) return { kind: 'create' };
    const usable = others.filter((m) => (m.owner as MissionOwner).sessionEndedAt !== undefined && (ctx.storyId === undefined || m.storyId === undefined || m.storyId === ctx.storyId));
    if (others.length === 1 && usable.length === 1) return { kind: 'takeover', mission: usable[0] };
    const o = others[0].owner as MissionOwner;
    return {
      kind: 'conflict',
      candidates: others,
      reason: others.length === 1 && o.sessionEndedAt !== undefined
        ? `${others[0].id} of agent ${o.agent} in this worktree is linked to another story than ${ctx.storyId ?? 'the current one'}; finish it or hand it off explicitly`
        : `${others.map((m) => `${m.id} (agent ${m.owner?.agent ?? '?'}, session ${m.owner?.sessionId ?? 'UNKNOWN'})`).join(', ')} in this worktree ${others.length === 1 ? 'has not been reported as ended' : 'have not all been reported as ended'}; no second mission is created for the same worktree. ` +
          `If ${others.length === 1 ? 'that agent is' : 'those agents are'} gone, the owner confirms and runs \`monolith mission handoff ${others.length === 1 ? others[0].id : `<${others.map((m) => m.id).join('|')}>`} --agent ${ctx.agent} --session ${ctx.sessionId ?? '<id>'} --reason "..."\` for the one to continue`,
    };
  }
  if (ctx.storyId !== undefined) {
    const linked = mine.filter((m) => m.storyId === ctx.storyId);
    if (linked.length === 1) return { kind: 'reuse', mission: linked[0] };
    if (linked.length > 1) return { kind: 'conflict', candidates: linked, reason: `several active missions of this context are linked to ${ctx.storyId}` };
    return { kind: 'conflict', candidates: mine, reason: `this context already has an active mission not linked to ${ctx.storyId}; finish it or hand it off explicitly` };
  }
  if (mine.length === 1) return { kind: 'reuse', mission: mine[0] };
  return { kind: 'conflict', candidates: mine, reason: `several active missions belong to this context (${mine.map((m) => m.id).join(', ')}); finish the ones that should not continue with \`monolith mission finish <id> --result completed|cancelled\` until one is left` };
}

/**
 * How the calling session relates to the Mission's owner session.
 *  same      the owner session (or the caller supplied no session id: nothing to compare).
 *  adopt     the Mission has no session recorded yet; the caller's becomes the owner session. No displacement.
 *  resume    an unseen session id and the owner session is known to have ended: continuation.
 *  live-owner an unseen session id while the owner session has not been reported ended: refused, nothing is displaced.
 *  displaced the caller's id was superseded earlier (or released by a handoff) and is back: concurrent sessions.
 */
type SessionRelation = 'same' | 'adopt' | 'resume' | 'displaced' | 'live-owner';

function sessionRelation(owner: MissionOwner, sessionId: string | undefined): SessionRelation {
  if (sessionId === undefined || owner.sessionId === sessionId) return 'same';
  if (owner.priorSessions?.some((p) => p.sessionId === sessionId) || owner.previous?.some((p) => p.sessionId === sessionId)) return 'displaced';
  if (owner.sessionId === undefined) return 'adopt';
  return owner.sessionEndedAt !== undefined ? 'resume' : 'live-owner';
}

function sessionConflict(m: Mission, sessionId: string): EnrollmentResult {
  const owner = m.owner as MissionOwner;
  return {
    status: 'CONFLICT',
    missionId: null,
    candidates: [m.id],
    reason: `session ${sessionId} was already superseded on ${m.id}; session ${owner.sessionId ?? 'UNKNOWN'} is its current session, so two sessions of this worktree are active at once. ` +
      `Nothing was changed. To make this session the owner run \`monolith mission handoff ${m.id} --agent ${owner.agent} --session ${sessionId} --reason "..."\`; otherwise continue in session ${owner.sessionId ?? 'UNKNOWN'}.`,
  };
}

function liveOwnerConflict(m: Mission, sessionId: string): EnrollmentResult {
  const owner = m.owner as MissionOwner;
  return {
    status: 'CONFLICT',
    missionId: null,
    candidates: [m.id],
    reason: `${m.id} (${m.title}) is owned by ${owner.agent} in ${owner.worktree}, current session ${owner.sessionId ?? 'UNKNOWN'} (enrolled ${owner.enrolledAt}); that session has not been reported as ended, so this session ${sessionId} does not take it over. ` +
      `Nothing was changed. Safe actions: (1) continue in session ${owner.sessionId ?? 'UNKNOWN'}; (2) if that session is gone (crash, lost connection), the owner confirms and runs ` +
      `\`monolith mission handoff ${m.id} --agent ${owner.agent} --session ${sessionId} --from-session ${owner.sessionId ?? 'UNKNOWN'} --reason "..."\` (history and checkpoints are kept); (3) \`monolith mission current\` shows the state.`,
  };
}

function conflict(d: Extract<Decision, { kind: 'conflict' }>): EnrollmentResult {
  return { status: 'CONFLICT', missionId: null, reason: d.reason, candidates: d.candidates.map((m) => m.id) };
}

export function autoMissionTitle(ctx: ExecutionContext): string {
  const where = ctx.branch !== undefined ? `branch ${ctx.branch}` : 'a detached HEAD';
  const dir = ctx.worktree.split(/[\\/]/).filter(Boolean).pop() ?? ctx.worktree;
  return `Managed implementation (${ctx.agent}, worktree ${dir}, ${where})`;
}

/**
 * Enrol `ctx` in the Mission lifecycle. Never throws for operational failures: they come back as
 * `UNAVAILABLE` so an adapter can apply its explicit policy. Programming errors in the context are reported the
 * same way (the adapter must not crash the host).
 */
export async function enrollMission(target: StateWriteTarget, ctx: ExecutionContext): Promise<EnrollmentResult> {
  try {
    validateContext(ctx);
    if (ctx.intent === 'read') return { status: 'SKIPPED', missionId: null, reason: 'not an implementation action; no mission is registered for reading or discussion' };

    // Fast path (no lock, no write): the common repeated call from the same session.
    const quick = decide(await readState(target as StateReadTarget), ctx);
    if (quick.kind === 'reuse') {
      const rel = sessionRelation(quick.mission.owner as MissionOwner, ctx.sessionId);
      if (rel === 'same' && (ctx.sessionId === undefined || (quick.mission.owner as MissionOwner).sessionEndedAt === undefined)) return { status: 'REUSED', missionId: quick.mission.id, reason: 'active mission of this execution context' };
      // A refusal writes nothing, so a displaced session retrying on every tool call does not churn the state file.
      if (rel === 'displaced') return sessionConflict(quick.mission, ctx.sessionId as string);
      if (rel === 'live-owner') return liveOwnerConflict(quick.mission, ctx.sessionId as string);
    }

    const { result } = await mutateState(target, (draft): EnrollmentResult => {
      const d = decide(draft, ctx);
      if (d.kind === 'conflict') return conflict(d);
      if (d.kind === 'takeover') {
        // The previous agent's session ended; this agent continues the same Mission. The change of agent is recorded, never hidden.
        const m = d.mission;
        const cur = m.owner as MissionOwner;
        const now = new Date().toISOString();
        const previous: PreviousOwner[] = [...(cur.previous ?? [])];
        const p: PreviousOwner = { agent: cur.agent, worktree: cur.worktree, releasedAt: now, reason: `session ended; continued by agent ${ctx.agent}` };
        if (cur.sessionId !== undefined) p.sessionId = cur.sessionId;
        previous.push(p);
        const owner: MissionOwner = { agent: ctx.agent, worktree: ctx.worktree, source: ctx.source, enrolledAt: now, previous: previous.slice(-MAX_PREVIOUS_OWNERS) };
        if (ctx.sessionId !== undefined) owner.sessionId = ctx.sessionId;
        if (ctx.branch !== undefined) owner.branch = ctx.branch;
        const carried = [...(cur.priorSessions ?? []), ...(cur.sessionId !== undefined ? [{ sessionId: cur.sessionId, supersededAt: now, supersededBy: ctx.sessionId as string }] : [])];
        owner.priorSessions = carried.slice(-MAX_PRIOR_SESSIONS);
        m.owner = owner;
        m.updatedAt = now;
        return { status: 'REUSED', missionId: m.id, reason: `continued ${m.id} of agent ${cur.agent} (its session ended)`, ...(cur.sessionId !== undefined ? { resumedFromSession: cur.sessionId } : {}) };
      }
      if (d.kind === 'reuse') {
        const owner = d.mission.owner as MissionOwner;
        const rel = sessionRelation(owner, ctx.sessionId);
        if (rel === 'displaced') return sessionConflict(d.mission, ctx.sessionId as string);
        if (rel === 'live-owner') return liveOwnerConflict(d.mission, ctx.sessionId as string);
        let resumedFrom: string | undefined;
        // The same session came back after its end event (e.g. `--resume`): it is live again.
        if (rel === 'same' && owner.sessionEndedAt !== undefined && ctx.sessionId !== undefined) {
          delete owner.sessionEndedAt;
          d.mission.updatedAt = new Date().toISOString();
        }
        if (rel !== 'same') {
          const now = new Date().toISOString();
          if (rel === 'resume') {
            resumedFrom = owner.sessionId;
            const prior: PriorSession[] = [...(owner.priorSessions ?? []), { sessionId: owner.sessionId as string, supersededAt: now, supersededBy: ctx.sessionId as string }];
            owner.priorSessions = prior.slice(-MAX_PRIOR_SESSIONS);
          }
          owner.sessionId = ctx.sessionId;
          delete owner.sessionEndedAt;
          d.mission.updatedAt = now;
        }
        return { status: 'REUSED', missionId: d.mission.id, reason: 'active mission of this execution context', ...(resumedFrom !== undefined ? { resumedFromSession: resumedFrom } : {}) };
      }
      const id = nextMissionId(draft.tactical.missions);
      const now = new Date().toISOString();
      const owner: MissionOwner = { agent: ctx.agent, worktree: ctx.worktree, source: ctx.source, enrolledAt: now };
      if (ctx.sessionId !== undefined) owner.sessionId = ctx.sessionId;
      if (ctx.branch !== undefined) owner.branch = ctx.branch;
      const mission: Mission = { id, title: autoMissionTitle(ctx), system: 'autonomous', status: 'in_progress', startedAt: now, updatedAt: now, summary: null, owner };
      if (ctx.storyId !== undefined) mission.storyId = ctx.storyId;
      draft.tactical.missions[id] = mission;
      return { status: 'CREATED', missionId: id, reason: 'first implementation action of this execution context' };
    });
    return result;
  } catch (err) {
    return { status: 'UNAVAILABLE', missionId: null, reason: err instanceof Error ? `${err.name}: ${err.message}`.slice(0, 600) : 'unknown error' };
  }
}

/** Read-only: the active Missions this context owns (for session start, `mission current`, Stop). */
export async function currentMissions(target: StateReadTarget, ctx: Pick<ExecutionContext, 'worktree'> & Partial<ExecutionContext>): Promise<Mission[]> {
  const state = await readState(target);
  return Object.values(state.tactical.missions)
    .filter((m) => m.status === 'in_progress' && m.owner !== undefined && m.owner.worktree === ctx.worktree)
    .sort((a, b) => a.startedAt.localeCompare(b.startedAt) || a.id.localeCompare(b.id));
}

/**
 * Explicit transfer of an in_progress Mission to `ctx`. The only way to take over another context's Mission (or
 * to adopt an unowned one). It requires a reason, appends the previous owner to the record and writes nothing
 * else: no checkpoint, no summary.
 */
export async function handoffMission(target: StateWriteTarget, missionId: string, ctx: ExecutionContext, reason: string, opts: { expectedSession?: string } = {}): Promise<Mission> {
  validateContext(ctx);
  const why = typeof reason === 'string' ? reason.trim() : '';
  if (why === '') throw new ValidationError('a handoff requires a non-empty reason');
  if (why.length > 1000) throw new ValidationError('"reason" must be at most 1000 characters');
  const { result } = await mutateState(target, (draft) => {
    const m = draft.tactical.missions[missionId];
    if (!m) throw new MissionNotFoundError(missionId);
    if (m.status !== 'in_progress') throw new InvalidTransitionError(`Mission "${missionId}" is "${m.status}"; only an in_progress mission can be handed off`);
    const cur = m.owner;
    // Retry of a handoff that already happened: the target is the owner now. Nothing to do, nothing appended.
    if (cur !== undefined && cur.agent === ctx.agent && cur.worktree === ctx.worktree && cur.sessionId === ctx.sessionId) {
      // A reported end is cleared (the session is back); no self-entry is added to the history.
      if (cur.sessionEndedAt !== undefined) {
        delete cur.sessionEndedAt;
        m.updatedAt = new Date().toISOString();
      }
      return m;
    }
    // Compare-and-swap: the caller names the session it believes it is replacing; a different current owner means the situation changed.
    if (opts.expectedSession !== undefined && cur?.sessionId !== opts.expectedSession) {
      throw new InvalidTransitionError(`Mission "${missionId}" is now owned by session ${cur?.sessionId ?? 'UNKNOWN'}, not ${opts.expectedSession}; the handoff was refused and nothing was changed. Re-check with \`monolith mission current\`.`);
    }
    const now = new Date().toISOString();
    const previous: PreviousOwner[] = [...(m.owner?.previous ?? [])];
    if (m.owner !== undefined) {
      const p: PreviousOwner = { agent: m.owner.agent, worktree: m.owner.worktree, releasedAt: now, reason: why };
      if (m.owner.sessionId !== undefined) p.sessionId = m.owner.sessionId;
      previous.push(p);
    }
    const owner: MissionOwner = { agent: ctx.agent, worktree: ctx.worktree, source: ctx.source, enrolledAt: now };
    if (ctx.sessionId !== undefined) owner.sessionId = ctx.sessionId;
    if (ctx.branch !== undefined) owner.branch = ctx.branch;
    if (previous.length > 0) owner.previous = previous.slice(-MAX_PREVIOUS_OWNERS);
    // Sessions displaced earlier stay excluded; the session being handed the Mission is, by this explicit act, not.
    const carried = (m.owner?.priorSessions ?? []).filter((p) => p.sessionId !== ctx.sessionId);
    if (carried.length > 0) owner.priorSessions = carried;
    m.owner = owner;
    m.updatedAt = now;
    return m;
  });
  return result;
}

/**
 * The host reported that `sessionId` ended. Marks the owner session of this worktree's Missions as ended, which is the
 * evidence a later session needs to continue them. Only the CURRENT owner session is marked: a session that was already
 * superseded or handed off ending afterwards changes nothing. Never throws for a missing Mission; returns the ids marked.
 */
export async function releaseSession(target: StateWriteTarget, ctx: Pick<ExecutionContext, 'worktree' | 'sessionId'>): Promise<string[]> {
  if (ctx.sessionId === undefined) return [];
  const sid = ctx.sessionId;
  // Read-only pre-check: most session ends have nothing to mark, and must not take the lock or rewrite state.
  const pre = await readState(target as StateReadTarget);
  if (!Object.values(pre.tactical.missions).some((m) => m.status === 'in_progress' && m.owner?.worktree === ctx.worktree && m.owner.sessionId === sid && m.owner.sessionEndedAt === undefined)) return [];
  const { result } = await mutateState(target, (draft) => {
    const ids: string[] = [];
    for (const m of Object.values(draft.tactical.missions)) {
      const o = m.owner;
      if (m.status !== 'in_progress' || o === undefined || o.worktree !== ctx.worktree || o.sessionId !== sid || o.sessionEndedAt !== undefined) continue;
      const now = new Date().toISOString();
      o.sessionEndedAt = now;
      m.updatedAt = now;
      ids.push(m.id);
    }
    return ids;
  });
  return result;
}
