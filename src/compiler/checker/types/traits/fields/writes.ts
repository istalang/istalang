/**
 * Whether a field or tuple item read through a value may be written
 * (§4.2, §7.1, §8.1, §8.2; proposal 21, Rule 6), which only a changed place asks
 * (resolution/calls/places.ts). A write is refused:
 *
 * - Through a difference whose right side holds a tuple, whose values a part's write may reach:
 *   `y.0 = 0` on `(Int, Int) - (0, 0)` could make the value one the difference takes out. A right
 *   side of literals, `None`, type names or `any` types holds no value a part's write makes.
 * - For a field a trait requires, on an `any` type or a type known only per instantiation: its
 *   value's own type, which holds the field, is known only when the program runs (§6.4).
 * - Through a meet's parts: an instance may narrow what a part holds, so `y.a = none` on
 *   `{ a: Int? } & T` would store `none` where `T = { a: Int }` holds an `Int`.
 *
 * The rule reads how the value is laid out (`valueLayoutOf`), as a struct constraint does
 * (resolution/conformance/shortfalls.ts). One bound is read too: a field a struct constraint names
 * may be written through a meet, since the naming part fixes its type in every instance (§8.1) and
 * a direct write has the meet's field type, the narrowest of the parts', so it stays within each.
 * A generic meeting the constraint would widen it, which is why conformance reads no bound.
 */

import type { CheckerContext } from '../../../contexts/context.ts';
import { isOpaque, outerLayoutOf } from '../../type/computed-types.ts';
import { membersOf, type Type } from '../../type/index.ts';
import { type ValueLayout, valueLayoutOf } from '../../type/value-guarantees.ts';
import { storedFieldOf } from './field-reads.ts';

/** Whether a field or tuple item read may be written, and why not (the banner). */
export type PartWrite = 'allowed' | { readonly refused: 'meet' | 'difference' | 'required' };

/** Whether the field `name` of a value of `given` may be written (the banner). */
export function fieldWriteOf(checker: CheckerContext, given: Type, name: string): PartWrite {
  const layout = valueLayoutOf(given);
  if (takesOutTuples(layout)) {
    return { refused: 'difference' };
  }
  if (layout.kind === 'bounded') {
    return namedByConstraint(checker, layout.meet, name) ? 'allowed' : { refused: 'meet' };
  }
  const { type } = layout;
  if (type.kind === 'any') {
    return { refused: 'required' };
  }
  return !isOpaque(type) || namedByConstraint(checker, type, name)
    ? 'allowed'
    : { refused: 'required' };
}

/** Whether an item of the tuple a value of `given` is laid out as may be written (the banner). */
export function itemWriteOf(given: Type): PartWrite {
  const layout = valueLayoutOf(given);
  if (takesOutTuples(layout)) {
    return { refused: 'difference' };
  }
  return layout.kind === 'bounded' ? { refused: 'meet' } : 'allowed';
}

/** Whether a struct constraint on `type` names the field `name`, the value's own type's. */
function namedByConstraint(checker: CheckerContext, type: Type, name: string): boolean {
  return storedFieldOf(checker, type, name) === 'named';
}

/** Whether a difference a value is laid out through takes out a value a tuple's write may make. */
function takesOutTuples({ takenOut }: ValueLayout): boolean {
  return takenOut.some((minus) =>
    membersOf(minus).some((member) => outerLayoutOf(member).kind === 'tuple'),
  );
}
