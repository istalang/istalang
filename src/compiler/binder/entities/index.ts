/**
 * What a name denotes, as the binder hands it to the checker: the binder's output vocabulary.
 *
 * - Entities point at the syntax that declares them and carry nothing derived. Their types and
 *   meaning are the checker's, keyed by entity identity. An entity is made once per node it stands
 *   for (a function set once per list of overloads), however often a module is bound, so a segment
 *   an edit left alike keeps its nodes (parser/incremental/reuse.ts) and with them its entities,
 *   and everything the checker took over about them.
 * - What depends on the whole program is a query on Bindings, memoized per Program: a function
 *   set's overloads with the prelude's joined, a bare variant's candidates.
 * - Values and types share one namespace per scope. Naming conventions keep them apart (types are
 *   PascalCase, values camelCase), and a type in value position is how `Duration.zero()`,
 *   `Float(3)` and `T.zero()` are written.
 * - Each family of entities has its own file beside this one: variables (local functions among
 *   them), a block's implicit parameter, types and variants, function sets, namespaces.
 */

import type { Convention } from '../../../foundation/language/names/naming.ts';
import type { PrimitiveName } from '../../../foundation/language/primitives.ts';
import type { ModuleId } from '../../program/module-ids.ts';
import type {
  EnumDeclaration,
  TraitDeclaration,
} from '../../syntax/declarations/type-declarations.ts';
import type { TypeParameter } from '../../syntax/declarations/type-parameters.ts';
import type { FunctionsEntity } from './functions.ts';
import type { NamespaceEntity } from './namespaces.ts';
import type { SelfEntity, TypeEntity, VariantEntity, VariantsEntity } from './types.ts';
import { localFunctionOf, type VariableEntity } from './variables.ts';

/** A language built-in type (§4.1). */
export interface PrimitiveEntity {
  readonly kind: 'primitive';
  readonly name: PrimitiveName;
}

export type Entity =
  | VariableEntity
  | FunctionsEntity
  | TypeEntity
  | PrimitiveEntity
  | SelfEntity
  | VariantEntity
  | VariantsEntity
  | NamespaceEntity;

const entityConventions = {
  functions: 'function',
  namespace: 'value',
  primitive: 'type',
  self: 'type',
  type: 'type',
  variant: 'type',
  variants: 'type',
} as const satisfies Record<Exclude<Entity['kind'], 'variable'>, Convention>;

/** The naming convention of a declaration, including a function bound as a local variable. */
export function conventionOf(entity: Entity): Convention {
  if (entity.kind === 'variable') {
    return localFunctionOf(entity) === undefined ? 'value' : 'function';
  }
  return entityConventions[entity.kind];
}

/** What names may follow and a dot: a module's namespace, or an enum's variants. */
export type Qualifier = NamespaceEntity | (TypeEntity & { readonly declaration: EnumDeclaration });

/**
 * Whether `entity` is a qualifier itself; an alias may stand for one (binder/link/qualifiers.ts).
 */
export function qualifies(entity: Entity): entity is Qualifier {
  return (
    entity.kind === 'namespace' ||
    (entity.kind === 'type' && entity.declaration.kind === 'EnumDeclaration')
  );
}

/** Whether `entity` is an alias, which may stand for a qualifier once linked (§4.6). */
export function isAlias(entity: Entity): boolean {
  return entity.kind === 'type' && entity.declaration.kind === 'TypeAliasDeclaration';
}

/** Whether `entity` is a type, as a name written in a type must be. */
export function namesType(entity: Entity): entity is TypeEntity | PrimitiveEntity | SelfEntity {
  return entity.kind === 'type' || entity.kind === 'primitive' || entity.kind === 'self';
}

/** Whether `entity` is a trait, as a name after `is` or `any` must be (§8.1, §8.3). */
export function namesTrait(
  entity: Entity | undefined,
): entity is TypeEntity & { readonly declaration: TraitDeclaration } {
  return entity?.kind === 'type' && entity.declaration.kind === 'TraitDeclaration';
}

/** Whether `entity` is a type parameter (§8.1). */
export function namesTypeParameter(
  entity: Entity | undefined,
): entity is TypeEntity & { readonly declaration: TypeParameter } {
  return entity?.kind === 'type' && entity.declaration.kind === 'TypeParameter';
}

/**
 * The module stamped on `entity` when binding made it; none for what no module's bindings make:
 * a primitive, a bare variant's candidates, a variable a sugar's core declares.
 */
export function moduleStampOf(entity: Entity): ModuleId | undefined {
  switch (entity.kind) {
    case 'primitive':
    case 'variants':
      return undefined;
    case 'functions':
      return entity.origin?.module;
    default:
      return entity.module;
  }
}
