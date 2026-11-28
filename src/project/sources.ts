/**
 * The source files of a package as every app finds them (§13.1 project sources): each `.ista` file
 * under its root, skipping hidden folders, `node_modules/`, the root's `vendor/`, the lockfile and
 * every folder holding a manifest of its own, which is another package. A scan is kept while every
 * folder it walked keeps its mtime, so an editor building at every keystroke stats a few folders
 * rather than walking the tree.
 */

import { globSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { vendorFolderName } from '../packages/hash.ts';
import { sourceExtension } from './file-loader.ts';
import { manifestFileName, packageFileOf, packageRootOf } from './package-root.ts';
import { statOnDisk } from './project-files.ts';

/**
 * Never project sources: dependencies at any depth, and the project's vendored packages (§13.2).
 * Hidden directories are skipped by the glob itself.
 */
const excludedDirectories = ['**/node_modules', vendorFolderName];

/** Every source file of the package `cwd` lies in, from its root (package-root.ts), sorted. */
export function findProjectSources(cwd: string): readonly string[] {
  return findSources(packageRootOf(cwd), sourceExtension);
}

/** A walk of a directory for one suffix: what it found, and each directory it went through. */
interface Scan {
  readonly sources: readonly string[];
  /** Every directory walked, the scanned one included, by absolute path, with its mtime then. */
  readonly directories: ReadonlyMap<string, number>;
}

/**
 * How old every mtime a scan read must be for the scan to be kept: the coarsest file system
 * timestamp (FAT's two seconds). A change in the same tick as one made just before the scan would
 * keep the mtime the scan read, and go unseen.
 */
const settledMilliseconds = 2000;

/**
 * The last scan of each directory for each suffix, kept while it holds. An entry is created,
 * removed or renamed only through its directory, which takes a new mtime, so a scan holds while
 * every directory it walked keeps the mtime it had: an editor building at every keystroke stats a
 * few directories rather than walking the tree.
 */
const keptScans = new Map<string, Scan>();

/**
 * Every file under `directory` whose name ends in `suffix`, skipping what is never a source, sorted:
 * the lockfile beside a manifest, and every folder holding a manifest of its own, which is another
 * package (proposal 18).
 */
export function findSources(directory: string, suffix: string): readonly string[] {
  const root = resolve(directory);
  const key = `${suffix}\0${root}`;
  const kept = keptScans.get(key);
  if (kept !== undefined && holds(kept)) {
    return kept.sources;
  }
  const startedAt = Date.now();
  const scan = scanned(root, suffix);
  const settled =
    scan.directories.has(root) &&
    [...scan.directories.values()].every((mtime) => mtime < startedAt - settledMilliseconds);
  if (settled) {
    keptScans.set(key, scan);
  } else {
    keptScans.delete(key);
  }
  return scan.sources;
}

/**
 * One walk for the sources and the directories alike. Any name ending in `suffix` is a source,
 * a directory's too, which then is reported where a root names no file.
 */
function scanned(root: string, suffix: string): Scan {
  const entries = globSync([`**/*${suffix}`, `**/${manifestFileName}`, '**/'], {
    cwd: root,
    exclude: excludedDirectories,
    withFileTypes: true,
  }).map((entry) => ({ entry, path: join(entry.parentPath, entry.name) }));
  const directories = new Map<string, number>();
  for (const { entry, path } of entries) {
    const mtime = entry.isFile() ? undefined : mtimeOf(path);
    if (mtime !== undefined) {
      directories.set(path, mtime);
    }
  }
  const manifests = new Set(
    entries.flatMap(({ entry }) =>
      entry.isFile() && entry.name === manifestFileName ? [entry.parentPath] : [],
    ),
  );
  const sources = entries.flatMap(({ entry, path }) =>
    path !== root &&
    entry.name.endsWith(suffix) &&
    packageFileOf(path, root, (folder) => manifests.has(folder)) === 'own'
      ? [path]
      : [],
  );
  return { sources: sources.sort(), directories };
}

/** Whether every directory `scan` walked keeps the mtime it had. */
function holds(scan: Scan): boolean {
  return [...scan.directories].every(([path, mtime]) => mtimeOf(path) === mtime);
}

/** The mtime of the directory at `path`, through a link; `undefined` when it is no directory now. */
function mtimeOf(path: string): number | undefined {
  const stat = statOnDisk(path);
  return stat?.isDirectory() ? stat.mtimeMs : undefined;
}
