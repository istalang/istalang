/**
 * What checking reads of its Program and its Bindings, as inputs of the checker's revision
 * (foundation/structures/memo/entries/): each answer is recorded in the entry computing now, so a
 * later revision takes an entry over whenever what it read still answers alike, however much else
 * changed (docs/work/done/m6-m7/incremental-checking.md §1, §4).
 *
 * - A module is read in parts (its items, the modules its imports name, a function's body, the
 *   nodes holding a node, its tree, the imports naming no module), never whole, so an entry depends only on the parts it used.
 * - Every Bindings answer is an input too. Entities compare by identity, which holds across
 *   revisions for every node a revision's tree kept (binder/entities/index.ts); lists and maps
 *   compare item by item.
 * - A bare variant is read as the one its expected type chooses, not as every variant so named, and
 *   one no enum is expected of as those its module can qualify it through, so an enum added
 *   elsewhere changes only the entries whose choice it changes.
 * - Which module declares each declaration is a Bindings answer too (`itemModuleOf`,
 *   `declarationModuleOf`): binding stamps every declaration of a tree with its module, items'
 *   parts and local ones, a function the fields of an item read as among them, and keeps what the
 *   tree declared with its bindings (binder/module/module-bindings.ts), so nothing is indexed per
 *   Program.
 */

import { isError } from '../../../../foundation/diagnostics/diagnostic.ts';
import { compareOrdered } from '../../../../foundation/language/values/order.ts';
import type { LanguageModule } from '../../../../foundation/language/well-known/index.ts';
import { sameEntries, sameItems } from '../../../../foundation/structures/equality.ts';
import type { Entries } from '../../../../foundation/structures/memo/entries/index.ts';
import type {
  Bindings,
  NameBinding,
  NamedFunction,
  Publication,
} from '../../../binder/bindings.ts';
import type { Entity } from '../../../binder/entities/index.ts';
import type { VariantEntity, VariantsEntity } from '../../../binder/entities/types.ts';
import { sameNameOrigins, sameOrigin } from '../../../binder/function-names.ts';
import { importRefusal } from '../../../program/import-rules.ts';
import { type ModuleId, packageOfModule } from '../../../program/module-ids.ts';
import {
  importedModules,
  isStdModule,
  isTestModule,
  mayNamePrivate,
  programModule,
} from '../../../program/modules.ts';
import type { Program } from '../../../program/program.ts';
import type { FunctionDeclaration } from '../../../syntax/declarations/functions.ts';
import type { ImportItem } from '../../../syntax/declarations/module-directives.ts';
import type { EnumDeclaration } from '../../../syntax/declarations/type-declarations.ts';
import { bodyOf, type SyntaxNode } from '../../../syntax/tree/index.ts';
import { ancestorsOf } from '../../../syntax/tree/traversal.ts';
import type { CheckerNote, ProgramInputs } from '../../contexts/context.ts';

/** Checking's reads of `program`, recorded in `entries`. */
export function programInputs(
  entries: Entries<CheckerNote>,
  program: Program,
  bindings: Bindings,
): ProgramInputs {
  // A module an earlier program had may be gone: what was read of it answers no more.
  const isThere = (module: ModuleId) => program.modules.has(module);
  return {
    ...packageInputs(entries, program),
    ...treeInputs(entries, program, isThere),
    stdLiterals: entries.input({ name: 'std literal operations', read: () => program.stdLiterals }),
    itemsOf: entries.input({
      name: 'items of',
      read: (module: ModuleId) => programModule(program, module).tree.root.items,
      isThere,
      equal: sameItems(),
    }),
    modules: entries.input({
      name: 'modules',
      read: () => [...program.modules.keys()].sort(compareOrdered),
      equal: sameItems(),
    }),
    importedBy: entries.input({
      name: 'imported by',
      read: (module: ModuleId) => importedModules(program, module),
      equal: sameItems(),
    }),
    role: entries.input({
      name: 'role',
      read: (role: LanguageModule) => program.roles[role],
    }),
    variantNamed: entries.input({
      name: 'variant named',
      read: (
        naming: VariantsEntity,
        enums: readonly EnumDeclaration[],
      ): VariantEntity | undefined =>
        bindings.candidatesOf(naming).find((candidate) => enums.includes(candidate.enum)),
    }),
    variantsQualifiableIn: entries.input({
      name: 'variants qualifiable in',
      read: (naming: VariantsEntity): readonly VariantEntity[] =>
        bindings.candidatesOf(naming).filter((candidate) => {
          const named = bindings.topLevelNamed(naming.module, candidate.enum.name.text);
          return named?.kind === 'type' && named.declaration === candidate.enum;
        }),
      equal: sameItems(),
    }),
  };
}

/** The trees of `program`'s modules, by the parts checking reads. */
function treeInputs(
  entries: Entries<CheckerNote>,
  program: Program,
  isThere: (module: ModuleId) => boolean,
): Pick<
  ProgramInputs,
  'treeOf' | 'unloadedImportsIn' | 'hasImplementation' | 'bodyOf' | 'holdersOf'
