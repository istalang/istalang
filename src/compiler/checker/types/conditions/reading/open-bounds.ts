/**
 * What an open type (a type parameter, an inference variable, a computed type) is known to be
 * below by the bounds the program gives it (`TypeRules.knownBoundsOf`): the readers that take the
 * type, never its declaration, so an instantiation's or a variable's own bounds are the ones read.
 * Every open kind is read alike (`isOpaque`), a field's entry and an associated type's requirement
 * as a parameter's bounds, so a value of any of them is a value of its bound (Rules 3 and 5).
 */

import { isComputed, isOpaque } from '../../type/computed-types.ts';
import type { Condition } from '../../type/conditions/conditions.ts';
import type { Type } from '../../type/index.ts';
import type { TypeRules } from '../../type/type-rules.ts';
import { memberUnionOf, typeBoundOf, upperBoundOf } from './guarantees.ts';

/** The rules the open bounds read. */
type BoundRules = Pick<TypeRules, 'knownBoundsOf' | 'boundOf'>;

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
 * The type an open `type` is below by its bounds' relations (`typeBoundOf`); undefined for any
 * other type, or one bounded by traits only.
 */
export function openTypeBoundOf(type: Type, rules: BoundRules): Type | undefined {
  return openBound(type, rules, typeBoundOf);
}

/** The type an open `type` is below (`upperBoundOf`): its relations', else an `any` of its traits. */
export function openUpperBoundOf(type: Type, rules: BoundRules): Type | undefined {
  return openBound(type, rules, upperBoundOf);
}

/**
 * What a computed `type`'s computation bounds it by (`TypeRules.boundOf`: a struct's keys `String`,
 * a field each of its keys' entry), else what `read` makes of an open `type`'s bounds; undefined
 * for any other type.
 */
function openBound(
  type: Type,
  rules: BoundRules,
  read: (bounds: Condition) => Type | undefined,
): Type | undefined {
  if (!isOpaque(type)) {
    return undefined;
  }
  return (isComputed(type) ? rules.boundOf(type) : undefined) ?? read(rules.knownBoundsOf(type));
}
