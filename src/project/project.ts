/**
 * A project on disk as the apps see it: the source files of the package the toolchain runs in,
 * under its root (package-root.ts), the nearest directory holding a manifest.
 *
 * Every app that compiles (each CLI command, the language server) loads its program here, so they
 * all agree on where sources are and on which loaders apply: the project's files and the std
 * modules, with the prelude (§13.1), and the checks of the manifest and lockfile beside the
 * compiler's. The roots an app names are read with the same file loader its imports use, so "no
 * such file" has one meaning.
 */

import { globSync } from 'node:fs';
import { join, resolve } from 'node:path';
import type { ModuleId } from '../compiler/program/module-ids.ts';
import { buildProgram, type LocatedModule, type Program } from '../compiler/program/program.ts';
import { vendorFolderName } from '../packages/hash.ts';
import { lockCheck, manifestCheck } from '../packages/schema/manifest-check.ts';
import { type StdSources, stdEnvironment } from '../stdlib/stdlib-loader.ts';
import {
  fileLoader,
  fileModuleOf,
  locateFile,
  type NoModule,
  sourceExtension,
} from './file-loader.ts';
import { packageLayoutOf } from './layout-reading.ts';
import { lockfileAt } from './manifests.ts';
import type { PackageLayout } from './package-layout.ts';
import {
  manifestFileName,
  packageFileOf,
  packageRootOf,
  rootLock,
  rootManifest,
} from './package-root.ts';
import { diskFiles, type ProjectFiles, statOnDisk } from './project-files.ts';
import { toolchainVersion } from './toolchain-version.ts';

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

/** A path an app named that loads no module, as given, and why. */
export interface Unloadable {
  readonly path: string;
  readonly reason: NoModule;
}

export interface Project {
  /** The program of the modules named, the package's manifest and lockfile beside them. */
  readonly program: Program;
  /** The modules the given paths load, in their order. */
  readonly named: readonly ModuleId[];
  /** The given paths that load no module. */
  readonly unloadable: readonly Unloadable[];
}

export interface ProjectOptions {
  /** The package root, `/pkg`: by default, that of the package `cwd` lies in (package-root.ts). */
  readonly root?: string;
  /** Where the project's texts come from: the disk, unless an editor lays its documents over it. */
  readonly files?: ProjectFiles;
  /** Std module sources in place of the shipped ones, for the loader and the roles alike. */
  readonly std?: StdSources;
  /** The program last loaded, whose unchanged trees the new one reuses: an editor's snapshot. */
  readonly previous?: Program | undefined;
  /** Roots no file holds, such as an editor's unsaved buffers, loaded beside the paths. */
  readonly buffers?: readonly LocatedModule[];
  /**
   * The packages `files` lay out (layout-reading.ts), where the app has read them already, as an
   * editor does to place its open documents; read from `files` by default.
   */
  readonly packages?: PackageLayout;
}

/**
 * The program rooted at the files at `paths`, from `cwd`, with the std modules and the package's
 * dependencies (layout-reading.ts), and the checks of the package's manifest and lockfile beside
 * the compiler's (packages/schema/manifest-check.ts). The manifest and the lockfile are roots
 * wherever they exist, so every app reports what is wrong with the packages, a stale lock included,
 * whichever modules it names.
 */
export function loadProject(
  cwd: string,
  paths: readonly string[],
  { files = diskFiles, root, std, previous, buffers = [], packages: given }: ProjectOptions = {},
): Project {
  const packageRoot = root ?? packageRootOf(cwd, files);
  const packages = given ?? packageLayoutOf(packageRoot, files);
  const place = { root: packageRoot, cwd: resolve(cwd), packages };
  const loader = fileLoader(place, files);
  const roots = paths.map((path) => ({
    path,
    found: fileModuleOf(resolve(cwd, path), place, files),
  }));
  const manifest = locateFile(join(packageRoot, manifestFileName), place, files);
  const lockfile = lockfileAt(packageRoot, files);
  const program = buildProgram(
    {
      roots: [
        ...roots.flatMap(({ found }) => (typeof found === 'string' ? [] : [found])),
        ...(manifest === undefined ? [] : [manifest]),
        ...(lockfile === undefined ? [] : [lockfile]),
        ...buffers,
      ],
      ...stdEnvironment([loader], std),
      constantChecks: [
        manifestCheck(
          rootManifest,
          toolchainVersion(),
          (path) => loader(path, rootManifest) !== undefined,
          packages.problems,
        ),
        lockCheck(rootLock),
      ],
      mounts: packages.mounts,
      packages: packages.identities,
    },
    previous,
  );
  const unloadable = roots.flatMap(({ path, found }) =>
    typeof found === 'string' ? [{ path, reason: found }] : [],
  );
  const named = [
    ...new Set(roots.flatMap(({ found }) => (typeof found === 'string' ? [] : [found.id]))),
  ];
  return { program, named, unloadable };
}
