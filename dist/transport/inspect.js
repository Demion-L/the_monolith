/**
 * Project self-inspection for the MCP surface (MONOLITH-SELF-001). STRICTLY READ-ONLY.
 *
 * Reuses the existing read services (`readDashboardModel`, `listEvidence`, `buildGovernanceReport`,
 * `readProjectFile`) and adds no storage. Artifacts are addressed by ID only: an ID is validated by a
 * strict pattern and then looked up in what the existing readers list; it is never turned into a path.
 * Git is read through ONE fixed set of argument vectors (no caller-supplied argument, no shell) with the
 * same safe config as `brief`/`handover`. Only aggregates and project-relative paths cross this boundary:
 * no absolute path, no file name from the working tree, no raw git output.
 */
import { execFileSync } from 'child_process';
import { createHash } from 'crypto';
import { basename } from 'path';
import { SAFE_CONFIG, SAFE_ENV } from '../brief/git-signals.js';
import { maskNonContent } from '../brief/markdown-context.js';
import { buildGovernanceReport } from '../governance/check.js';
import { listEvidence } from '../handover/evidence.js';
import { readDashboardModel, STORY_INDEX_REL, MAX_STORY_INDEX_BYTES } from '../readmodel/index.js';
import { MAX_ADR_BYTES } from '../readmodel/knowledge.js';
import { readProjectFile } from '../root/index.js';
export const MAX_LIST_ITEMS = 100;
export const DEFAULT_LIST_ITEMS = 50;
export const MAX_CONTENT_CHARS = 40_000;
export class InspectError extends Error {
    code;
    constructor(code, message) {
        super(message);
        this.code = code;
        this.name = 'InspectError';
    }
}
const STORY_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9 ._+-]{0,63}$/;
const ADR_ID_PATTERN = /^ADR-\d{3,6}$/;
const EVD_ID_PATTERN = /^EVD-\d{4,9}$/;
function checkId(v, re, what) {
    if (typeof v !== 'string' || !re.test(v))
        throw new InspectError('INVALID_INPUT', `${what} is not a valid identifier.`);
    return v;
}
function limitOf(v) {
    if (v === undefined)
        return DEFAULT_LIST_ITEMS;
    if (typeof v !== 'number' || !Number.isInteger(v) || v < 1)
        throw new InspectError('INVALID_INPUT', 'limit must be a positive integer.');
    return Math.min(v, MAX_LIST_ITEMS);
}
function page(all, limit) {
    return { items: all.slice(0, limit), total: all.length, truncated: all.length > limit };
}
function bounded(text) {
    return text.length <= MAX_CONTENT_CHARS
        ? { content: text, truncated: false, chars: text.length }
        : { content: text.slice(0, MAX_CONTENT_CHARS), truncated: true, chars: text.length };
}
const sha = (s) => createHash('sha256').update(s).digest('hex').slice(0, 16);
export class ProjectInspector {
    projectRoot;
    now;
    constructor(projectRoot, now = () => new Date()) {
        this.projectRoot = projectRoot;
        this.now = now;
    }
    // ---- Stories -------------------------------------------------------------------------------------------
    storyIndex() {
        const model = readDashboardModel(this.projectRoot);
        const view = model.storyIndex?.data;
        const monolithRoot = model.projectOverview.data?.monolithRoot;
        if (!view || !monolithRoot)
            throw new InspectError('SOURCE_UNAVAILABLE', 'the story index is not available.');
        const storyToMissions = new Map();
        for (const m of model.history?.data?.missions ?? []) {
            if (m.storyId)
                storyToMissions.set(m.storyId, [...(storyToMissions.get(m.storyId) ?? []), m.id]);
        }
        return { stories: view.stories, monolithRoot, storyToMissions };
    }
    listStories(args) {
        const limit = limitOf(args.limit);
        const status = args.status;
        if (status !== undefined && typeof status !== 'string')
            throw new InspectError('INVALID_INPUT', 'status must be a string.');
        const { stories, monolithRoot, storyToMissions } = this.storyIndex();
        const want = typeof status === 'string' ? status.trim().toLowerCase() : null;
        const rows = stories
            .filter((s) => want === null || (s.status.value ?? '').toLowerCase().includes(want))
            .map((s) => ({
            id: s.id,
            title: s.title,
            status: s.status.value,
            statusProvenance: 'REPORTED',
            idStatus: s.idStatus,
            date: s.date,
            missions: storyToMissions.get(s.id) ?? [],
            path: `${monolithRoot}/${STORY_INDEX_REL}`,
        }));
        return {
            ...page(rows, limit),
            scope: 'Stories declared in story-index.md (finalized work). Dependencies are not recorded in the index.',
        };
    }
    getStory(args) {
        const id = checkId(args.id, STORY_ID_PATTERN, 'id');
        const { stories, monolithRoot, storyToMissions } = this.storyIndex();
        const matches = stories.filter((s) => s.id === id);
        if (matches.length === 0)
            throw new InspectError('NOT_FOUND', 'no such story.');
        const path = `${monolithRoot}/${STORY_INDEX_REL}`;
        const read = readProjectFile(this.projectRoot, path, { maxBytes: MAX_STORY_INDEX_BYTES, allowEmpty: true, strictUtf8: true });
        if (!read.ok)
            throw new InspectError('SOURCE_UNAVAILABLE', 'the story index could not be read.');
        const sections = storySections(read.content, id);
        const first = matches[0];
        const body = bounded(sections.join('\n\n---\n\n'));
        return {
            id,
            title: first.title,
            lifecycleState: first.status.value,
            statusProvenance: 'REPORTED',
            idStatus: matches.length > 1 ? 'duplicate' : 'unique',
            date: first.date,
            phase: first.phase,
            missions: storyToMissions.get(id) ?? [],
            description: body.content,
            descriptionTruncated: body.truncated,
            acceptanceCriteria: labeled(sections, /^acceptance criteria$/i),
            dependencies: labeled(sections, /^(dependencies|depends on)$/i),
            references: labeled(sections, /^(references|related)$/i),
            sourcePath: path,
            version: sha(read.content),
        };
    }
    // ---- ADR -----------------------------------------------------------------------------------------------
    adrs() {
        const data = readDashboardModel(this.projectRoot).decisions?.data;
        if (!data)
            throw new InspectError('SOURCE_UNAVAILABLE', 'the ADR directory is not available.');
        return data.items;
    }
    listAdrs(args) {
        const limit = limitOf(args.limit);
        const rows = this.adrs().map((a) => ({ id: a.id, title: a.title, status: a.status, path: a.path, supersedes: a.supersedes ?? [], supersededBy: a.supersededBy ?? [] }));
        return page(rows, limit);
    }
    getAdr(args) {
        const id = checkId(args.id, ADR_ID_PATTERN, 'id');
        const item = this.adrs().find((a) => a.id === id);
        if (!item || item.path === null)
            throw new InspectError('NOT_FOUND', 'no such ADR.');
        const read = readProjectFile(this.projectRoot, item.path, { maxBytes: MAX_ADR_BYTES, allowEmpty: true, strictUtf8: true });
        if (!read.ok)
            throw new InspectError('SOURCE_UNAVAILABLE', 'the ADR could not be read.');
        const b = bounded(read.content);
        return {
            id,
            title: item.title,
            status: item.status,
            sourcePath: item.path,
            content: b.content,
            truncated: b.truncated,
            totalChars: b.chars,
            version: sha(read.content),
        };
    }
    // ---- Evidence ------------------------------------------------------------------------------------------
    evidenceView(r, root) {
        return {
            id: r.id,
            storyId: r.storyId,
            claim: r.command,
            result: r.result,
            exitCode: r.exitCode,
            provenance: r.provenance, // REPORTED = a statement by an agent, NOT verification; OBSERVED = MONOLITH ran the command
            independentlyVerified: false, // freshness is not assessed here; a passing result never proves a product goal
            recordedAt: r.recordedAt,
            gitHead: r.gitHead,
            source: r.source,
            path: `${root}/memory/long-term/verification/${r.id}.json`,
        };
    }
    monolithRoot() {
        const root = readDashboardModel(this.projectRoot).projectOverview.data?.monolithRoot;
        if (!root)
            throw new InspectError('SOURCE_UNAVAILABLE', 'the project root is not available.');
        return root;
    }
    listEvidence(args) {
        const limit = limitOf(args.limit);
        if (args.result !== undefined && typeof args.result !== 'string')
            throw new InspectError('INVALID_INPUT', 'result must be a string.');
        if (args.storyId !== undefined)
            checkId(args.storyId, STORY_ID_PATTERN, 'storyId');
        const listing = listEvidence(this.projectRoot);
        const rows = listing.records
            .filter((r) => (args.result === undefined || r.result === args.result) && (args.storyId === undefined || r.storyId === args.storyId))
            .reverse(); // newest first; failures are never filtered out unless asked
        const root = this.monolithRoot();
        const pg = page(rows, limit);
        return { ...pg, items: pg.items.map((r) => this.evidenceView(r, root)), unreadable: listing.unreadable, olderRecordsNotRead: listing.truncated };
    }
    getEvidence(args) {
        const id = checkId(args.id, EVD_ID_PATTERN, 'id');
        const rec = listEvidence(this.projectRoot).records.find((r) => r.id === id);
        if (!rec)
            throw new InspectError('NOT_FOUND', 'no such evidence record.');
        return { ...this.evidenceView(rec, this.monolithRoot()), note: rec.note, dirtyAtRecording: rec.dirty, durationMs: rec.durationMs };
    }
    // ---- Git -----------------------------------------------------------------------------------------------
    getGitState() {
        const git = (args) => {
            try {
                return execFileSync('git', [...SAFE_CONFIG, ...args], {
                    cwd: this.projectRoot, encoding: 'utf8', timeout: 10_000, maxBuffer: 2 * 1024 * 1024,
                    stdio: ['ignore', 'pipe', 'ignore'], env: { ...process.env, ...SAFE_ENV },
                });
            }
            catch {
                return null;
            }
        };
        if (git(['rev-parse', '--is-inside-work-tree'])?.trim() !== 'true')
            return { available: false };
        const branch = git(['symbolic-ref', '--short', '-q', 'HEAD'])?.trim() || null;
        const head = git(['rev-parse', '--verify', '-q', 'HEAD'])?.trim() ?? null;
        const status = git(['status', '--porcelain=v1', '-z', '--untracked-files=all']);
        let tracked = 0, untracked = 0, staged = 0;
        if (status !== null) {
            // Only the two status columns are read; file names are never returned.
            const parts = status.split('\0');
            for (let i = 0; i < parts.length; i++) {
                const e = parts[i] ?? '';
                if (e.length < 3)
                    continue;
                if (e.startsWith('??'))
                    untracked++;
                else {
                    tracked++;
                    if (e[0] !== ' ')
                        staged++;
                    if (e[0] === 'R' || e[0] === 'C' || e[1] === 'R' || e[1] === 'C')
                        i++; // the next field is the original name, not an entry
                }
            }
        }
        const worktrees = [];
        let cur = null;
        for (const line of (git(['worktree', 'list', '--porcelain']) ?? '').split('\n')) {
            if (line.startsWith('worktree ')) {
                cur = { name: basename(line.slice(9)), branch: null, head: null };
                worktrees.push(cur);
            }
            else if (cur && line.startsWith('HEAD '))
                cur.head = line.slice(5);
            else if (cur && line.startsWith('branch '))
                cur.branch = line.slice(7).replace(/^refs\/heads\//, '');
        }
        const branches = (git(['for-each-ref', '--format=%(refname:short)', 'refs/heads']) ?? '').split('\n').filter(Boolean);
        const counts = git(['rev-list', '--left-right', '--count', 'HEAD...@{upstream}'])?.trim().split(/\s+/);
        return {
            available: true,
            branch,
            head,
            changes: status === null ? null : { tracked, untracked, staged, clean: tracked + untracked === 0 },
            upstream: counts && counts.length === 2 ? { ahead: Number(counts[0]), behind: Number(counts[1]) } : null,
            worktrees,
            branches: page(branches, MAX_LIST_ITEMS),
            observedAt: this.now().toISOString(),
        };
    }
    // ---- Status --------------------------------------------------------------------------------------------
    getProjectStatus() {
        const model = readDashboardModel(this.projectRoot);
        const o = model.projectOverview.data;
        if (!o)
            throw new InspectError('SOURCE_UNAVAILABLE', 'the project overview is not available.');
        const gov = buildGovernanceReport(this.projectRoot, model);
        return {
            name: o.name,
            currentStory: o.currentStory?.excerpt?.slice(0, 600) ?? null,
            activeMissions: (model.currentMissions.data?.active ?? []).map((m) => ({ id: m.id, title: m.title, storyId: m.storyId ?? null, startedAt: m.startedAt })),
            activeMissionCount: o.activeMissionCount,
            finishedMissionCount: o.finishedMissionCount,
            storiesInIndex: model.storyIndex?.data?.stories.length ?? null,
            governance: {
                result: gov.result,
                counts: gov.counts,
                blockers: gov.findings.filter((f) => f.severity === 'ERROR').slice(0, 20).map((f) => ({ area: f.area, code: f.code, path: f.path })),
            },
            observedAt: this.now().toISOString(),
        };
    }
}
// ---- helpers (pure) --------------------------------------------------------------------------------------
/** Raw text of every `### <id>` section of the index (the id must equal the heading id token exactly). */
function storySections(text, id) {
    const original = text.replace(/\r\n?/g, '\n').split('\n');
    const masked = maskNonContent(original.join('\n')).split('\n');
    const out = [];
    for (let i = 0; i < masked.length; i++) {
        const rest = /^###\s+(.*?)\s*$/.exec(masked[i] ?? '')?.[1]?.replace(/\s+/g, ' ');
        if (rest === undefined || !(rest === id || /^[—–-] /.test(rest.slice(id.length + 1)) && rest.startsWith(`${id} `)))
            continue;
        let j = i + 1;
        while (j < masked.length && !/^#{1,3}\s/.test(masked[j] ?? ''))
            j++;
        out.push(original.slice(i, j).join('\n').trimEnd());
    }
    return out;
}
/** Text of an explicitly labelled `**Label:**` field, or null: nothing is inferred. */
function labeled(sections, label) {
    for (const s of sections) {
        const lines = s.split('\n');
        for (let i = 0; i < lines.length; i++) {
            const m = /^\*\*([^*:]+):?\*\*:?[ \t]*(.*)$/.exec(lines[i] ?? '');
            if (!m || !label.test((m[1] ?? '').trim()))
                continue;
            const acc = [m[2] ?? ''];
            for (let j = i + 1; j < lines.length && !/^\*\*[^*]+\*\*/.test(lines[j] ?? ''); j++)
                acc.push(lines[j] ?? '');
            const t = acc.join('\n').trim();
            return t === '' ? null : t.slice(0, 4000);
        }
    }
    return null;
}
