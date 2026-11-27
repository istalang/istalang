/**
 * What a Program answers of a module: its roles (test, std) and what it may import or name of
 * another's privates (§13.1).
 */

import { unreachable } from '../../foundation/structures/unreachable.ts';
import type { ModuleId } from './module-ids.ts';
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
 * A private name belongs to its module and to test modules directly importing that module (§13.1).
 */
export function mayNamePrivate(program: Program, reader: ModuleId, owner: ModuleId): boolean {
  return reader === owner || mayImportPrivate(program, reader, owner);
}

/** Only a test with a direct import can look up private declarations through the import (§13.1). */
export function mayImportPrivate(program: Program, reader: ModuleId, owner: ModuleId): boolean {
  return isTestModule(program, reader) && importedModules(program, reader).includes(owner);
}

/** Whether the toolchain ships `module` (`LocatedModule.isStd`); false for one `program` lacks. */
export function isStdModule(program: Program, module: ModuleId | undefined): boolean {
  return module !== undefined && program.modules.get(module)?.isStd === true;
}
