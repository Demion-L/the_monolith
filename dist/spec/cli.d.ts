/**
 * `monolith spec ...` (SPEC-001A): status | init | propose | approve.
 * `status` is read-only. The others change only the one specification file.
 */
import { type SpecStatus } from './store.js';
export declare const SPEC_USAGE = "Usage: monolith spec status [--json]\n       monolith spec init\n       monolith spec propose\n       monolith spec approve --digest <16 hex>";
export declare function renderStatus(s: SpecStatus): string;
/** Returns the exit code: 0 ok, 1 usage or refusal. */
export declare function runSpecCommand(args: string[], targetDir?: string): Promise<number>;
/** Lines for the SessionStart hook. Read-only; never throws; empty when there is nothing to say. */
export declare function specSessionLines(targetDir: string): string[];
//# sourceMappingURL=cli.d.ts.map