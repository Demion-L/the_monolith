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

import { createServer } from 'http';
import type { IncomingMessage, Server, ServerResponse } from 'http';
import { createHash, timingSafeEqual } from 'crypto';
import { handleMcpMessage } from './mcp.js';
import type { TransportService } from './service.js';
import type { ProjectInspector } from './inspect.js';
import type { TodoTools } from './todo.js';

export const MCP_PATH = '/mcp';
export const MAX_BODY_BYTES = 128 * 1024;
export const MIN_TOKEN_LENGTH = 24;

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

export function instanceIdOf(projectRoot: string): string {
  return createHash('sha256').update(`monolith-transport\0${projectRoot}`).digest('hex').slice(0, 12);
}

function send(res: ServerResponse, status: number, body: unknown, extra: Record<string, string> = {}): void {
  const text = body === undefined ? '' : JSON.stringify(body);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'Content-Length': Buffer.byteLength(text).toString(),
    ...extra,
  });
  res.end(text);
}

const fail = (res: ServerResponse, status: number, code: string, extra?: Record<string, string>): void => send(res, status, { error: code }, extra);

function tokenOk(header: string | undefined, token: string): boolean {
  const m = /^Bearer (.+)$/.exec(header ?? '');
  if (!m) return false;
  const a = createHash('sha256').update(m[1] as string).digest();
  const b = createHash('sha256').update(token).digest();
  return timingSafeEqual(a, b);
}

function readBody(req: IncomingMessage): Promise<Buffer | 'too-large'> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let n = 0;
    let over = false;
    req.on('data', (c: Buffer) => {
      n += c.length;
      if (n > MAX_BODY_BYTES) over = true;
      else chunks.push(c);
    });
    req.on('end', () => resolve(over ? 'too-large' : Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

export function createTransportServer(opts: TransportServerOptions): { server: Server; listen: (port: number) => Promise<number> } {
  if (typeof opts.token !== 'string' || opts.token.length < MIN_TOKEN_LENGTH) throw new Error(`token must be at least ${MIN_TOKEN_LENGTH} characters.`);
  const log = opts.log ?? (() => undefined);
  let boundPort = 0;
  const hostAllowed = (host: string | undefined): boolean => {
    if (!host) return false;
    const h = host.toLowerCase();
    return h === `127.0.0.1:${boundPort}` || h === `localhost:${boundPort}` || (opts.allowedHosts ?? []).some((a) => a.toLowerCase() === h);
  };

  const server = createServer((req, res) => {
    void (async () => {
      // A proxy or client may add a query string or a trailing slash; the route is the path only.
      const path = (req.url ?? '').split('?')[0] ?? '';
      const isMcp = path === MCP_PATH || path === `${MCP_PATH}/`;
      const done = (status: number): void => log(`${req.method ?? '?'} ${isMcp ? MCP_PATH : '<other>'} -> ${status}`);
      try {
        if (!hostAllowed(req.headers.host)) return (fail(res, 421, 'HOST_NOT_ALLOWED'), done(421));
        if (req.headers.origin !== undefined) return (fail(res, 403, 'ORIGIN_NOT_ALLOWED'), done(403));
        if (!tokenOk(req.headers.authorization, opts.token)) return (fail(res, 401, 'UNAUTHORIZED', { 'WWW-Authenticate': 'Bearer' }), done(401));
        if (!isMcp) return (fail(res, 404, 'NOT_FOUND'), done(404));
        if (req.method !== 'POST') return (fail(res, 405, 'METHOD_NOT_ALLOWED', { Allow: 'POST' }), done(405));
        if (!/^application\/json(\s*;|$)/i.test(req.headers['content-type'] ?? '')) return (fail(res, 415, 'JSON_REQUIRED'), done(415));
        const body = await readBody(req);
        if (body === 'too-large') return (fail(res, 413, 'BODY_TOO_LARGE'), done(413));
        let msg: unknown;
        try {
          msg = JSON.parse(body.toString('utf8'));
        } catch {
          return (send(res, 400, { jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }), done(400));
        }
        if (Array.isArray(msg)) return (send(res, 400, { jsonrpc: '2.0', id: null, error: { code: -32600, message: 'Batch requests are not supported' } }), done(400));
        const out = await handleMcpMessage(opts.service, opts.instanceId, msg, opts.inspector, opts.todos);
        if (out === null) {
          res.writeHead(202, { 'Cache-Control': 'no-store' });
          res.end();
          return done(202);
        }
        send(res, 200, out);
        done(200);
      } catch {
        if (!res.headersSent) fail(res, 500, 'INTERNAL');
        done(500);
      }
    })();
  });
  server.requestTimeout = 15_000;
  server.headersTimeout = 10_000;

  return {
    server,
    listen: (port: number) =>
      new Promise<number>((resolve, reject) => {
        server.once('error', reject);
        server.listen(port, '127.0.0.1', () => {
          const a = server.address();
          boundPort = typeof a === 'object' && a ? a.port : port;
          resolve(boundPort);
        });
      }),
  };
}
