/**
 * Project Specification (SPEC-001A) — document format and pure state derivation.
 *
 * One Markdown file, `<monolithRoot>/memory/long-term/project-spec.md`. Its frontmatter carries only the
 * review state; everything a person reviews is the body. The state is DERIVED, never trusted:
 *
 *   NOT_STARTED               no file
 *   DRAFT                     file exists; not proposed, or edited after it was proposed
 *   PROPOSED                  proposed for owner review; the body still has the proposed digest. NOT approved.
 *   APPROVED                  the owner's approval digest equals the digest of the body now
 *   CHANGED_SINCE_APPROVAL    approved once, body edited since. NOT approved any more.
 *
 * The digest is sha256 over the body (text after the frontmatter, CRLF normalised, trailing whitespace
 * trimmed), so approving binds the owner's decision to exactly the text they reviewed. No LLM, no network.
 */
export declare const SPEC_REL = "memory/long-term/project-spec.md";
export declare const SPEC_STATES: readonly ["NOT_STARTED", "DRAFT", "PROPOSED", "APPROVED", "CHANGED_SINCE_APPROVAL"];
export type SpecState = (typeof SPEC_STATES)[number];
/** A section nobody has discussed yet. Its presence blocks `propose`. */
export declare const NOT_DISCUSSED = "_Not yet discussed._";
/** Required sections, in document order, with what belongs in each. */
export declare const REQUIRED_SECTIONS: ReadonlyArray<{
    heading: string;
    hint: string;
}>;
export interface SpecFrontmatter {
    status: 'draft' | 'proposed' | 'approved';
    proposedDigest?: string;
    proposedAt?: string;
    approvedDigest?: string;
    approvedAt?: string;
}
export interface ParsedSpec {
    frontmatter: SpecFrontmatter;
    body: string;
}
export declare function digestOf(body: string): string;
/** Parse the frontmatter this module writes (flat `key: value`). Anything unrecognised is a malformed file. */
export declare function parseSpec(text: string): ParsedSpec | {
    error: string;
};
export declare function serializeSpec(fm: SpecFrontmatter, body: string): string;
/** The skeleton `spec init` writes. Every required section starts as NOT_DISCUSSED. */
export declare function skeleton(projectName: string): string;
/** Body of `## <heading>` without HTML comments, trimmed; null when the heading is absent. Fenced code is not scanned for headings. */
export declare function sectionBody(body: string, heading: string): string | null;
export interface SpecGap {
    section: string;
    problem: 'MISSING' | 'NOT_DISCUSSED' | 'EMPTY' | 'NO_PHASES' | 'PHASE_INCOMPLETE';
    detail?: string;
}
/**
 * What prevents a proposal. Content is judged only structurally: present, discussed, non-empty. "Unknown — need X"
 * is a legitimate answer and is NOT a gap; a section left as the placeholder is.
 */
export declare function findGaps(body: string): SpecGap[];
export declare function deriveState(spec: ParsedSpec | null): {
    state: SpecState;
    digest: string | null;
};
//# sourceMappingURL=format.d.ts.map