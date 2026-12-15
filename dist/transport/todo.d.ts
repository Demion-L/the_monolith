/**
 * TODO management over the existing Core MCP (create_todo / list_todos / get_todo).
 *
 * A TODO is an Idea-Store record with fixed-schema metadata (`src/ideas/`): there is no second registry and no path argument.
 * `create_todo` is the ONLY write here and is declared as a write tool. It registers a PROPOSAL: it approves nothing and starts
 * no Story or Mission. Evidence ids must exist. Idempotency is by `operationId` (cross-process safe, see `addIdea`).
 */
export declare class TodoTools {
    private readonly projectRoot;
    constructor(projectRoot: string);
    private view;
    create(args: Record<string, unknown>): unknown;
    list(args: Record<string, unknown>): unknown;
    get(args: Record<string, unknown>): unknown;
}
//# sourceMappingURL=todo.d.ts.map