/**
 * Whether a field or a tuple item read through a value may be written (§4.2, §7.1, §8.2; proposal
 * 21, Rule 6): the one rule `PartWrite` records (surface/checked-field.ts), which a changed place
 * reports (resolution/calls/places.ts).
 *
 * - Through a difference whose right side holds a tuple, whose values a part's write may reach:
 *   `y.0 = 0` on `(Int, Int) - (0, 0)` could make the value one the difference takes out. A right
 *   side of literals, `None`, type names or `any` types holds no value a part's write makes.
 * - A field a trait requires, on an `any` type or a type known only per instantiation, unless a
 *   struct constraint names it: its value's own type, which holds the field, is known only when the
 *   program runs (§6.4).
 * - Through a meet's parts, unless a struct constraint names the field: an instance may narrow what
 *   a part says it holds, so `y.a = none` on `{ a: Int? } & T` would store `none` where
 *   `T = { a: Int }` holds an `Int`. A struct constraint names a field the value's own type has.
 *
 * The rule reads a meet and a difference apart, not through `askLaidOut`, since each refuses for a
 * reason of its own.
 */

import type { CheckerContext } from '../../../contexts/context.ts';
import type { PartWrite } from '../../../surface/checked-field.ts';
import { isOpaque, outerLayoutOf, unfolded } from '../../type/computed-types.ts';
import { membersOf, type Type } from '../../type/index.ts';
import { storedFieldOf } from './stored-fields.ts';

/** Whether the field `name` of a value of `given` may be written (the banner). */
export function fieldWriteOf(checker: CheckerContext, given: Type, name: string): PartWrite {
  if (takesOutTuples(given)) {
    return { refused: 'difference' };
  }
  const type = outerLayoutOf(given);
  if (type.kind === 'any') {
    return { refused: 'required' };
  }
  if (!isOpaque(type) && type.kind !== 'meet') {
    return 'allowed';
  }
  if (storedFieldOf(checker, type, name) === 'named') {
    return 'allowed';
  }
  return { refused: type.kind === 'meet' ? 'meet' : 'required' };
}

/** Whether an item of the tuple a value of `given` is laid out as may be written (the banner). */
export function itemWriteOf(given: Type): PartWrite {
  if (takesOutTuples(given)) {
    return { refused: 'difference' };
  }
  return outerLayoutOf(given).kind === 'meet' ? { refused: 'meet' } : 'allowed';
}

/** Whether a difference `given` is laid out through takes out a value a tuple's write may make. */
function takesOutTuples(given: Type): boolean {
  let type = unfolded(given);
  while (type.kind === 'difference') {
    if (membersOf(type.minus).some((member) => outerLayoutOf(member).kind === 'tuple')) {
      return true;
    }
    type = unfolded(type.of);
  }
  return false;
}
