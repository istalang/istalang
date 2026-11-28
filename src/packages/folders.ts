/**
 * A package's folder within the place its source names (proposal 18): a `dir` of a Git source,
 * within its repository, or of a `Path` source, within the root's folder. A folder is written with
 * `/`, relative, and read once into its normal form (`.` dropped, `..` resolved by position), so
 * equal folders are equal strings and a folder that climbs out of where it must stay is seen at
 * once. A climb is kept as leading `..`: the root's `Path` packages may lie beside it
 * (`../shared`), while a repository's folders never climb out of it.
 */

import {
  type NormalPath,
  normalPathOf,
  pathParts,
} from '../foundation/language/names/path-segments.ts';

/** `dir` read from inside `base`, in its normal form; undefined for an absolute or empty part. */
export function joinedFolder(base: string, dir: string): string | undefined {
  const folder = folderOf([...pathParts(base), ...pathParts(dir)]);
  return folder === undefined ? undefined : spelled(folder);
}

/** `dir` as a folder inside its repository; undefined when it climbs out or isn't relative. */
export function repositoryFolderOf(dir: string): string | undefined {
  const folder = folderOf(pathParts(dir));
  return folder === undefined || folder.climbs > 0 ? undefined : spelled(folder);
}

/** Any part but an empty one is a folder's segment: a folder's names are its repository's. */
const anySegment = () => true;

function folderOf(parts: readonly string[]): NormalPath | undefined {
  return normalPathOf(parts, anySegment);
}

function spelled({ climbs, segments }: NormalPath): string {
  return [...Array.from({ length: climbs }, () => '..'), ...segments].join('/');
}
