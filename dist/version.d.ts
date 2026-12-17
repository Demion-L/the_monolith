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
export declare const UNKNOWN_VERSION = "0.0.0-unknown";
export declare const MONOLITH_VERSION: string;
//# sourceMappingURL=version.d.ts.map