> {
  return {
    treeOf: entries.input({
      name: 'tree of',
      read: (module: ModuleId) => programModule(program, module).tree,
      isThere,
    }),
    unloadedImportsIn: entries.input({
      name: 'unloaded imports in',
      read: (module: ModuleId) =>
        programModule(program, module)
          .diagnostics.filter(isError)
          .map(({ span }) => span.start),
      isThere,
      equal: sameItems(),
    }),
    hasImplementation: entries.input({
      name: 'function implementation presence',
      read: (module: ModuleId, declaration: FunctionDeclaration) =>
        declaration.isExtern || programModule(program, module).tree.bodies.has(declaration),
      isThere,
    }),
    bodyOf: entries.input({
      name: 'body of',
      read: (module: ModuleId, declaration: FunctionDeclaration) =>
        bodyOf(programModule(program, module).tree, declaration),
      isThere,
    }),
    holdersOf: entries.input({
      name: 'holders of',
      read: (module: ModuleId, node: SyntaxNode) => {
        const path = ancestorsOf(programModule(program, module).tree, node);
        return path.at(-1)?.kind === 'Module' ? path.slice(0, -1) : [];
      },
      isThere,
      equal: sameItems(),
    }),
  };
}

/** `bindings`, each answer recorded in `entries`. */
export function recordedBindings(entries: Entries<CheckerNote>, bindings: Bindings): Bindings {
  const sameList = sameItems();
  const sameNames = sameEntries();
  return {
    ...recordedScopes(entries, bindings),
    entityOf: entries.input({ name: 'entity of', read: bindings.entityOf }),
    primitiveNamed: entries.input({ name: 'primitive declaration', read: bindings.primitiveNamed }),
    publicationsOf: entries.input({
      name: 'published bindings',
      read: bindings.publicationsOf,
      equal: samePublications,
    }),
    namespaceModule: entries.input({ name: 'namespace module', read: bindings.namespaceModule }),
    namespaceMember: entries.input({ name: 'namespace member', read: bindings.namespaceMember }),
    exportsOf: entries.input({ name: 'exports of', read: bindings.exportsOf, equal: sameNames }),
    moduleOf: entries.input({ name: 'module of entity', read: bindings.moduleOf }),
    isTopLevel: entries.input({ name: 'is top level', read: bindings.isTopLevel }),
    itemModuleOf: entries.input({ name: 'item module of', read: bindings.itemModuleOf }),
    declarationModuleOf: entries.input({
      name: 'declaration module of',
      read: bindings.declarationModuleOf,
    }),
    candidatesOf: entries.input({
      name: 'candidates of',
      read: bindings.candidatesOf,
      equal: sameList,
    }),
    implicitParameterOf: entries.input({
      name: 'implicit parameter of',
      read: bindings.implicitParameterOf,
    }),
    transientsOf: entries.input({
      name: 'transients of',
      read: bindings.transientsOf,
      equal: sameList,
    }),
    originsOf: entries.input({
      name: 'name origins',
      read: bindings.originsOf,
      equal: sameBindings,
    }),
    diagnosticsOf: entries.input({
      name: 'binder diagnostics of',
      read: bindings.diagnosticsOf,
      equal: sameList,
    }),
  };
}

/** What `bindings` says a module's scopes see, each answer recorded in `entries`. */
function recordedScopes(
  entries: Entries<CheckerNote>,
  bindings: Bindings,
): Pick<
  Bindings,
  'visibleAt' | 'functionsNamed' | 'topLevelNamed' | 'topLevelNames' | 'topLevelEntities'
> {
  const sameList = sameItems();
  return {
    visibleAt: entries.input({
      name: 'visible at',
      read: bindings.visibleAt,
      equal: sameEntries(),
    }),
    functionsNamed: entries.input({
      name: 'function overloads in scope',
      read: bindings.functionsNamed,
      equal: sameFunctions,
    }),
    topLevelNamed: entries.input({ name: 'top-level named', read: bindings.topLevelNamed }),
    topLevelNames: entries.input({
      name: 'top-level names',
      read: bindings.topLevelNames,
      equal: sameList,
    }),
    topLevelEntities: entries.input({
      name: 'top-level entities',
      read: bindings.topLevelEntities,
      equal: sameList,
    }),
  };
}

/** Whether a module is std, each answer recorded in `entries`. */
export function isStdInput(entries: Entries<CheckerNote>, program: Program) {
  return entries.input({
    name: 'is std',
    read: (module: ModuleId | undefined) => isStdModule(program, module),
  });
}

const sameBindings = sameItems<NameBinding>(
  (a, b) => a.entity === b.entity && sameOrigin(a.spelling, b.spelling),
);
const sameRoutes = sameEntries<ImportItem | undefined, readonly Entity[]>(sameItems());
const samePublications = sameEntries<string, Publication>(
  (a, b) =>
    a.entity === b.entity && sameRoutes(a.routes, b.routes) && sameBindings(a.bindings, b.bindings),
);
const sameFunctions = sameItems<NamedFunction>(
  (a, b) =>
    a.declaration === b.declaration && a.name === b.name && sameNameOrigins(a.origins, b.origins),
);

/** What checking reads of the packages modules belong to: private access, and which they are. */
function packageInputs(
  entries: Entries<CheckerNote>,
  program: Program,
): Pick<
  ProgramInputs,
  'mayNamePrivate' | 'isTestModule' | 'mayImport' | 'isDataModule' | 'packageOf'
> {
  return {
    mayImport: entries.input({
      name: 'may import',
      read: (reader: ModuleId, imported: ModuleId) =>
        importRefusal(program, reader, imported) === undefined,
    }),
    isTestModule: entries.input({
      name: 'is test module',
      read: (module: ModuleId) => isTestModule(program, module),
    }),
    isDataModule: entries.input({
      name: 'data module',
      read: (module: ModuleId) => program.dataModules.has(module),
    }),
    mayNamePrivate: entries.input({
      name: 'private name access',
      read: (reader: ModuleId, owner: ModuleId) => mayNamePrivate(program, reader, owner),
    }),
    packageOf: entries.input({
      name: 'package of',
      read: (module: ModuleId) => program.packages.get(packageOfModule(module)),
    }),
  };
}
