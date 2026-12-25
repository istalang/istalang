/**
 * What a Program answers of a module: its roles (test, std), the package it belongs to, and what
 * it may import or name of another's privates (§13.1, proposal 18): a private (`_`) name is its
 * module's and its package's tests', and an internal module (a `_` file or folder) its package's.
 */

import { modulePlaceOf } from '../../foundation/language/names/import-paths.ts';
import { isPrivate } from '../../foundation/language/names/naming.ts';
import { nodesReachedFrom } from '../../foundation/structures/graphs/reachable.ts';
import { unreachable } from '../../foundation/structures/unreachable.ts';
import { type ModuleId, packageOfModule } from './module-ids.ts';
import type { Program, ProgramModule } from './program.ts';

/** The module `module` of `program`; every module a phase names is one of its program's. */
export function programModule(program: Program, module: ModuleId): ProgramModule {
  const loaded = program.modules.get(module);
  if (loaded === undefined) {
    unreachable(`Module ${module} is not in the program.`);
  }
  return loaded;
}

/** Whether `module` is a test module (`LocatedModule.isTest`); false for one `program` lacks. */
export function isTestModule(program: Program, module: ModuleId): boolean {
  return program.modules.get(module)?.isTest === true;
}

/** The modules explicitly imported by this module, in source order. */
export function importedModules(program: Program, module: ModuleId): readonly ModuleId[] {
  return [...(program.modules.get(module)?.directiveTargets ?? [])].flatMap(
    ([directive, target]) => (directive.kind === 'ImportDeclaration' ? [target] : []),
  );
}

/**
 * The modules a program of `module` alone loads (program.ts `buildProgram`): what its imports and
 * re-exports lead to, and the language's own modules, which every program loads.
 */
export function modulesLoadedWith(program: Program, module: ModuleId): ReadonlySet<ModuleId> {
  return nodesReachedFrom([module, ...Object.values(program.roles)], (id) => [
    ...(program.modules.get(id)?.directiveTargets.values() ?? []),
  ]);
}

/**
 * A private name belongs to its module and to the test modules of its package directly importing
 * that module (§13.1).
 */
export function mayNamePrivate(program: Program, reader: ModuleId, owner: ModuleId): boolean {
  return reader === owner || mayImportPrivate(program, reader, owner);
}

/**
 * Only a test of the same package, with a direct import, can look up private declarations through
 * the import (§13.1): a dependent's tests see a library's public surface alone.
 */
export function mayImportPrivate(program: Program, reader: ModuleId, owner: ModuleId): boolean {
  return (
    isTestModule(program, reader) &&
    inOnePackage(reader, owner) &&
    importedModules(program, reader).includes(owner)
  );
}

/**
 * Why `reader` may not import `imported` (§13.1, §18), the one rule the binder reports, an editor
 * offers paths by and a report advising an import asks: a module internal to another package; or
 * `testing` or a test module, to a module that is no test. Undefined where it may.
 */
export function importRefusal(
  program: Program,
  reader: ModuleId,
  imported: ModuleId,
): 'internal' | 'forTests' | undefined {
  if (isInternalModule(imported) && !inOnePackage(reader, imported)) {
    return 'internal';
  }
  const forTests = imported === program.roles.testing || isTestModule(program, imported);
  return forTests && !isTestModule(program, reader) ? 'forTests' : undefined;
}

/** Whether two modules belong to one copy of a package. */
export function inOnePackage(first: ModuleId, second: ModuleId): boolean {
  return packageOfModule(first) === packageOfModule(second);
}

/** Whether module `id` is internal to its package: its file or a folder on its path starts with `_`. */
export function isInternalModule(id: ModuleId): boolean {
  return modulePlaceOf(id)?.path.some(isPrivate) === true;
}

/** Whether the toolchain ships `module` (`LocatedModule.isStd`); false for one `program` lacks. */
export function isStdModule(program: Program, module: ModuleId | undefined): boolean {
  return module !== undefined && program.modules.get(module)?.isStd === true;
}

/**
 * The top-level items of every module of the program's own packages, none the toolchain ships, in
 * load order: what a build lists of the program, its starts, its host externs, its constants.
 */
export function ownItems(program: Program): readonly ProgramItem[] {
  return [...program.modules.values()].flatMap((module) =>
    module.isStd === true ? [] : module.tree.root.items,
  );
}

/** A module's top-level item. */
type ProgramItem = ProgramModule['tree']['root']['items'][number];
