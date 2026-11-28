/**
 * Loads the project's modules from disk, for import paths in the toolchain's syntax (§13.1,
 * foundation/language/names/import-paths.ts): a relative path goes from the importing module's
 * folder, and an absolute one under `/pkg` from the project root; any other names no file here. A
 * module's id is its file's path from the project root under `/pkg` (module-ids.ts), so every path
 * that reaches one file names one module, and the id and the root give back the file. A file
 * outside the root, or one whose name no path segment can hold, is no module.
 *
 * Locating a file only checks that it is there; the loading core reads it once, when it loads the
 * module. A path to nothing, or to a directory, is simply not a module. Any other error is the
 * system refusing, and propagates for the app to report. Which files are there, and what they hold,
 * is the files seam's (project-files.ts): the disk, or open documents over it. A module's label is
 * its file's path from the project root, the directory the toolchain runs in (project.ts), which
 * is how diagnostics show it.
 */

import { isAbsolute, relative, resolve, sep } from 'node:path';
import {
  importedModuleId,
  type ModuleId,
  moduleIdOf,
  projectPathOf,
} from '../compiler/program/module-ids.ts';
import type { LocatedModule, ModuleLoader } from '../compiler/program/program.ts';
import { packageRoot } from '../foundation/language/names/path-segments.ts';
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

/** The module in `file`, an absolute path; `undefined` when it holds none (`fileModuleOf`). */
export function locateFile(
  file: string,
  root: string,
  files: ProjectFiles = diskFiles,
): LocatedModule | undefined {
  const found = fileModuleOf(file, root, files);
  return typeof found === 'string' ? undefined : found;
}

/**
 * Why a file holds no module of the project: no file is there, it lies outside the project, or its
 * name holds what no path segment does (§13.1), so no import could name it.
 */
export type NoModule = 'missing' | 'outside' | 'unnamed';

/** The module in `file`, an absolute path, of the project at `root`, or why it holds none. */
export function fileModuleOf(
  file: string,
  root: string,
  files: ProjectFiles = diskFiles,
): LocatedModule | NoModule {
  if (!files.isFile(file)) {
    return 'missing';
  }
  const names = namesOf(file, root);
  if (names === undefined) {
    const label = relative(root, file);
    return label === '..' || label.startsWith(`..${sep}`) || isAbsolute(label)
      ? 'outside'
      : 'unnamed';
  }
  return { ...names, read: () => files.read(file) };
}

/** What a located module is called, which its file and the project root alone decide. */
type ModuleNames = Omit<LocatedModule, 'read'>;

/**
 * Each file's names, by project root, then file: an editor locates every root of its project at
 * every keystroke, and making an id and a relative path per file was most of a build's time.
 */
const located = new Map<string, Map<string, ModuleNames | undefined>>();

function namesOf(file: string, root: string): ModuleNames | undefined {
  const byFile = memo(located, root, () => new Map<string, ModuleNames | undefined>());
  return memo(byFile, file, () => {
    const label = relative(root, file);
    const id = moduleIdOfLabel(label);
    return id === undefined ? undefined : { id, label, isTest: isTestModulePath(file) };
  });
}

/** The id of the module in `file`, an absolute path, in the project at `root`; undefined for none. */
export function moduleIdOfFile(file: string, root: string): ModuleId | undefined {
  return moduleIdOfLabel(relative(root, file));
}

/** The id of the module whose file is at `label` from the project root. */
function moduleIdOfLabel(label: string): ModuleId | undefined {
  return moduleIdOf(`${packageRoot}/${withoutExtension(label.split(sep).join('/'))}`);
}

/**
 * The file holding the module `id` of the project at `root`, an absolute path; `undefined` for a
 * module that isn't a project file.
 */
export function fileOfModule(id: ModuleId, root: string): string | undefined {
  const path = projectPathOf(id);
  return path === undefined ? undefined : `${resolve(root, path)}${sourceExtension}`;
}

/** The file a path names, or `undefined` when it names no project module. */
function filePathOf(path: string, importer: ModuleId, projectRoot: string): string | undefined {
  const id = importedModuleId(path, importer);
  return id === undefined ? undefined : fileOfModule(id, projectRoot);
}

/** A path as an import names it: without the `.ista` it implies. A root may lack it. */
function withoutExtension(path: string): string {
  return path.endsWith(sourceExtension) ? path.slice(0, -sourceExtension.length) : path;
}
