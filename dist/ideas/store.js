/**
 * Idea store (IDEA-001A): one Markdown file per idea in `<monolithRoot>/memory/long-term/ideas/`.
 *
 * - Writes go through the safe-write primitive in `src/root/` (PROJECT scope:
 *   a symlink anywhere below the project root is refused; the file is created
 *   exclusively via `link()`, so an existing file is never overwritten).
 * - Reads go through the unified bounded reader (`readBoundedFile`).
 * - Ids are allocated by exclusive creation, not by trusting a counter: the
 *   next number is only a candidate, and a lost race (`WRITE_TARGET_EXISTS`)
 *   re-scans and tries again. Two processes can therefore never publish the same id.
 *
 * - Ids are permanently reserved (IDEA-001D): before an idea file is written, an
 *   empty-ish marker `ideas/.ids/IDEA-NNN` is created exclusively. The next id is
 *   `max(idea files, markers) + 1`, so deleting an idea file never frees its id.
 *   A crash between marker and file leaves an orphaned marker: that id is simply
 *   burned (a gap), never reused. Existing ideas without a marker (created before
 *   IDEA-001D) get one on the next `add`. No shared counter, no lock.
 *
 * Not defended: a local actor swapping directories concurrently (SEC-001B.3,
 * TM-C unsupported). Deleting the `.ids` directory by hand forgets the
 * reservations of ideas that no longer have a file.
 */
