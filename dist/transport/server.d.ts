/**
 * HTTP carrier for the transport's MCP surface (`POST /mcp`, JSON responses, no SSE, no sessions).
 *
 * Security boundary of the PoC:
 *  - binds to 127.0.0.1 only; exposing it (tunnel, reverse proxy) is a separate owner decision;
 *  - every request needs `Authorization: Bearer <token>` (constant-time compare). Loopback is NOT authentication;
 *  - `Host` allowlist (loopback + the real port, plus explicit `allowedHosts` for a tunnel hostname);
 *  - a request with an `Origin` header is refused: a browser page must not drive this server (server-to-server
 *    callers send none) and there is no CORS;
 *  - POST only, JSON only, body capped, no batch; errors are fixed codes, never exception text or paths;
 *  - the project root is fixed at start; no request can select another store;
 *  - logs carry method + status only, never bodies or the token.
 */
import type { Server } from 'http';
import type { TransportService } from './service.js';
import type { ProjectInspector } from './inspect.js';
import type { TodoTools } from './todo.js';
export declare const MCP_PATH = "/mcp";
export declare const MAX_BODY_BYTES: number;
export declare const MIN_TOKEN_LENGTH = 24;
export interface TransportServerOptions {
    service: TransportService;
    /** Shared secret the caller must present as a bearer token. At least 24 characters. */
    token: string;
    instanceId: string;
    /** Read-only project self-inspection (optional; the inspection tools answer INSPECTION_UNAVAILABLE without it). */
    inspector?: ProjectInspector;
    /** TODO management over the Idea Store (optional; the TODO tools answer TODO_UNAVAILABLE without it). create_todo is a WRITE. */
    todos?: TodoTools;
    /** Extra Host header values accepted (e.g. a tunnel hostname). Loopback names are always accepted. */
    allowedHosts?: string[];
    log?: (line: string) => void;
}
export declare function instanceIdOf(projectRoot: string): string;
export declare function createTransportServer(opts: TransportServerOptions): {
    server: Server;
    listen: (port: number) => Promise<number>;
};
//# sourceMappingURL=server.d.ts.map