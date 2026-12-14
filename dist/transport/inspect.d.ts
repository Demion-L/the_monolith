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
import type { TaskListItem } from './service.js';
export declare const MAX_LIST_ITEMS = 100;
export declare const DEFAULT_LIST_ITEMS = 50;
export declare const MAX_CONTENT_CHARS = 40000;
export declare class InspectError extends Error {
    readonly code: 'INVALID_INPUT' | 'NOT_FOUND' | 'SOURCE_UNAVAILABLE' | 'CONFLICT';
    constructor(code: 'INVALID_INPUT' | 'NOT_FOUND' | 'SOURCE_UNAVAILABLE' | 'CONFLICT', message: string);
}
/** The only part of the Agent Transport the inspector reads: task id-less summaries (status, title, last update). */
export interface TransportReader {
    list(): Promise<TaskListItem[]>;
}
export declare class ProjectInspector {
    private readonly projectRoot;
    private readonly now;
    private readonly transport?;
    constructor(projectRoot: string, now?: () => Date, transport?: TransportReader | undefined);
    private transportTasks;
    private history;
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
    listMissions(args: Record<string, unknown>): unknown;
    getMission(args: Record<string, unknown>): unknown;
    getProjectStatusFull(): Promise<unknown>;
    getBlockers(): Promise<unknown>;
    getRecentActivity(args: Record<string, unknown>): Promise<unknown>;
    getProjectStatus(): unknown;
}
//# sourceMappingURL=inspect.d.ts.map