import { createHash } from 'crypto';
import { lstatSync, readdirSync, renameSync, statSync, unlinkSync } from 'fs';
import { join } from 'path';
import { RootContainmentError, SafeWriteError, assertContainedFile, createFile, openParent, projectBoundary, readBoundedFile, resolveMonolithRoot, } from '../root/index.js';
import { formatIdeaId, ideaFileName, ideaIdFromFileName, ideaNumber, isIdeaId, parseIdea, serializeIdea, validateNewIdea } from './format.js';
import { IDEA_LIMITS, IdeaError } from './types.js';
const IDEAS_REL = 'memory/long-term/ideas';
const IDS_DIR = '.ids';
const OPS_DIR = '.ops';
const MARKER_RE = /^(IDEA-\d{3,9})$/;
const MAX_IDEA_NUMBER = 999_999_999;
const MAX_ALLOCATION_ATTEMPTS = 64;
const CLAIM_WAIT_STEPS = 10;
/** A claim with no record older than this is taken over (its writer is presumed dead). */
const STALE_CLAIM_MS = 60_000;
const CLAIM_WAIT_MS = 20;
/** Resolve (and contain) the ideas directory of the instance rooted at `targetDir`. */
export function ideaStore(targetDir) {
    let root;
    try {
        root = resolveMonolithRoot(targetDir);
        assertContainedFile(root, IDEAS_REL);
    }
    catch (err) {
        if (err instanceof RootContainmentError)
            throw new IdeaError('IDEA_UNSAFE_PATH', err.message, { cause: err });
        throw err;
    }
    return {
        projectRoot: root.projectRoot,
        rootAbs: root.rootAbs,
        monolithRoot: root.monolithRoot,
        dirAbs: join(root.rootAbs, IDEAS_REL),
        boundary: projectBoundary(root.projectRoot),
    };
}
/** The same TODO content, compared on every stored field except id and creation time. */
function sameContent(existing, input) {
    const a = existing.todo;
    const b = input.todo;
    if (!a || !b)
        return false;
    const ev = (x) => JSON.stringify([...(x ?? [])].sort());
    return existing.title === input.title && existing.description === input.description && existing.context === input.context
        && a.todoType === b.todoType && a.priority === b.priority && a.source === b.source && a.project === b.project && ev(a.evidence) === ev(b.evidence);
}
function unsafe(err) {
    return new IdeaError('IDEA_UNSAFE_PATH', err.message, { cause: err });
}
/** Ids of the idea files in the ideas directory, ordered by number. Missing directory -> empty. */
function scanIds(store) {
    let names;
    try {
        names = readdirSync(store.dirAbs);
    }
    catch (err) {
        if (err.code === 'ENOENT')
            return [];
        throw err;
    }
    const ids = [];
    for (const name of names) {
        const id = ideaIdFromFileName(name);
        if (id !== null)
            ids.push(id);
    }
    return ids.sort((a, b) => ideaNumber(a) - ideaNumber(b) || (a < b ? -1 : a > b ? 1 : 0));
}
/** Ids with a reservation marker in `ideas/.ids/`. Missing directory -> empty. Names that are not `IDEA-NNN` are ignored. */
function scanReservedIds(store) {
    let names;
    try {
        names = readdirSync(join(store.dirAbs, IDS_DIR));
    }
    catch (err) {
        if (err.code === 'ENOENT')
            return [];
        throw err;
    }
    const ids = [];
    for (const name of names) {
        const m = MARKER_RE.exec(name);
        if (m !== null)
            ids.push(m[1]);
    }
    return ids;
}
/** Highest number that is in use or reserved (0 when none). */
function highestNumber(ids) {
    return ids.reduce((max, id) => Math.max(max, ideaNumber(id)), 0);
}
/** Create the marker for `id`. Returns false when it already exists (never overwritten). */
function reserveId(markers, id, createdAt, opts) {
    try {
        const outcome = createFile(markers, id, `reserved ${createdAt}\n`, {
            mode: 0o666,
            exactMode: false,
            durability: 'full',
            maxBytes: 256,
            ops: opts.ops,
        });
        for (const w of outcome.warnings)
            opts.onWarning?.(w);
        return true;
    }
    catch (err) {
        if (err instanceof SafeWriteError && err.code === 'WRITE_TARGET_EXISTS')
            return false;
        throw err;
    }
}
export function addIdea(store, input, opts = {}) {
    validateNewIdea(input, store.monolithRoot);
    // `add` only creates `memory/long-term/ideas` inside an existing instance; it never invents `.monolith/`.
    let rootStat;
    try {
        rootStat = lstatSync(store.rootAbs);
    }
    catch {
        rootStat = null;
    }
    if (rootStat === null || !rootStat.isDirectory()) {
        throw new IdeaError('IDEA_NOT_INITIALIZED', `"${store.rootAbs}" is not a MONOLITH instance directory. Run \`monolith init\` first.`);
    }
    // Idempotency (TODO): the same operationId with the same content returns the stored record; with different content it is refused.
    const existing = () => {
        if (input.todo === undefined)
            return null;
        for (const e of listIdeas(store)) {
            if (!e.ok || e.idea.todo?.operationId !== input.todo.operationId)
                continue;
            if (!sameContent(e.idea, input))
                throw new IdeaError('IDEA_CONFLICT', `operationId "${input.todo.operationId}" already registered ${e.idea.id} with different content; nothing was written.`);
            return { idea: e.idea, path: join(store.dirAbs, ideaFileName(e.idea.id)), created: false };
        }
        return null;
    };
    const found = existing();
    if (found)
        return found;
    let parent;
    try {
        parent = openParent(store.boundary, store.dirAbs, { create: true, ops: opts.ops });
    }
    catch (err) {
        if (err instanceof SafeWriteError)
            throw unsafe(err);
        throw err;
    }
    let markers;
    try {
        markers = openParent(store.boundary, join(store.dirAbs, IDS_DIR), { create: true, ops: opts.ops });
    }
    catch (err) {
        if (err instanceof SafeWriteError)
            throw unsafe(err);
        throw err;
    }
    const createdAt = (opts.now ?? (() => new Date()))().toISOString();
    // Cross-process claim of a TODO operationId: an exclusive marker file, so two processes racing on one NEW operationId cannot both
    // create a record. The loser waits (bounded) for the winner's record and then answers like any repeat; a claim whose record
    // never appears (the winner crashed between claim and write) is refused with a message, never guessed at.
    let claim = null;
    if (input.todo !== undefined) {
        let ops;
        try {
            ops = openParent(store.boundary, join(store.dirAbs, OPS_DIR), { create: true, ops: opts.ops });
        }
        catch (err) {
            if (err instanceof SafeWriteError)
                throw unsafe(err);
            throw err;
        }
        const name = createHash('sha256').update(input.todo.operationId).digest('hex').slice(0, 32);
        let won;
        try {
            won = reserveId(ops, name, createdAt, opts);
        }
        catch (err) {
            if (err instanceof SafeWriteError)
                throw unsafe(err);
            throw err;
        }
        if (!won) {
            for (let i = 0; i < CLAIM_WAIT_STEPS && !won; i++) {
                const seen = existing();
                if (seen)
                    return seen;
                // No record and an old claim: its writer died. Take the claim over (a release by a failed writer is picked up the same way).
                try {
                    const markerPath = join(store.dirAbs, OPS_DIR, name);
                    const age = Date.now() - statSync(markerPath).mtimeMs;
                    if (age > STALE_CLAIM_MS || age < -STALE_CLAIM_MS) {
                        // Move it aside under a unique name instead of unlinking: a competing taker can then never delete a FRESH claim by mistake.
                        const aside = `${markerPath}.stale.${process.pid}.${Date.now()}`;
                        renameSync(markerPath, aside);
                        unlinkSync(aside);
                    }
                }
                catch {
                    /* gone or unreadable: the next reserve attempt decides */
                }
                try {
                    won = reserveId(ops, name, createdAt, opts);
                }
                catch (err) {
                    if (err instanceof SafeWriteError)
                        throw unsafe(err);
                    throw err;
                }
                if (won) {
                    // We took the claim over: a record may have appeared meanwhile; if so, give the claim back and answer as a repeat.
                    const raced = existing();
                    if (raced) {
                        try {
                            unlinkSync(join(store.dirAbs, OPS_DIR, name));
                        }
                        catch { /* leave it: a record exists */ }
                        return raced;
                    }
                }
                if (!won)
                    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, CLAIM_WAIT_MS);
            }
            if (!won) {
                const seen = existing();
                if (seen)
                    return seen;
                throw new IdeaError('IDEA_CONFLICT', `operationId "${input.todo.operationId}" is claimed by a writer that has not finished (or was interrupted); nothing was written. Repeat the same call shortly: a claim without a record is taken over after ${STALE_CLAIM_MS / 1000} s.`);
            }
        }
        claim = { dir: join(store.dirAbs, OPS_DIR), name };
    }
    const release = () => {
        if (claim === null)
            return;
        try {
            unlinkSync(join(claim.dir, claim.name));
        }
        catch {
            /* the marker stays: a retry then reports "claimed but no record" instead of guessing */
        }
    };
    try {
        try {
            // Ideas created before IDEA-001D have no marker: protect them from now on.
            for (const existing of scanIds(store))
                reserveId(markers, existing, createdAt, opts);
        }
        catch (err) {
            if (err instanceof SafeWriteError)
                throw unsafe(err);
            throw err;
        }
        for (let attempt = 0; attempt < MAX_ALLOCATION_ATTEMPTS; attempt++) {
            const next = Math.max(highestNumber(scanIds(store)), highestNumber(scanReservedIds(store))) + 1;
            if (next > MAX_IDEA_NUMBER)
                throw new IdeaError('IDEA_ID_EXHAUSTED', 'the idea id space is exhausted; nothing was written.');
            const id = formatIdeaId(next);
            const idea = { id, title: input.title, description: input.description, createdAt, status: 'inbox' };
            if (input.context !== undefined)
                idea.context = input.context;
            if (input.paths !== undefined)
                idea.paths = input.paths;
            if (input.todo !== undefined)
                idea.todo = { ...input.todo, evidence: [...(input.todo.evidence ?? [])], proposal: true };
            const text = serializeIdea(idea);
            // The character limits do not bound the file (UTF-8 and JSON escaping expand text), and the reader refuses
            // files over `fileBytes`: refuse here, before an id is reserved, so nothing is saved that cannot be read back.
            const bytes = Buffer.byteLength(text, 'utf8');
            if (bytes > IDEA_LIMITS.fileBytes) {
                throw new IdeaError('IDEA_INVALID_INPUT', `the idea is too large once stored (${bytes} > ${IDEA_LIMITS.fileBytes} bytes in UTF-8); shorten the description or context. Nothing was written.`);
            }
            // Reserve first: once the marker exists the id is never handed out again, whatever happens next.
            try {
                if (!reserveId(markers, id, createdAt, opts))
                    continue; // lost the race for this number
            }
            catch (err) {
                if (err instanceof SafeWriteError)
                    throw unsafe(err);
                throw err;
            }
            try {
                const outcome = createFile(parent, ideaFileName(id), text, {
                    mode: 0o666,
                    exactMode: false,
                    durability: 'full',
                    maxBytes: IDEA_LIMITS.fileBytes,
                    ops: opts.ops,
                });
                for (const w of outcome.warnings)
                    opts.onWarning?.(w);
                return { idea, path: join(store.dirAbs, ideaFileName(id)), created: true };
            }
            catch (err) {
                // Lost the race for this number (or a stray entry holds it): take the next one.
                if (err instanceof SafeWriteError && err.code === 'WRITE_TARGET_EXISTS')
                    continue;
                throw err;
            }
        }
        throw new IdeaError('IDEA_ID_EXHAUSTED', `could not allocate an idea id after ${MAX_ALLOCATION_ATTEMPTS} attempts; nothing was written.`);
    }
    catch (err) {
        // A successful create returns before this point, so nothing was published here.
        release();
        throw err;
    }
}
function readIdeaFile(store, id) {
    const abs = join(store.dirAbs, ideaFileName(id));
    return readBoundedFile(abs, id, { boundary: store.projectRoot, maxBytes: IDEA_LIMITS.fileBytes }, true);
}
function loadIdea(store, id) {
    const read = readIdeaFile(store, id);
    if (!read.ok) {
        if (read.code === 'FILE_MISSING')
            return { missing: true };
        const security = ['FILE_SYMLINK', 'FILE_HARDLINKED', 'FILE_NOT_REGULAR', 'FILE_OUTSIDE_PROJECT', 'READ_BOUNDARY_INVALID', 'READ_UNSUPPORTED_PLATFORM'];
        return { ok: false, id, code: security.includes(read.code) ? 'IDEA_UNSAFE_PATH' : 'IDEA_CORRUPT', reason: `${read.code}: ${read.detail}` };
    }
    try {
        return { ok: true, idea: parseIdea(id, read.content) };
    }
    catch (err) {
        if (err instanceof IdeaError)
            return { ok: false, id, code: 'IDEA_CORRUPT', reason: err.message };
        throw err;
    }
}
/** Read one idea. Throws IDEA_INVALID_ID / IDEA_NOT_FOUND / IDEA_UNSAFE_PATH / IDEA_CORRUPT. Never writes. */
export function getIdea(store, id) {
    if (!isIdeaId(id))
        throw new IdeaError('IDEA_INVALID_ID', `"${id}" is not an idea id (expected IDEA-NNN, e.g. IDEA-001).`);
    const loaded = loadIdea(store, id);
    if ('missing' in loaded)
        throw new IdeaError('IDEA_NOT_FOUND', `No idea ${id}.`);
    if (!loaded.ok)
        throw new IdeaError(loaded.code, loaded.reason);
    return loaded.idea;
}
/**
 * All ideas, ordered by number. A file that cannot be read as an idea appears as
 * a non-ok entry instead of aborting the listing. A symlinked ideas directory
 * is refused as a whole. Never writes.
 */
