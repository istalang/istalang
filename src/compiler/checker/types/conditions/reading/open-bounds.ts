/**
 * What an open type (a type parameter, an inference variable, a computed type) is known to be
 * below by the bounds the program gives it (`TypeRules.openBoundOf`): the readers that take the
 * type, never its declaration, so an instantiation's or a variable's own bounds are the ones read.
 * Every open kind is read alike (`isOpaque`), from one source per case it may be, so a field's
 * entry is read as a parameter's bounds are, and a value of any of them is a value of its bound
 * (Rules 3 and 5); a difference over one is read as narrowing it (`T - None` under `T: Point?`).
 */

import { isOpaque } from '../../type/computed/computed-types.ts';
import type { Condition } from '../../type/conditions/conditions.ts';
import type { Type } from '../../type/index.ts';
import type { TypeRules } from '../../type/type-rules.ts';
import { narrowsOpen } from '../../type/value-guarantees.ts';
import { memberUnionOf, typeBoundOf, upperBoundOf } from './guarantees.ts';

/** The rules the open bounds read. */
type BoundRules = Pick<TypeRules, 'openBoundOf'>;

/**
 * The union `type` itself stands for one member of (§8.1): a member parameter's, the one it carries
 * or its declared one, its variable's, an associated type's or an entry's its bound makes one stand
 * so; undefined for any other type, a meet or a difference over one among them included, none
 * being one member itself.
 */
export function unionStoodFor(type: Type, rules: BoundRules): Type | undefined {
  return openBound(type, rules, memberUnionOf);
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

/** What `read` makes of what an open `type` is known by; undefined for any other type. */
function openBound(
  type: Type,
  rules: BoundRules,
  read: (known: Condition) => Type | undefined,
): Type | undefined {
  return isOpaque(type) || narrowsOpen(type) ? rules.openBoundOf(type, read) : undefined;
}
