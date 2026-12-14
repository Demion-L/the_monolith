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
export declare const MAX_LIST_ITEMS = 100;
export declare const DEFAULT_LIST_ITEMS = 50;
export declare const MAX_CONTENT_CHARS = 40000;
export declare class InspectError extends Error {
    readonly code: 'INVALID_INPUT' | 'NOT_FOUND' | 'SOURCE_UNAVAILABLE';
    constructor(code: 'INVALID_INPUT' | 'NOT_FOUND' | 'SOURCE_UNAVAILABLE', message: string);
}
export declare class ProjectInspector {
    private readonly projectRoot;
    private readonly now;
    constructor(projectRoot: string, now?: () => Date);
    private storyIndex;
    listStories(args: Record<string, unknown>): unknown;
    getStory(args: Record<string, unknown>): unknown;
    private adrs;
    listAdrs(args: Record<string, unknown>): unknown;
    getAdr(args: Record<string, unknown>): unknown;
    private evidenceView;
    private monolithRoot;
    listEvidence(args: Record<string, unknown>): unknown;
    getEvidence(args: Record<string, unknown>): unknown;
    getGitState(): unknown;
    getProjectStatus(): unknown;
}
//# sourceMappingURL=inspect.d.ts.map