/**
 * A module's top level (§5.1, §6.3, §13.1): every name it declares or imports, defined before
 * anything inside a declaration is bound, so declarations may come in any order.
 *
 * - Top-level functions sharing a name form one overload set (§6.3). A static function
 *   (`fn Duration.zero()`) belongs to its type, so it defines no name here.
 * - Any other name defined twice is an error. The message says which rule was broken: a name
 *   imported twice, an import clashing with a declaration (§13.1), or a plain duplicate.
 * - A named import is a placeholder until the program is linked; a namespace import is already
 *   its entity, since the program records which module its path loaded. A renamed import binds
 *   its alias alone; the export's own name in it denotes the export too, so tools reach it there.
 * - `import *` defines nothing here: which names it binds is known only once the program is
 *   linked (../link/top-level/star-imports.ts), so it is kept for linking.
 * - A module's exports are its own declarations whose names don't start with `_`; imported names
 *   are never re-exported.
 * - Each enum's variants get their entities here, so a qualified variant (`Decision.Expired`) and
 *   a bare one chosen by expected type resolve to the same entity.
 */

import { isPrivate } from '../../../foundation/language/names/naming.ts';
import { isPrimitiveName } from '../../../foundation/language/primitives.ts';
import type { ModuleId } from '../../program/module-ids.ts';
import {
  declaredFunctions,
  type FunctionDeclaration,
} from '../../syntax/declarations/functions.ts';
import type { Declaration, Module } from '../../syntax/declarations/index.ts';
import { boundName, type ImportDeclaration } from '../../syntax/declarations/module-directives.ts';
import type { EnumDeclaration } from '../../syntax/declarations/type-declarations.ts';
import { targetNames } from '../../syntax/patterns/readings.ts';
import { type Identifier, isMissingName } from '../../syntax/tree/node.ts';
import { binderDiagnostics } from '../diagnostics.ts';
import { type FunctionsEntity, functionsEntity } from '../entities/functions.ts';
import { conventionOf, type Entity } from '../entities/index.ts';
import { namespaceEntity } from '../entities/namespaces.ts';
import { typeEntity, type VariantEntity, variantEntity } from '../entities/types.ts';
import { variableEntity } from '../entities/variables.ts';
import type { LocalBinder } from './local-binder.ts';
import {
  type ImportPlaceholder,
  importPlaceholder,
  type LocalEntity,
  Scope,
  type StarImport,
} from './scope.ts';

/** A top-level name and the identifier that first declared it. */
interface TopLevelName {
  readonly name: Identifier;
  readonly entity: LocalEntity;
}

export interface ModuleScope {
  readonly scope: Scope;
  readonly topLevel: ReadonlyMap<string, TopLevelName>;
  readonly imports: readonly ImportPlaceholder[];
  readonly starImports: readonly StarImport[];
  /** Each enum's variants by name. */
  readonly variants: ReadonlyMap<EnumDeclaration, ReadonlyMap<string, VariantEntity>>;
  readonly exports: ReadonlyMap<string, Entity>;
  /**
   * The module's own declarations its exports leave out because a leading `_` keeps them private.
   */
  readonly privates: ReadonlyMap<string, Entity>;
}

type Origin = 'import' | 'declaration';

/** Defines every top-level name of `module` in a new scope under `parent`. */
export function defineModuleScope(binder: LocalBinder, module: Module, parent: Scope): ModuleScope {
  const definer = new TopLevelDefiner(
    binder,
    Scope.block(parent),
    functionSets(binder.module, module),
  );
  for (const item of module.items) {
    if (item.kind !== 'Invalid') {
      definer.defineItem(item);
    }
  }
  return {
    scope: definer.scope,
    topLevel: definer.topLevel,
    imports: definer.imports,
    starImports: definer.starImports,
    variants: variantsOf(binder, module),
    ...ownNames(definer.topLevel),
  };
}

class TopLevelDefiner {
  readonly scope: Scope;
  readonly topLevel = new Map<string, TopLevelName & { readonly origin: Origin }>();
  readonly imports: ImportPlaceholder[] = [];
  readonly starImports: StarImport[] = [];
  readonly #binder: LocalBinder;
  readonly #functionSets: ReadonlyMap<string, FunctionsEntity>;

  constructor(binder: LocalBinder, scope: Scope, functions: ReadonlyMap<string, FunctionsEntity>) {
    this.#binder = binder;
    this.scope = scope;
    this.#functionSets = functions;
  }

