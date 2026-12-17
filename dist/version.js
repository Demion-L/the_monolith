import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
/**
 * Single source of truth: the `version` field of this package's own
 * package.json, located by walking up from THIS module (dist/version.js or
 * src/version.ts → ../package.json), never relative to the current working
 * directory. There is deliberately no second literal copy of the version.
 *
 * If no package.json named "@latysh-development/monolith" is found (the
 * compiled files were copied out of their package), the CLI must still start,
 * so the version is the explicit marker below instead of a wrong number. The
 * release gate (`npm run check:release-version`) fails on it before publishing.
 */
export const UNKNOWN_VERSION = '0.0.0-unknown';
const PACKAGE_NAME = '@latysh-development/monolith';
function readPackageVersion() {
    let dir = dirname(fileURLToPath(import.meta.url));
    for (let i = 0; i < 4; i++) {
        try {
            const pkg = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'));
            if (pkg.name === PACKAGE_NAME && typeof pkg.version === 'string' && pkg.version.length > 0)
                return pkg.version;
        }
        catch {
            /* not here: keep walking up */
        }
        const parent = dirname(dir);
        if (parent === dir)
            break;
        dir = parent;
    }
    return UNKNOWN_VERSION;
}
export const MONOLITH_VERSION = readPackageVersion();
