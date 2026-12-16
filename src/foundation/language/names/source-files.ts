/**
 * A source file's name (§13.1): what it ends with, which an import path implies, so a loader ids a
 * module by its file's path without it, on disk and in memory alike.
 */

/** What a source file's name ends with: a path names its module with it implied (§13.1). */
export const sourceExtension = '.ista';

/** `path`, a file's, as an import names its module: without the `.ista` it implies. */
export function withoutSourceExtension(path: string): string {
  return path.endsWith(sourceExtension) ? path.slice(0, -sourceExtension.length) : path;
}
