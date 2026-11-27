/** Which type a static function is declared on, and the owner a type names for static calls. */

import type { PrimitiveName } from '../../../../../foundation/language/primitives.ts';
import type { ModuleId } from '../../../../program/module-ids.ts';
import type { FunctionDeclaration } from '../../../../syntax/declarations/functions.ts';
import type { Checker } from '../../../check.ts';
import { optionalInner } from '../../identity/identity.ts';
import { type ShapeKey, typeKeys } from '../../identity/type-keys.ts';
import type { NominalDeclaration, Type } from '../../type/index.ts';
import { entityType } from './named-types.ts';

/**
 * What `T?`'s static functions are declared on (§19.1, §4.6): every optional, whatever its `T`, as
 * an alias of `T | None` declares them, such as the prelude's `Optional`.
 */
const optionalOwner = 'T?';

/**
 * What static functions are declared on (§6.2, §4.6): a nominal type's declaration, a primitive's
 * name, a shape's or a recursive type's key, which no primitive's name is, or every optional.
 */
export type StaticOwner = NominalDeclaration | PrimitiveName | ShapeKey | typeof optionalOwner;

/**
 * What static functions on `type` are declared on; undefined for a type that has none, which is any
 * other: none is declared on a type parameter, an `any` type, a meet or a difference.
 */
export function staticOwnerOf(type: Type | undefined): StaticOwner | undefined {
  switch (type?.kind) {
    case 'primitive':
      return type.name;
    case 'nominal':
      return type.entity.declaration;
    case 'anonymous':
      return typeKeys.shapeKey(type);
    case 'recursive':
      return typeKeys.typeKey(type) as ShapeKey;
    case 'union':
      return optionalInner(type) === undefined ? undefined : optionalOwner;
    default:
      return undefined;
  }
}

/**
 * What the static function `declaration` of `module` is declared on: the type its owner names, an
 * alias the type it stands for; undefined for any other function, or an owner with none.
 */
export function declaredOwnerOf(
  checker: Pick<Checker, 'aliasedType' | 'typeRules' | 'bindings' | 'wellKnownEntity'>,
  module: ModuleId,
  declaration: FunctionDeclaration,
): StaticOwner | undefined {
  return declaration.owner === undefined
    ? undefined
    : staticOwnerOf(entityType(checker, checker.bindings.entityOf(module, declaration.owner)));
}
