/* eslint-disable no-console */
/**
 * `monolith transport ...` — the local interface of the Shared Agent Transport (executor and owner side).
 *
 *   monolith transport init                                   make the durable store writable (owner, once)
 *   monolith transport info                                   instance id + store state
 *   monolith transport publish --title T (--instructions X | --instructions-stdin) [--client-ref R] [--executor E] [--publisher P]
 *   monolith transport get <taskId>
 *   monolith transport list [--status S] [--executor E]
 *   monolith transport approve <taskId> [--by NAME]           OWNER decision: allows the task to be claimed
 *   monolith transport claim <taskId> [--executor E] [--owner O] [--lease-minutes N]
 *   monolith transport heartbeat <taskId> --owner O [--lease-minutes N]
 *   monolith transport report <taskId> --owner O --outcome completed|failed --summary S [--details D | --details-stdin]
 *   monolith transport cancel <taskId> --reason R [--by NAME]
 *   monolith transport serve [--port N] [--allow-host H ...]  MCP over HTTP on 127.0.0.1 (token: MONOLITH_TRANSPORT_TOKEN)
 *
 * Every command accepts `--project <dir>` (default: the current directory). The executor and the MCP server must
 * point at the same project to share state. Output is JSON; errors are `CODE: message` on stderr, exit 1.
 * Nothing here starts, finishes or enrols a Mission, and `report` records a statement, not verification.
 */
