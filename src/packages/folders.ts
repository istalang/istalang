/**
 * A package's folder within the place its source names (proposal 18): a `dir` of a Git source,
 * within its repository, or of a `Path` source, within the root's folder. A folder is written with
 * `/`, relative, and read once into its normal form (`.` dropped, `..` resolved by position), so
 * equal folders are equal strings and a folder that climbs out of where it must stay is seen at
 * once. A climb is kept as leading `..`: the root's `Path` packages may lie beside it
 * (`../shared`), while a repository's folders never climb out of it.
 */

/** A folder in its normal form: the climbs it makes, then its segments. */
interface Folder {
  readonly climbs: number;
  readonly segments: readonly string[];
}

/** `dir` read from inside `base`, in its normal form; undefined for an absolute or empty part. */
export function joinedFolder(base: string, dir: string): string | undefined {
  const folder = folderOf([...partsOf(base), ...partsOf(dir)]);
  return folder === undefined ? undefined : spelled(folder);
}

/** `dir` as a folder inside its repository; undefined when it climbs out or isn't relative. */
export function repositoryFolderOf(dir: string): string | undefined {
  const folder = folderOf(partsOf(dir));
  return folder === undefined || folder.climbs > 0 ? undefined : spelled(folder);
}

/** A folder's parts, one trailing `/` dropped; an absolute folder starts with an empty part. */
function partsOf(folder: string): readonly string[] {
  const written = folder.length > 1 && folder.endsWith('/') ? folder.slice(0, -1) : folder;
  return written === '' ? [] : written.split('/');
}

function folderOf(parts: readonly string[]): Folder | undefined {
  const segments: string[] = [];
  let climbs = 0;
  for (const part of parts) {
    if (part === '') {
      return undefined;
    }
    if (part === '..') {
      climbs += segments.pop() === undefined ? 1 : 0;
    } else if (part !== '.') {
      segments.push(part);
    }
  }
  return { climbs, segments };
}

function spelled({ climbs, segments }: Folder): string {
  return [...Array.from({ length: climbs }, () => '..'), ...segments].join('/');
}
