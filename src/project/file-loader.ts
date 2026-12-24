/**
 * Loads the project's modules from disk, for import paths in the toolchain's syntax (§13.1,
 * foundation/language/names/import-paths.ts): a relative path goes from the importing module's
 * folder, an absolute one under `/pkg` from its package's root, and one under a mount from the
 * folder of the copy its package's manifest links there (packages/package-layout.ts); any other
 * names no file here. A module's id is its canonical path: its copy (`/pkg` for the project root's)
 * and its file's path from that copy's folder (module-ids.ts), so the id and the place give back
 * the file. A file outside every copy's folder, or one whose name no path segment can hold, is no
 * module.
 *
 * - An import names a module by its id, so a file in a folder two copies share (vendoring by
 *   content) loads once for each, as each copy's own module. A file named alone (a root an app
 *   gives by path, an editor's document) is the module of the copy that holds it, first in the
 *   lock's order where several do.
 * - Locating a file only checks that it is there; the loading core reads it once, when it loads the
 *   module. A path to nothing, or to a directory, is simply not a module. Any other error is the
 *   system refusing, and propagates for the app to report. Which files are there, and what they
 *   hold, is the files seam's (project-files.ts): the disk, or open documents over it.
 * - A module's label is its file's path from the directory the toolchain runs in, which is how
 *   diagnostics show it, so a run below the package root (package-root.ts) prints paths that open
 *   from where it runs.
 */

import { relative, resolve } from 'node:path';
import { importedModuleId, type ModuleId, moduleIdOf } from '../compiler/program/module-ids.ts';
import type { LocatedModule, ModuleLoader } from '../compiler/program/program.ts';
import { type ModulePlace, modulePlaceOf } from '../foundation/language/names/import-paths.ts';
import { rootCopy } from '../foundation/language/names/package-paths.ts';
import {
  sourceExtension,
  withoutSourceExtension,
} from '../foundation/language/names/source-files.ts';
import { isTestModulePath } from '../foundation/language/well-known/testing.ts';
import { memo } from '../foundation/structures/memo/index.ts';
import { holdsManifestIn, packageFileOf } from './package-root.ts';
import { type CopyFolder, copyHolding, type PackageLayout } from './packages/package-layout.ts';
import { diskFiles, type ProjectFiles, slashedPath } from './project-files.ts';

/**
 * Where a project's files are: its package root, `/pkg`; the directory labels are relative to, the
 * one the toolchain runs in, so a diagnostic's path opens from there; and the copies of the
 * packages it depends on (`noPackages` for a project without any).
 */
export interface ProjectPlace {
  readonly root: string;
  readonly cwd: string;
  readonly packages: PackageLayout;
}

/** The loader of the `files` of the project at `place`. */
export function fileLoader(place: ProjectPlace, files: ProjectFiles = diskFiles): ModuleLoader {
  const { mounts } = place.packages;
  return (path, importer) => {
    const id = importedModuleId(path, importer, mounts);
    const where = id === undefined ? undefined : whereIs(id, place);
    if (id === undefined || where === undefined || !files.isFile(where.file)) {
      return;
    }
    const found = moduleIn(id, where, place, files);
    return typeof found === 'string' ? undefined : found;
  };
}

/** The module in `file`, an absolute path; `undefined` when it holds none (`fileModuleOf`). */
export function locateFile(
  file: string,
  place: ProjectPlace,
  files: ProjectFiles = diskFiles,
): LocatedModule | undefined {
  const found = fileModuleOf(file, place, files);
  return typeof found === 'string' ? undefined : found;
}

/**
 * Why a file holds no module of the project: no file is there, it lies outside the project, its
 * name holds what no path segment does (§13.1), so no import could name it, it is the root's
 * lockfile, which the toolchain reads but no program holds, it belongs to a package nested in this
 * one (package-root.ts), or it lies in a dependency's folder but isn't one of the files that copy
 * vendors (a test module, or a file `ista verify` would report).
 */
export type NoModule = 'missing' | 'outside' | 'unnamed' | 'lockfile' | 'nested' | 'unvendored';