import { randomBytes } from 'crypto';
import { readFileSync } from 'fs';
import { resolve } from 'path';
import { DurableError } from '../durable/errors.js';
import { initializeDurable, openDurable } from '../durable/cli.js';
import { resolveMonolithRoot } from '../root/index.js';
import { TransportError, TransportService } from './service.js';
import { transportProjectDir } from './store-location.js';
import { createTransportServer, instanceIdOf } from './server.js';
const STATUSES = ['published', 'approved', 'claimed', 'reported', 'failed', 'cancelled'];
function flag(args, name) {
    const i = args.indexOf(name);
    return i >= 0 ? args[i + 1] : undefined;
}
function flags(args, name) {
    const out = [];
    args.forEach((a, i) => { if (a === name && args[i + 1] !== undefined)
        out.push(args[i + 1]); });
    return out;
}
/** The task id is always the first argument after the subcommand. */
function positional(args) {
    return args[0] !== undefined && !args[0].startsWith('--') ? args[0] : undefined;
}
class Usage extends Error {
}
export async function runTransport(args, io) {
    const [sub, ...rest] = args;
    const json = (v) => io.out(JSON.stringify(v, null, 2));
    const project = transportProjectDir(resolve(io.cwd, flag(rest, '--project') ?? '.')); // a linked worktree uses the main checkout's store when it has none of its own
    const stdin = io.readStdin ?? (() => readFileSync(0, 'utf8'));
    try {
        if (sub === undefined)
            throw new Usage('init | info | publish | get | list | approve | claim | heartbeat | report | cancel | serve');
        if (sub === 'init') {
            json({ store: initializeDurable(project), instanceId: instanceIdOf(resolveMonolithRoot(project).projectRoot) });
            return 0;
        }
        const root = resolveMonolithRoot(project);
        const instanceId = instanceIdOf(root.projectRoot);
        const svc = new TransportService(openDurable(project));
        const id = positional(rest);
        const needId = () => { if (!id)
            throw new Usage(`${sub} <taskId> ...`); return id; };
        switch (sub) {
            case 'info': {
                json({ instanceId, projectRoot: root.projectRoot, tasks: (await svc.list()).length });
                return 0;
            }
            case 'publish': {
                const title = flag(rest, '--title');
                const instructions = rest.includes('--instructions-stdin') ? stdin() : flag(rest, '--instructions');
                if (title === undefined || instructions === undefined)
                    throw new Usage('publish --title T (--instructions X | --instructions-stdin) [--client-ref R] [--executor E] [--publisher P]');
                json(await svc.publish({
                    title, instructions,
                    ...(flag(rest, '--client-ref') !== undefined ? { clientRef: flag(rest, '--client-ref') } : {}),
                    ...(flag(rest, '--executor') !== undefined ? { executor: flag(rest, '--executor') } : {}),
                    publisher: flag(rest, '--publisher') ?? 'cli',
                }));
                return 0;
            }
            case 'get':
                json(await svc.get(needId()));
                return 0;
            case 'list': {
                const status = flag(rest, '--status');
                if (status !== undefined && !STATUSES.includes(status))
                    throw new Usage(`list [--status ${STATUSES.join('|')}] [--executor E]`);
                const executor = flag(rest, '--executor');
                json(await svc.list({ ...(status ? { status: status } : {}), ...(executor ? { executor } : {}) }));
                return 0;
            }
            case 'approve':
                json(await svc.approve(needId(), flag(rest, '--by') ?? 'owner'));
                return 0;
            case 'claim': {
                const executor = flag(rest, '--executor') ?? 'claude-code';
                const owner = flag(rest, '--owner') ?? `${executor}-${randomBytes(4).toString('hex')}`;
                const mins = flag(rest, '--lease-minutes');
                const r = await svc.claim(needId(), { executor, owner, ...(mins !== undefined ? { leaseMs: Number(mins) * 60_000 } : {}) });
                json({ owner: r.fence.owner, epoch: r.fence.epoch, task: r.task });
                return 0;
            }
            case 'heartbeat': {
                const owner = flag(rest, '--owner');
                if (!owner)
                    throw new Usage('heartbeat <taskId> --owner O [--lease-minutes N]');
                const mins = flag(rest, '--lease-minutes');
                await svc.heartbeat(needId(), owner, mins !== undefined ? Number(mins) * 60_000 : undefined);
                json({ ok: true });
                return 0;
            }
            case 'report': {
                const owner = flag(rest, '--owner');
                const outcome = flag(rest, '--outcome');
                const summary = flag(rest, '--summary');
                if (!owner || !summary || (outcome !== 'completed' && outcome !== 'failed'))
                    throw new Usage('report <taskId> --owner O --outcome completed|failed --summary S [--details D | --details-stdin]');
                const details = rest.includes('--details-stdin') ? stdin() : flag(rest, '--details');
                json(await svc.report(needId(), { owner, outcome, summary, ...(details !== undefined ? { details } : {}) }));
                return 0;
            }
            case 'cancel': {
                const reason = flag(rest, '--reason');
                if (!reason)
                    throw new Usage('cancel <taskId> --reason R [--by NAME]');
                json(await svc.cancel(needId(), reason, flag(rest, '--by') ?? 'owner'));
                return 0;
            }
            case 'serve': {
                const env = io.env ?? process.env;
                const given = env.MONOLITH_TRANSPORT_TOKEN;
                const token = given !== undefined && given !== '' ? given : randomBytes(24).toString('hex');
                const port = Number(flag(rest, '--port') ?? 8787);
                if (!Number.isInteger(port) || port < 0 || port > 65535)
                    throw new Usage('serve [--port N] [--allow-host H ...]');
                const { server, listen } = createTransportServer({
                    service: svc, token, instanceId, allowedHosts: flags(rest, '--allow-host'), log: (l) => io.err(l),
                });
                const bound = await listen(port);
                io.out(JSON.stringify({ listening: `http://127.0.0.1:${bound}/mcp`, instanceId, ...(given ? {} : { token }) }));
                const close = () => new Promise((r) => server.close(() => r()));
                if (io.onServing) {
                    await io.onServing({ port: bound, token, close });
                    await close();
                    return 0;
                }
                await new Promise((r) => { process.once('SIGINT', r); process.once('SIGTERM', r); });
                await close();
                return 0;
            }
            default:
                throw new Usage('init | info | publish | get | list | approve | claim | heartbeat | report | cancel | serve');
        }
    }
    catch (err) {
        if (err instanceof Usage)
            io.err(`Usage: monolith transport ${err.message}`);
        else if (err instanceof TransportError || err instanceof DurableError)
            io.err(`${err.code}: ${err.message}`);
        else
            io.err(err instanceof Error ? err.message : String(err));
        return 1;
    }
}
export async function runTransportCommand(args) {
    const code = await runTransport(args, { cwd: process.cwd(), out: (s) => console.log(s), err: (s) => console.error(s) });
    if (code !== 0)
        process.exit(code);
}
