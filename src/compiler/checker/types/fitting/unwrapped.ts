/**
 * Optional operators read the value beside none from its checked form (§10.4, §12). An explicit
 * `T?` gives `T` for every instantiation. A boxed type may exclude values, so its layout alone
 * cannot establish that it admits None.
 */

import { admitsNone, presentPart } from '../algebra/index.ts';
import { optionalInner } from '../identity/identity.ts';
import { budgetReadingOf, mustHold } from '../type/answers.ts';
import { outerLayoutOf, unfolded } from '../type/computed-types.ts';
import { membersOf, type Type } from '../type/index.ts';
import { isPrimitive } from '../type/primitives.ts';
import type { TypeRules } from '../type/type-rules.ts';

/**
 * The present type of an optional: its written inner type, Never for None, or the difference
 * with None for a union or box that admits it. A bare parameter has no known optional layout.
 */
export function unwrapped(type: Type, rules: TypeRules): Type | undefined {
  const inner = optionalInner(type);
  if (inner !== undefined) {
    return unfolded(inner);
  }
  // A difference keeps its box layout. Prove membership against the full type, with its exclusions.
  const takesNone = (member: Type) =>
    isPrimitive(member, 'None') ||
    (outerLayoutOf(member).kind === 'any' &&
      mustHold(admitsNone(member, rules), budgetReadingOf(rules)));
  return membersOf(type).some(takesNone) ? unfolded(presentPart(type, rules)) : undefined;
}

/**
 * What a value of `type` holds beside `none`, as joining reads it: `unwrapped`'s, or `type` itself
 * where it never holds `none`; undefined for `None`, which holds nothing beside it.
 */
export function heldBesideNone(type: Type, rules: TypeRules): Type | undefined {
  const part = unwrapped(type, rules) ?? type;
  return isPrimitive(part, 'Never') ? undefined : part;
}
