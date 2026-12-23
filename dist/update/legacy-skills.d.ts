/**
 * Known historic bytes of MONOLITH-owned skills (DOGFOOD-002). An installed skill
 * whose sha256 is listed here is an unedited copy of an older template, so
 * replacing it loses nothing. Anything else is the user's text and is never
 * replaced. Hashes are over the file as `init` wrote it (the skill has no
 * `{{VARS}}`, so nothing was substituted).
 */
export declare const FINALIZE_STORY_LEGACY: Readonly<Record<string, string>>;
/**
 * sha256 of the CURRENT `finalize-story` template. A test pins it: editing the template fails
 * that test until the previous hash is moved into FINALIZE_STORY_LEGACY (so instances that
 * carry the unedited previous text keep updating) and this value is replaced.
 */
export declare const FINALIZE_STORY_CURRENT = "d4d0dc4abc6bf31dafc1af87842557956762cc8f2844881a5d641ede05b4b1a5";
//# sourceMappingURL=legacy-skills.d.ts.map