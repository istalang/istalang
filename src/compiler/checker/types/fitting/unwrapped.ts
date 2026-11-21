/**
 * What the optional operators (`?.`, `??`, `!`, §10.4) take a value apart to where it isn't `none`:
 * read from the type's form, as fitting reads layouts, so every instantiation of a generic body
 * lays the result out alike. Whether a value may be `none` at all, as a set question, is the
 * algebra's `mayBeNone`; this asks it only of an `any` type, whose layout holds `none` as a value.
 */

import { mayBeNone, presentPart } from '../algebra/index.ts';
import { optionalInner } from '../identity/identity.ts';
import { budgetReadingOf, mustHold } from '../type/answers.ts';
import { unfolded } from '../type/computed-types.ts';
import { membersOf, type Type } from '../type/index.ts';
import { isPrimitive } from '../type/primitives.ts';
import type { TypeRules } from '../type/type-rules.ts';

/**
 * What a value of `type` is where it isn't `none` (§4.2, §10.4), as `??`, `?.` and `!` take it
 * apart, a recursive type unfolded, as a value of it is taken apart (§4.6): an optional's own inner
 * type, `T` of `T?`, which every instantiation lays out alike; `Never` for `None`; `type - None`
 * where an `any` type it is, or holds, takes `none`; undefined for any other type, a type
 * parameter's too, which every instantiation lays out as it is, so a chain over it wraps it (`T?`).
 */
export function unwrapped(type: Type, rules: TypeRules): Type | undefined {
  const inner = optionalInner(type);
  if (inner !== undefined) {
    return unfolded(inner);
  }
  // Unwraps only an `any` member that surely may hold `none`: a chain over one still waiting wraps
  // it.
  const takesNone = (member: Type) =>
    isPrimitive(member, 'None') ||
    (member.kind === 'any' && mustHold(mayBeNone(member, rules), budgetReadingOf(rules)));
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
