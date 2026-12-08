/**
 * Which project directory holds the transport's Durable State for a given working directory.
 *
 * The durable store lives in `<project>/<monolithRoot>/durable`, i.e. per checkout. A linked git worktree is a different
 * checkout, so a session started in one could not see tasks published to the main checkout. Rule (read-only, no migration,
 * no new store):
 *
 *   1. this checkout already has its own durable store            -> use it (an explicit local store always wins)
 *   2. else, if this checkout is a linked worktree of a repository whose MAIN checkout has a durable store -> use the main checkout
 *   3. else                                                       -> this checkout (nothing is created here)
 *
 * "Same project" means the same git common directory (what `git worktree` itself defines). A different repository, a plain
 * directory or an unreadable git state never falls back, so other projects stay isolated. Nothing is copied or rewritten.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, lstatSync, realpathSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { resolveMonolithRoot } from '../root/index.js';
function hasStore(dir) {
    try {
        const p = join(resolveMonolithRoot(dir).rootAbs, 'durable');
        return existsSync(p) && lstatSync(p).isDirectory(); // a symlinked store is not followed
    }
    catch {
        return false;
    }
}
export function transportProjectDir(project) {
    const here = resolve(project);
    try {
        if (hasStore(here))
            return here;
        const common = execFileSync('git', ['rev-parse', '--path-format=absolute', '--git-common-dir'], { cwd: here, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 5000 }).trim();
        if (basename(common) !== '.git')
            return here; // bare or unusual layout: no guess
        const main = realpathSync(dirname(common));
        if (main === realpathSync(here))
            return here;
        return hasStore(main) ? main : here;
    }
    catch {
        return here;
    }
}
