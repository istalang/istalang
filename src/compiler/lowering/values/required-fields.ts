/**
 * A field a trait requires, read on a value of a type lowering knows (§8.2): the checker decides how
 * the type meets it (`MetField.witness`), and lowering emits that, for an instance's own read and
 * for each member an `any` value's dispatch reads alike.
 *
 * - A field the type has is read at its position in the layout (§5.2). `Never` has every field
 *   (meetings.ts), and a value of it never exists, so its read never runs: the value stands for the
 *   field's, as it stands for a value of any type it fits (§8.2).
 * - Else the getter meeting it is called.
 */

import type { Register } from '../../../definition/operands.ts';
import { unreachable } from '../../../foundation/structures/unreachable.ts';
import type { MetField } from '../../checker/surface/declared/checked-layout.ts';
import { structFieldOf } from '../../checker/surface/fields/checked-field.ts';
import type { Type } from '../../checker/types/type/index.ts';
import { isPrimitive } from '../../checker/types/type/primitives.ts';
import type { AnchoredSpan } from '../../syntax/tree/positions.ts';
import { closeCall } from '../calls/closed-calls.ts';
import { emitWitnessCallInto } from '../calls/fitted-calls.ts';
import type { CodeContext, TypedValue } from '../context.ts';
import { fittedResult } from '../functions/fits/index.ts';

/** What a field read takes: the value read, the field's name, and the type the read gives. */
interface FieldReadOf {
  readonly value: TypedValue;
  readonly name: string;
  readonly result: Type;
}

/**
 * The field `name` read on `value`, a value of a member meeting its trait as `meeting` says (§8.2):
 * as the member holds it, then converted into what the read gives where they differ: the trait's
 * field type, or the meet of several traits' requiring it, which a witness meets as a function's
 * result fits another's (proposal 22, Rule 1).
 */
export function readMetField(
  context: CodeContext,
  read: FieldReadOf,
  { witness }: MetField,
  span: AnchoredSpan,
): Register {
  const met = witness();
  if (met.kind === 'call') {
    const call = closeCall(met.call, undefined, context.checker);
    return emitWitnessCallInto(
      context,
      { span, call, arguments: [read.value.register] },
      { passedAs: [read.value.type], wanted: read.result },
    );
  }
  return fittedResult(context, storedField(context, read, met.field, span), read.result, span);
}

/** The field `field` stored in `value`, typed as it is held. */
function storedField(
  context: CodeContext,
  { value, name }: FieldReadOf,
  field: string,
  span: AnchoredSpan,
): TypedValue {
  const { register, type } = value;
  if (isPrimitive(type, 'Never')) {
    return value;
  }
  const stored = structFieldOf(context.checker, type, field);
  if (stored?.read.kind !== 'position') {
    return unreachable(`A type meeting a trait by its field '${name}' stores none of the name.`);
  }
  const reference = context.tables.types.reference(stored.member.type);
  return {
    register: context.code.structField(register, stored.read.index, reference, span),
    type: stored.member.type,
  };
}
