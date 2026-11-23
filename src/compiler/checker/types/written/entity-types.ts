/**
 * The type a name names (§4.2, §4.6, §6.4), whether written in a type or in a value's place: the one
 * dispatch from a bound entity to its type, which resolution, named types and pattern walks share.
 */

import { isPrimitiveName } from '../../../../foundation/language/primitives.ts';
import { wellKnown } from '../../../../foundation/language/well-known/index.ts';
import type { Entity } from '../../../binder/entities.ts';
import type { TypeAliasDeclaration } from '../../../syntax/declarations/index.ts';
import type { CheckerContext } from '../../contexts/context.ts';
import { substitutionFor } from '../parts/substitution.ts';
import { aliasedAs } from '../type/alias-uses.ts';
import { fnType } from '../type/function-types.ts';
import { type NominalDeclaration, nominalType, parameterType, type Type } from '../type/index.ts';
import { errorType, primitiveType } from '../type/primitives.ts';
import { aliasInstance } from './type-match.ts';

/**
 * The type `entity` names, given the arguments `typeArgumentsOf` finds for a generic declaration: a
 * primitive, `Self` or a type parameter, a nominal type, the prelude's `Fn` as the function type it
 * is (`fnType`), its parameters taken by `&` as `byReference` says, or an alias as the type it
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
  byReference: readonly boolean[] = [],
): Type | undefined {
  switch (entity.kind) {
    case 'primitive':
      return primitiveType(entity.name);
    case 'self':
      return parameterType(entity.trait);
    case 'type': {
      const { declaration } = entity;
      switch (declaration.kind) {
        case 'TypeParameter':
          return parameterType(declaration);
        case 'TraitDeclaration':
        case 'RequiredAssociatedType':
          // A requirement names a type only on what meets its trait (`T.Key`, §8.2).
          return undefined;
        case 'TypeAliasDeclaration': {
          const typeArguments = typeArgumentsOf(declaration);
          if (typeArguments === undefined) {
            return errorType;
          }
          // No arguments name a generic alias as a whole, its own parameters standing in it.
          const substitution =
            typeArguments.length === 0
              ? new Map()
              : substitutionFor(declaration.typeParameters, typeArguments);
          const aliased = checker.aliasedType(declaration);
          const type = aliasInstance(declaration, aliased, substitution, checker.typeRules);
          return aliasedAs(type, { kind: 'alias', declaration, arguments: typeArguments });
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
          return declaredType(checker, entity, typeArguments, byReference);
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

function declaredType(
  checker: Pick<CheckerContext, 'wellKnownEntity' | 'bindings'>,
  entity: Extract<Entity, { kind: 'type' }>,
  args: readonly Type[],
  references: readonly boolean[],
): Type {
  return (
    intrinsicType(checker, entity) ??
    (isFnType(checker, entity) ? fnType(args, references) : nominalType(entity, args))
  );
}

/** The std declaration owns an intrinsic only in the module assigned that role. */
function intrinsicType(
  checker: Pick<CheckerContext, 'wellKnownEntity' | 'bindings'>,
  entity: Extract<Entity, { kind: 'type' }>,
): Type | undefined {
  const { declaration } = entity;
  const name = declaration.name.text;
  return isPrimitiveName(name) && checker.bindings.primitiveNamed(name) === entity
    ? primitiveType(name)
    : undefined;
}
