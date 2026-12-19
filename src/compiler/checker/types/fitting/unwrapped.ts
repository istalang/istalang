/**
 * Optional operators read the value beside none from its checked form (§10.4, §12). An explicit
 * `T?` gives `T` for every instantiation. A boxed type may exclude values, so its layout alone
 * cannot establish that it admits None. An operator works on any type that may hold none, and is
 * only warned of on one that provably never does, which narrowing makes common.
 */

import type { Checker } from '../../check.ts';
import { admitsNone, mayBeNone, presentPart } from '../algebra/index.ts';
import { optionalInner } from '../identity/identity.ts';
import { budgetReadingOf, mayHold, mustHold } from '../type/answers.ts';
import { membersOf, type Type } from '../type/index.ts';
import { isPrimitive } from '../type/primitives.ts';
import { outerLayoutOf, unfolded } from '../type/recursive-types.ts';
import type { TypeRules } from '../type/type-rules.ts';
import { resultPartsOf } from '../type/well-known.ts';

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
 * What an optional operator (`??`, `?.`, `?`, `!`) works on in a value of `type`: `unwrapped`'s,
 * or what `type` holds beside `none` where it may hold it without provably doing so (a type
 * parameter, a question past its budget); undefined where it provably never holds `none`, which
 * makes the operator redundant (proposal 19, Rule 4).
 */
export function besidePossibleNone(type: Type, rules: TypeRules): Type | undefined {
  const inner = unwrapped(type, rules);
  if (inner !== undefined || !mayHold(mayBeNone(type, rules), 'holds')) {
    return inner;
  }
  return unfolded(presentPart(type, rules));
}

/**
 * What a value of `type` holds beside `none`, as joining reads it: `unwrapped`'s, or `type` itself
 * where it never holds `none`; undefined for `None`, which holds nothing beside it.
 */
export function heldBesideNone(type: Type, rules: TypeRules): Type | undefined {
  const part = unwrapped(type, rules) ?? type;
  return isPrimitive(part, 'Never') ? undefined : part;
}

/**
 * The Result a value of `type` is, or holds beside `none`, with its parts: what a `?`'s Err exit
 * returns into from a function giving `type` (§12); undefined where it is no Result, optional or not.
 */
export function heldResult(
  checker: Pick<Checker, 'wellKnownType' | 'typeRules'>,
  type: Type,
): { readonly type: Type; readonly ok: Type; readonly err: Type } | undefined {
  const held = heldBesideNone(type, checker.typeRules);
  const parts = held && resultPartsOf(checker, held);
  return held && parts && { type: held, ...parts };
}
