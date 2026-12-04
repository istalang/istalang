/**
 * What an open type (a type parameter, an inference variable, an associated type) is known to be
 * below by the bounds the program gives it (`TypeRules.knownBoundsOf`): the readers that take the
 * type, never its declaration, so an instantiation's or a variable's own bounds are the ones read.
 */

import type { Type } from '../../type/index.ts';
import type { TypeRules } from '../../type/type-rules.ts';
import { memberUnionOf, typeBoundOf } from './guarantees.ts';

/**
 * The union `type` itself stands for one member of (§8.1): a member parameter's, the one it carries
 * or its declared one, its variable's, an associated type's its bound makes one stand so; undefined
 * for any other type, a meet or a difference over one among them included, none being one member
 * itself.
 */
export function unionStoodFor(
  type: Type,
  rules: Pick<TypeRules, 'knownBoundsOf'>,
): Type | undefined {
  return type.kind === 'parameter' || type.kind === 'variable' || type.kind === 'associated'
    ? memberUnionOf(rules.knownBoundsOf(type))
    : undefined;
}

/**
 * The type an open `type` (a parameter, a variable, an associated type) is below by its bounds'
 * relations (`typeBoundOf`); undefined for any other type, or one bounded by traits only.
 */
export function openTypeBoundOf(
  type: Type,
  rules: Pick<TypeRules, 'knownBoundsOf'>,
): Type | undefined {
  return type.kind === 'parameter' || type.kind === 'variable' || type.kind === 'associated'
    ? typeBoundOf(rules.knownBoundsOf(type))
    : undefined;
}
