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
export declare function transportProjectDir(project: string): string;
//# sourceMappingURL=store-location.d.ts.map