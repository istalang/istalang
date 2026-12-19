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
 * - Through a meet's parts, unless every part names the field: an instance may narrow what a part
 *   leaving it open holds, so `y.a = 2` on `T & U`, `T: { a: exactly Int }`, would store `2`
 *   where `U = { a: 1 }` holds a `1`, and `y.1 = none` on `(Int, Int?) & T` an item `T` holds.
 *
 * - For a variant's field, read where tests proved the value holds the variant (proposal 19,
 *   Rule 3): a variant is no type (§5.3), so its fields are read-only, as a value's are. Which read
 *   reaches a field, the read checking found says, so a write is asked of it too.
 * - For a field every member of a union names, of a union type or a union condition (proposal 22
 *   decision 35): it is read through whichever member the value is, so it is read-only too, as is
 *   one `x->` reads behind a union of shared structs (`linkReadsPerMember`, decision 38).
 *
 * The rule reads how the value is laid out (`valueLayoutOf`) and the field type every instance
 * fixes (`fixedFieldTypeOf`, §8.1), as a struct constraint does
 * (resolution/meets/): a direct write has the meet's field type, the
 * parts' met, so it stays within each.
 */

import type { CheckerContext } from '../../contexts/context.ts';
import type { FieldRead } from '../../surface/fields/checked-field.ts';
import { linkReadsPerMember } from '../../types/properties/handles.ts';
import { fixedFieldTypeOf } from '../../types/traits/fields/field-reads.ts';
import { sharedFieldOf } from '../../types/traits/fields/field-types.ts';
import { isOpaque } from '../../types/type/computed/computed-types.ts';
import { membersOf, type Type } from '../../types/type/index.ts';
import { literalType } from '../../types/type/literals.ts';
import { outerLayoutOf } from '../../types/type/recursive-types.ts';
import { type ValueLayout, valueLayoutOf } from '../../types/type/value-guarantees.ts';

/** Whether a field or tuple item read may be written, and why not (the banner). */
export type PartWrite =
  | 'allowed'
  | { readonly refused: 'meet' | 'difference' | 'required' | 'variant' | 'union' };

/**
 * Whether the field `name` of a value of `given` may be written (the banner), as `read`, the read
 * checking found it by, reaches it.
 */
export function fieldWriteOf(
  checker: CheckerContext,
  {
    given,
    name,
    read,
    link,
  }: {
    readonly given: Type;
    readonly name: string;
    readonly read?: FieldRead | undefined;
    /** The handle an `x->` link reads the value behind, where the value is read so. */
    readonly link?: Type | undefined;
  },
): PartWrite {
  if (read?.kind === 'variant') {
    return { refused: 'variant' };
  }
  if (link !== undefined && linkReadsPerMember(checker.typeRules, link)) {
    return { refused: 'union' };
  }
  const layout = valueLayoutOf(given);
  if (takesOutTuples(layout)) {
    return { refused: 'difference' };
  }
  if (layout.kind === 'bounded') {
    return fixedFieldTypeOf(checker, layout.meet, name) === undefined
      ? { refused: 'meet' }
      : 'allowed';
  }
  const { type } = layout;
  if (type.kind === 'any') {
    return { refused: 'required' };
  }
  if (type.kind === 'union') {
    return { refused: 'union' };
  }
  if (!isOpaque(type) || fixedFieldTypeOf(checker, type, name) !== undefined) {
    return 'allowed';
  }
  return sharedFieldOf(checker, type, literalType(name)) === undefined
    ? { refused: 'required' }
    : { refused: 'union' };
}

/** Whether an item of the tuple a value of `given` is laid out as may be written (the banner). */
export function itemWriteOf(given: Type): PartWrite {
  const layout = valueLayoutOf(given);
  if (takesOutTuples(layout)) {
    return { refused: 'difference' };
  }
  return layout.kind === 'bounded' ? { refused: 'meet' } : 'allowed';
}

/** Whether a difference a value is laid out through takes out a value a tuple's write may make. */
function takesOutTuples({ takenOut }: ValueLayout): boolean {
  return takenOut.some((minus) =>
    membersOf(minus).some((member) => outerLayoutOf(member).kind === 'tuple'),
  );
}
