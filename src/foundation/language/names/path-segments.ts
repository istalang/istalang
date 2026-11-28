/**
 * The parts every path the toolchain reads is built of (proposal 18): import paths, a manifest's
 * mounts, link keys and symlink targets. A segment holds letters, digits, `_`, `-` and `.`, never
 * first or last, so no platform reads one as a separator, a drive, a climb or a hidden file, a
 * dotted file name (`order.gen`, `main.test`) is one, and `:`, which joins a nested mount to its
 * parent, can't appear in one. The fixed roots are the language's: `/std` and `/pkg` name the
 * standard library and the importing package, and `/ista` is held for the toolchain. Any other root
 * is a mount's: `/<root>/<name>`, exactly two segments, where a manifest puts a dependency, so a
 * longer path splits into a mount and a module of it with no manifest read.
 */

const segment = /^[A-Za-z0-9_-](?:[A-Za-z0-9._-]*[A-Za-z0-9_-])?$/u;

/** Whether `text` is one segment of a path. */
export function isPathSegment(text: string): boolean {
  return segment.test(text);
}

/** The root of the standard library's modules, which every package shares. */
export const stdRoot = '/std';

/** The root of a package's own modules, as written inside it, and of the root package's copy. */
export const packageRoot = '/pkg';

/** The root held for the toolchain's own use. */
const toolchainRoot = '/ista';

/** The roots no manifest may mount a package under, by their one segment. */
export const reservedRoots: ReadonlySet<string> = new Set(
  [stdRoot, packageRoot, toolchainRoot].map((root) => root.slice(1)),
);
