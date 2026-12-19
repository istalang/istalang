/**
 * The type a name names (§4.2, §4.6, §6.4), whether written in a type or in a value's place: the one
 * dispatch from a bound entity to its type, which resolution, named types and pattern walks share.
 */

import { isPrimitiveName } from '../../../../../foundation/language/primitives.ts';
import { wellKnown } from '../../../../../foundation/language/well-known/index.ts';
import type { Entity } from '../../../../binder/entities/index.ts';
import type { ModuleId } from '../../../../program/module-ids.ts';
import type { NominalDeclaration } from '../../../../syntax/declarations/associated-types.ts';
import { nameDeclaredBy } from '../../../../syntax/declarations/index.ts';
import {
  declaresCondition,
  type TypeAliasDeclaration,
} from '../../../../syntax/declarations/type-declarations.ts';
import type { SyntaxNode } from '../../../../syntax/tree/index.ts';
import { parentOf } from '../../../../syntax/tree/traversal.ts';
import { unparenthesizedType } from '../../../../syntax/types/readings.ts';
import type { CheckerContext } from '../../../contexts/context.ts';
import { aliasedAs, type DeclaredAliasUse } from '../../type/alias-uses.ts';
import { fnType } from '../../type/functions/function-types.ts';
import { nominalType, parameterType, type Type } from '../../type/index.ts';
import { errorType, primitiveType } from '../../type/primitives.ts';
import { aliasAtArguments, aliasInstance } from '../matches/type-match.ts';
import { namedPathOf } from './named-paths.ts';

/**
 * The type `entity` names, given the arguments `typeArgumentsOf` finds for a generic declaration: a
 * primitive, `Self` or a type parameter, a nominal type, the prelude's `Fn` as the function type it
 * is (`fnType`), its parameters passed as its tuple's items are, or an alias as the type it
 * stands for, written through it (§4.6); the error type when `typeArgumentsOf` finds none, and
 * undefined for what names no type, a trait among them. The one dispatch from a name to its type,
 * whether written in a type (`namedType`) or in a value's place (named-types.ts).
 */
export function typeOfEntity(
  checker: Pick<CheckerContext, 'aliasedType' | 'typeRules' | 'wellKnownEntity' | 'bindings'>,
  entity: Entity,
  typeArgumentsOf: (
    declaration: NominalDeclaration | TypeAliasDeclaration,
  ) => readonly Type[] | undefined,
): Type | undefined {
  switch (entity.kind) {
    case 'primitive':
      return primitiveType(entity.name);
    case 'self':
      return parameterType(entity.owner);
    case 'type': {
      const { declaration } = entity;
      // A trait or a shape is a condition, never a type (proposal 22, Rule 1).
      if (declaresCondition(declaration)) {
        return undefined;
      }
      switch (declaration.kind) {
        case 'TypeBinder':
          return parameterType(declaration);
        case 'RequiredAssociatedType':
          // A requirement names a type only on what meets its trait (`T.Key`, §8.2).
          return undefined;
        case 'TypeAliasDeclaration': {
          const typeArguments = typeArgumentsOf(declaration);
          if (typeArguments === undefined) {
            return errorType;
          }
          const use: DeclaredAliasUse = { kind: 'alias', declaration, arguments: typeArguments };
          return aliasedAs(aliasAtArguments(checker, declaration, use), use);
        }
        case 'AssociatedType':
          // Named bare inside its own declaration, it is the type it stands for there (§5.2).
          return aliasInstance(
            declaration,
            checker.aliasedType(declaration),
            new Map(),
            checker.typeRules,
          );
        default: {
          const typeArguments = typeArgumentsOf(declaration);
          if (typeArguments === undefined) {
            return errorType;
          }
          return declaredType(checker, entity, typeArguments);
        }
      }
    }
    default:
      return undefined;
  }
}

/** Whether `entity` is the prelude's `Fn`, the one function type (§6.4). */
export function isFnType(
  checker: Pick<CheckerContext, 'wellKnownEntity'>,
  entity: Entity | undefined,
): boolean {
  return entity === checker.wellKnownEntity(wellKnown.fn);
}

/**
 * Whether `node`, through parentheses, is the `Args` a written `Fn<Args, …>` gives (§6.4): the one
 * place a tuple's items take words and an `infer` binds a pack.
 */
export function isWrittenFnArgs(
  checker: Pick<CheckerContext, 'wellKnownEntity' | 'bindings' | 'inputs'>,
  module: ModuleId,
  node: SyntaxNode,
): boolean {
  const tree = checker.inputs.treeOf(module);
  let named = parentOf(tree, node);
  while (named?.kind === 'ParenthesizedType') {
    named = parentOf(tree, named);
  }
  if (named?.kind !== 'NamedType') {
    return false;
  }
  const [args] = named.typeArguments;
  return (
    args !== undefined &&
    unparenthesizedType(args) === node &&
    isFnType(checker, namedPathOf(checker.bindings, module, named.path).entity)
  );
}

function declaredType(
  checker: Pick<CheckerContext, 'wellKnownEntity' | 'bindings'>,
  entity: Extract<Entity, { kind: 'type' }>,
  args: readonly Type[],
): Type {
  return (
    intrinsicType(checker, entity) ??
    (isFnType(checker, entity) ? fnType(args) : nominalType(entity, args))
  );
}

/** The std declaration owns an intrinsic only in the module assigned that role. */
function intrinsicType(
  checker: Pick<CheckerContext, 'wellKnownEntity' | 'bindings'>,
  entity: Extract<Entity, { kind: 'type' }>,
): Type | undefined {
  const { declaration } = entity;
  const name = nameDeclaredBy(declaration).text;
  return isPrimitiveName(name) && checker.bindings.primitiveNamed(name) === entity
    ? primitiveType(name)
    : undefined;
}