/** The module in `file`, an absolute path, of the project at `place`, or why it holds none. */
export function fileModuleOf(
  file: string,
  place: ProjectPlace,
  files: ProjectFiles = diskFiles,
): LocatedModule | NoModule {
  if (!files.isFile(file)) {
    return 'missing';
  }
  const held = copyHolding(file, place.root, place.packages);
  if (held === undefined) {
    return 'outside';
  }
  const id = moduleIdIn(held.copy, held.path);
  const where = id === undefined ? undefined : whereIs(id, place);
  return id === undefined || where === undefined ? 'unnamed' : moduleIn(id, where, place, files);
}

/**
 * Where a module's file is: the file, the folder of the copy holding it, and for a dependency's
 * copy the files it vendors, which alone it serves.
 */
interface ModuleFile {
  readonly file: string;
  readonly folder: string;
  /** The file's `/`-separated path in its copy's folder. */
  readonly path: string;
  readonly vendored?: ReadonlySet<string>;
}

/** The module `id` in its file, which is there, or why that file is no module of its package. */
function moduleIn(
  id: ModuleId,
  { file, folder, path, vendored }: ModuleFile,
  place: ProjectPlace,
  files: ProjectFiles,
): LocatedModule | 'lockfile' | 'nested' | 'unvendored' {
  const located = () => ({ ...namesOf(id, file, place.cwd), read: () => files.read(file) });
  if (vendored !== undefined) {
    return vendored.has(path) ? located() : 'unvendored';
  }
  const belongs = packageFileOf(file, folder, holdsManifestIn(files));
  return belongs === 'own' ? located() : belongs;
}

/** What a located module is called, which its id, its file and where the toolchain runs decide. */
type ModuleNames = Omit<LocatedModule, 'read'>;

/**
 * Each module's names, by the directory labels are relative to, then module and file: an editor
 * locates every root of its project at every keystroke, and making a relative path per file was
 * most of a build's time.
 */
const located = new Map<string, Map<string, ModuleNames>>();

function namesOf(id: ModuleId, file: string, cwd: string): ModuleNames {
  const byFile = memo(located, cwd, () => new Map<string, ModuleNames>());
  return memo(byFile, `${id}\0${file}`, () => ({
    id,
    label: relative(cwd, file),
    isTest: isTestModulePath(file),
  }));
}

/** The id of the module at `path`, a file's path from its copy's folder; undefined for none. */
function moduleIdIn(copy: string, path: string): ModuleId | undefined {
  return moduleIdOf(`${copy}/${withoutSourceExtension(slashedPath(path))}`);
}

/** The id of the module in `file`, an absolute path, in the project at `place`; undefined for none. */
export function moduleIdOfFile(file: string, place: ProjectPlace): ModuleId | undefined {
  const held = copyHolding(file, place.root, place.packages);
  return held === undefined ? undefined : moduleIdIn(held.copy, held.path);
}

/** Where the file of the module `id` is at `place`; undefined for a module of no copy it has. */
function whereIs(id: ModuleId, place: ProjectPlace): ModuleFile | undefined {
  const location = modulePlaceOf(id);
  const at = location === undefined ? undefined : fileAt(location, place);
  if (location === undefined || at === undefined) {
    return;
  }
  return {
    folder: at.folder,
    path: `${location.path.join('/')}${sourceExtension}`,
    file: `${at.file}${sourceExtension}`,
    ...(at.copy === undefined ? {} : { vendored: at.copy.files }),
  };
}

/** The file at a place of the project, in the folder of the copy holding it. */
interface PlacedFile {
  readonly file: string;
  readonly folder: string;
  /** The dependency's copy holding it; undefined for the root's own. */
  readonly copy: CopyFolder | undefined;
}

/**
 * The file `path` of `copy` in the project at `place`, by its name as `path` ends in it; undefined for
 * a copy the project doesn't have.
 */
export function fileAt(
  { copy, path }: ModulePlace,
  { root, packages }: ProjectPlace,
): PlacedFile | undefined {
  const dependency = copy === rootCopy ? undefined : packages.copies.get(copy);
  const folder = copy === rootCopy ? root : dependency?.folder;
  return folder === undefined
    ? undefined
    : { file: resolve(folder, ...path), folder, copy: dependency };
}

/**
 * The file holding the module `id` of the project at `place`, an absolute path; `undefined` for a
 * module that isn't a project file.
 */
export function fileOfModule(id: ModuleId, place: ProjectPlace): string | undefined {
  return whereIs(id, place)?.file;
}
