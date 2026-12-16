/**
 * The source files of a package as every app finds them (§13.1 project sources): each `.ista` file
 * under its root, skipping hidden folders, `node_modules/`, the root's `vendor/`, the lockfile and
 * every folder holding a manifest of its own, which is another package. A scan is kept while every
 * folder it walked is alike (project-files.ts `DiskReadings`), so an editor building at every
 * keystroke stats a few folders rather than walking the tree.
 */

import { globSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { sourceExtension } from '../foundation/language/names/source-files.ts';
import { vendorFolderName } from '../packages/hash.ts';
import { manifestFileName, packageFileOf, packageRootOf } from './package-root.ts';
import { type DiskReading, DiskReadings } from './project-files.ts';

/**
 * Never project sources: dependencies at any depth, and the project's vendored packages (§13.2).
 * Hidden directories are skipped by the glob itself.
 */
const excludedDirectories = ['**/node_modules', vendorFolderName];

/** Every source file of the package `cwd` lies in, from its root (package-root.ts), sorted. */
export function findProjectSources(cwd: string): readonly string[] {
  return findSources(packageRootOf(cwd), sourceExtension);
}

/** How many scans are kept: one per package root and suffix an app asks of. */
const keptScanCount = 64;

/**
 * The last scan of each directory for each suffix, kept while it holds. An entry is created,
 * removed or renamed only through its directory, which takes a new mtime, so a scan holds while
 * every directory it walked is alike: an editor building at every keystroke stats a few
 * directories rather than walking the tree.
 */
const keptScans = new DiskReadings<readonly string[]>(keptScanCount);

/**
 * Every file under `directory` whose name ends in `suffix`, skipping what is never a source, sorted:
 * the lockfile beside a manifest, and every folder holding a manifest of its own, which is another
 * package (proposal 18).
 */
export function findSources(directory: string, suffix: string): readonly string[] {
  const root = resolve(directory);
  return keptScans.read(`${suffix}\0${root}`, () => scanned(root, suffix));
}

/**
 * One walk for the sources and the directories alike, the scanned one first. Any name ending in
 * `suffix` is a source, a directory's too, which then is reported where a root names no file.
 */
function scanned(root: string, suffix: string): DiskReading<readonly string[]> {
  const entries = globSync([`**/*${suffix}`, `**/${manifestFileName}`, '**/'], {
    cwd: root,
    exclude: excludedDirectories,
    withFileTypes: true,
  }).map((entry) => ({ entry, path: join(entry.parentPath, entry.name) }));
  const directories = entries.flatMap(({ entry, path }) => (entry.isFile() ? [] : [path]));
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
  return { value: sources.sort(), paths: [root, ...directories.filter((path) => path !== root)] };
}
