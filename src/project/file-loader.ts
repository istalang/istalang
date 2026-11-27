/**
 * Loads the project's modules from disk, for import paths in the toolchain's syntax (§13.1,
 * foundation/language/names/import-paths.ts): one starting with `./` or `../` goes from the
 * importing file, any other from the project root, and a path out of that syntax names no file
 * here. A module's id is its file's path from the project root under `/pkg` (module-ids.ts), so
 * every path that reaches one file names one module, and the id and the root give back the file.
 * A file outside the root keeps the `..` its path climbs by.
 *
 * Locating a file only checks that it is there; the loading core reads it once, when it loads the
 * module. A path to nothing, or to a directory, is simply not a module. Any other error is the
 * system refusing, and propagates for the app to report. Which files are there, and what they hold,
 * is the files seam's (project-files.ts): the disk, or open documents over it. A module's label is
 * its file's path from the project root, the directory the toolchain runs in (project.ts), which
 * is how diagnostics show it.
 */

import { dirname, relative, resolve, sep } from 'node:path';
import { type ModuleId, projectModuleId, projectPathOf } from '../compiler/program/module-ids.ts';
import type { LocatedModule, ModuleLoader } from '../compiler/program/program.ts';
import { importPathOf } from '../foundation/language/names/import-paths.ts';
import { isTestModulePath } from '../foundation/language/well-known/testing.ts';
import { memo } from '../foundation/structures/memo/index.ts';
import { diskFiles, type ProjectFiles } from './project-files.ts';

export const sourceExtension = '.ista';

/** The loader of the `files` of the project at `root`. */
export function fileLoader(root: string, files: ProjectFiles = diskFiles): ModuleLoader {
  return (path, importer) => {
    const file = filePathOf(path, importer, root);
    return file === undefined ? undefined : locateFile(file, root, files);
  };
}

/** The module in `file`, an absolute path; `undefined` when `files` has no such file. */
export function locateFile(
  file: string,
  root: string,
  files: ProjectFiles = diskFiles,
): LocatedModule | undefined {
  if (!files.isFile(file)) {
    return;
  }
  return { ...namesOf(file, root), read: () => files.read(file) };
}

/** What a located module is called, which its file and the project root alone decide. */
type ModuleNames = Omit<LocatedModule, 'read'>;

/**
 * Each file's names, by project root, then file: an editor locates every root of its project at
 * every keystroke, and making an id and a relative path per file was most of a build's time.
 */
const located = new Map<string, Map<string, ModuleNames>>();

function namesOf(file: string, root: string): ModuleNames {
  const byFile = memo(located, root, () => new Map<string, ModuleNames>());
  return memo(byFile, file, () => {
    const label = relative(root, file);
    return { id: moduleIdOfLabel(label), label, isTest: isTestModulePath(file) };
  });
}

/** The id of the module in `file`, an absolute path, in the project at `root`. */
export function moduleIdOfFile(file: string, root: string): ModuleId {
  return moduleIdOfLabel(relative(root, file));
}

/** The id of the module whose file is at `label` from the project root. */
function moduleIdOfLabel(label: string): ModuleId {
  return projectModuleId(withoutExtension(label.split(sep).join('/')));
}

/**
 * The file holding the module `id` of the project at `root`, an absolute path; `undefined` for a
 * module that isn't a project file.
 */
export function fileOfModule(id: ModuleId, root: string): string | undefined {
  const path = projectPathOf(id);
  return path === undefined ? undefined : `${resolve(root, path)}${sourceExtension}`;
}

/** The file a path names, or `undefined` when it isn't in the toolchain's syntax. */
function filePathOf(path: string, importer: ModuleId, projectRoot: string): string | undefined {
  const read = importPathOf(path);
  if (read === undefined || read.names.length === 0) {
    return;
  }
  const { climbs, names } = read;
  const base = climbs.length === 0 ? projectRoot : directoryOf(importer, projectRoot);
  return base === undefined ? undefined : `${resolve(base, ...climbs, ...names)}${sourceExtension}`;
}

/** The directory of a module on disk; `undefined` for a module that isn't a file. */
function directoryOf(id: ModuleId, root: string): string | undefined {
  const file = fileOfModule(id, root);
  return file === undefined ? undefined : dirname(file);
}

/** A path as an import names it: without the `.ista` it implies. A root may lack it. */
function withoutExtension(path: string): string {
  return path.endsWith(sourceExtension) ? path.slice(0, -sourceExtension.length) : path;
}
