/**
 * A module's identity, and its one name: its canonical path (§13.1, proposal 18 Identity),
 * `/std/<name>` for a std module, `/pkg/<path from the package root>` for the root package's, and
 * `<copy>/<path>` for a dependency's, its copy the mount the root sees it at (`/lib/forms/form`), or
 * a chain of them (`/lib/http-router:/lib/forms/form`). Compiled names, extern keys, traces and
 * every table key spell it, so a compiled program depends neither on where a module's file lives
 * nor on where the toolchain runs. Where a module's text comes from is the loader's to know.
 *
 * - The id is branded and made only here, in the path syntax's normal form, so a file path or an
 *   import path can't stand in for one, and no module lies outside its package.
 *   Two import paths naming one module yield one id, which is how loading follows cycles once
 *   (program.ts).
 * - A module no path names, as an editor's unsaved buffer, is identified by its editor URI
 *   (`untitled:Untitled-1`), which no canonical path can equal, as each of those starts with `/`.
 */

import {
  importPathOf,
  modulePlaceOf,
  resolvedImportPath,
  spelledModulePlace,
} from '../../foundation/language/names/import-paths.ts';
import { packageRoot, stdRoot } from '../../foundation/language/names/path-segments.ts';
import { stdModulePath } from '../../foundation/language/well-known/std-paths.ts';
import { unreachable } from '../../foundation/structures/unreachable.ts';

declare const moduleBrand: unique symbol;

/** A module's identity: its canonical path, such as `/pkg/purchase/approve` or `/std/time`. */
export type ModuleId = string & { readonly [moduleBrand]: true };

/** What every std module's id starts with. */
const stdPrefix = `${stdRoot}/`;

/** What every project module's id starts with. */
const projectPrefix = `${packageRoot}/`;

/** The id of the std module `name` (§19.2), `/std/<name>`. */
export function stdModuleId(name: string): ModuleId {
  return moduleIdOf(stdModulePath(name)) ?? unreachable(`No std module's name is ${name}.`);
}

/**
 * The id of the project module at `path`, its file's path from the project root in `/`-separated
 * segments without the `.ista` it implies: `purchase/approve` is `/pkg/purchase/approve`. `path`
 * must be one a module can have (`moduleIdOf` reads one that may not be).
 */
export function projectModuleId(path: string): ModuleId {
  return moduleIdOf(`${projectPrefix}${path}`) ?? unreachable(`No module's path is ${path}.`);
}

/**
 * `path`, a module's canonical path, as its id: undefined unless it is in the path syntax's normal
 * form and names a module of a package copy, not a copy or a root.
 */
export function moduleIdOf(path: string): ModuleId | undefined {
  const place = modulePlaceOf(path);
  return place !== undefined && place.path.length > 0 && spelledModulePlace(place) === path
    ? (path as ModuleId)
    : undefined;
}

/**
 * The mounts of each copy of a package a program holds: by the copy (`/pkg`, `/lib/a`), each mount
 * its package links (`/lib/forms`) with the copy that link gives, symlinks followed. Only the
 * packages' manifests can say them; a program with no packages has none.
 */
export type PackageMounts = ReadonlyMap<string, ReadonlyMap<string, string>>;

/** The mounts of a program with no packages. */
export const noMounts: PackageMounts = new Map();

/**
 * The id of the module that the import path `path`, written in the module `importer`, names in
 * the toolchain's path syntax (§13.1), through the mounts `mounts` give; undefined when it names no
 * module's path. Whether such a module exists is the loaders' to say.
 */
export function importedModuleId(
  path: string,
  importer: ModuleId,
  mounts: PackageMounts = noMounts,
): ModuleId | undefined {
  const read = importPathOf(path);
  const target = read === undefined ? undefined : resolvedImportPath(importer, read);
  if (target === undefined || target.path.length === 0) {
    return;
  }
  const copy = target.kind === 'place' ? target.copy : mounts.get(target.from)?.get(target.mount);
  return copy === undefined
    ? undefined
    : moduleIdOf(spelledModulePlace({ copy, path: target.path }));
}

/**
 * The copy of the package holding module `id` (`/std`, `/pkg`, `/lib/a`). A module no path names
 * (an unsaved buffer) imports as the root package does, so it is the root's.
 */
export function packageOfModule(id: ModuleId): string {
  return modulePlaceOf(id)?.copy ?? packageRoot;
}

/** The id of a module no path names, by the editor URI that stands for it. */
export function unnamedModuleId(uri: string): ModuleId {
  return uri as ModuleId;
}

/** Whether the toolchain ships module `id` (§19.2): its externs are the runtime's, not a host's. */
export function isStdModuleId(id: ModuleId): boolean {
  return id.startsWith(stdPrefix);
}

/** The std name of a shipped module's id, `time` for `/std/time`; undefined for any other module. */
export function stdNameOf(id: ModuleId): string | undefined {
  return isStdModuleId(id) ? id.slice(stdPrefix.length) : undefined;
}

/** The path from the project root of a project module's id; undefined for any other module. */
export function projectPathOf(id: ModuleId): string | undefined {
  return id.startsWith(projectPrefix) ? id.slice(projectPrefix.length) : undefined;
}