  defineItem(item: Declaration): void {
    switch (item.kind) {
      case 'ExportDeclaration':
        return;
      case 'ImportDeclaration':
        this.#defineImport(item);
        return;
      case 'FunctionDeclaration':
        this.#defineFunction(item);
        return;
      case 'ExternConstantDeclaration':
      case 'ContextConstantDeclaration': {
        const { name } = item;
        this.#define(name, variableEntity(this.#binder.module, name, item), 'declaration');
        return;
      }
      case 'VariableDeclaration':
        for (const name of item.targets.flatMap(targetNames)) {
          this.#define(name, variableEntity(this.#binder.module, name, item), 'declaration');
        }
        return;
      default:
        this.#define(item.name, typeEntity(this.#binder.module, item), 'declaration');
    }
  }

  #defineImport(declaration: ImportDeclaration): void {
    for (const imported of declaration.items) {
      switch (imported.kind) {
        case 'ImportedName': {
          const placeholder = importPlaceholder(imported, declaration);
          // A renamed export's own name binds nothing, but denotes the export as the alias does.
          if (imported.alias !== undefined && !isMissingName(imported.name)) {
            this.#binder.record(imported.name, placeholder);
          }
          if (this.#define(boundName(imported), placeholder, 'import')) {
            this.imports.push(placeholder);
          }
          break;
        }
        case 'ImportedNamespace': {
          const entity = namespaceEntity(this.#binder.module, imported, declaration);
          this.#define(imported.alias, entity, 'import');
          break;
        }
        case 'ImportedAll':
          this.starImports.push({ imported, declaration });
          break;
        default:
        // What recovery skipped binds nothing.
      }
    }
  }

  #define(name: Identifier, entity: LocalEntity, origin: Origin): boolean {
    const clash = clashRule(this.topLevel.get(name.text)?.origin, origin);
    const rules =
      entity.kind === 'import' || (entity.kind === 'type' && isPrimitiveName(name.text))
        ? { clash }
        : { convention: conventionOf(entity), clash };
    const defined = this.#binder.declare(this.scope, name, entity, rules);
    if (defined) {
      this.topLevel.set(name.text, { name, entity, origin });
    }
    return defined;
  }

  /** The first overload defines its set's name; a later one, or a static function, defines none. */
  #defineFunction(node: FunctionDeclaration): void {
    const set = node.owner === undefined ? this.#functionSets.get(node.name.text) : undefined;
    if (set !== undefined && set.overloads[0] === node) {
      this.#define(node.name, set, 'declaration');
      return;
    }
    this.#binder.checkConvention(node.name, 'function');
    if (set !== undefined) {
      this.#binder.record(node.name, set);
    }
  }
}

/** Which rule a second top-level definition of a name breaks (§13.1). */
function clashRule(previous: Origin | undefined, current: Origin) {
  if (previous === 'import' && current === 'import') {
    return binderDiagnostics.duplicateImport;
  }
  return previous === 'import' || current === 'import'
    ? binderDiagnostics.importClash
    : binderDiagnostics.duplicateDeclaration;
}

/**
 * A module's own declarations, exported or kept private by a leading `_`; imports are never
 * re-exported (§13.1).
 */
function ownNames(
  topLevel: ReadonlyMap<string, TopLevelName>,
): Pick<ModuleScope, 'exports' | 'privates'> {
  const exports = new Map<string, Entity>();
  const privates = new Map<string, Entity>();
  for (const [text, { entity }] of topLevel) {
    if (entity.kind !== 'import' && entity.kind !== 'namespace') {
      (isPrivate(text) ? privates : exports).set(text, entity);
    }
  }
  return { exports, privates };
}

/** A set per name of the top-level functions; static functions belong to their type instead. */
function functionSets(id: ModuleId, module: Module): ReadonlyMap<string, FunctionsEntity> {
  const sets = Map.groupBy(
    declaredFunctions(module).filter((declared) => declared.owner === undefined),
    (declared) => declared.name.text,
  );
  return new Map(
    [...sets].map(
      ([name, overloads]) => [name, functionsEntity({ module: id, name }, overloads)] as const,
    ),
  );
}

function variantsOf(
  binder: LocalBinder,
  module: Module,
): ReadonlyMap<EnumDeclaration, ReadonlyMap<string, VariantEntity>> {
  const enums = module.items.filter((item) => item.kind === 'EnumDeclaration');
  return new Map(
    enums.map((declaration) => {
      const variants = declaration.variants.filter((variant) => variant.kind === 'Variant');
      binder.checkMemberNames(
        variants.map((variant) => variant.name),
        'type',
      );
      const byName = new Map<string, VariantEntity>();
      for (const variant of variants) {
        const entity = variantEntity(binder.module, declaration, variant);
        binder.record(variant.name, entity);
        byName.set(variant.name.text, entity);
      }
      return [declaration, byName];
    }),
  );
}
