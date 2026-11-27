/**
 * The parts every path the toolchain reads is built of (proposal 18): import paths, a manifest's
 * mounts, link keys and symlink targets. A segment holds letters, digits, `_` and `-`, so no
 * platform reads one as a separator, a drive or a climb, and `:`, which joins a nested mount to
 * its parent, can't appear in one. The fixed roots are the language's: `/std` and `/pkg` name the
 * standard library and the importing package, and `/ista` is held for the toolchain.
 */

const segment = /^[A-Za-z0-9_-]+$/u;

/** Whether `text` is one segment of a path. */
export function isPathSegment(text: string): boolean {
  return segment.test(text);
}

/** The roots no manifest may mount a package under. */
export const reservedRoots: ReadonlySet<string> = new Set(['std', 'pkg', 'ista']);