export function listIdeas(store) {
    try {
        openParent(store.boundary, store.dirAbs); // every component below the project root: a real directory
    }
    catch (err) {
        if (err instanceof SafeWriteError) {
            if (err.code === 'WRITE_PARENT_MISSING')
                return [];
            throw unsafe(err);
        }
        throw err;
    }
    const entries = [];
    for (const id of scanIds(store)) {
        const loaded = loadIdea(store, id);
        if ('missing' in loaded)
            continue; // vanished between readdir and read
        entries.push(loaded);
    }
    return entries;
}
/** Register a TODO in the Idea Store (a proposal; starts nothing). Idempotent by `todo.operationId`. */
export function addTodo(store, input, opts = {}) {
    const { title, description, context, todo } = input;
    return addIdea(store, { title, description, ...(context !== undefined ? { context } : {}), todo }, opts);
}
/** One TODO; an id that exists but is an ordinary idea is NOT_FOUND here. Never writes. */
export function getTodo(store, id) {
    const idea = getIdea(store, id);
    if (!idea.todo)
        throw new IdeaError('IDEA_NOT_FOUND', `No TODO ${id}.`);
    return idea;
}
/** All readable TODOs, ordered by number. Never writes. */
export function listTodos(store) {
    const out = [];
    for (const e of listIdeas(store))
        if (e.ok && e.idea.todo)
            out.push(e.idea);
    return out;
}
