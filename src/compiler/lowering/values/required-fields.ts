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
import { emitFunctionCall } from '../calls/emit-call.ts';
import type { CodeContext, TypedValue } from '../context.ts';
import { fittedIn } from '../functions/fits/index.ts';

/** What a field read takes: the value read, the field's name, and the type the read gives. */
interface FieldReadOf {
  readonly value: TypedValue;
  readonly name: string;
  readonly result: Type;
}

/**
 * The field `name` read on `value`, a value of a member meeting its trait as `meeting` says (§8.2):
 * as the member holds it, then converted into what the read gives, where they differ: the trait's
 * field type, or the meet of several traits' requiring it.
 */
export function readMetField(
  context: CodeContext,
  read: FieldReadOf,
  { witness, types }: MetField,
  span: AnchoredSpan,
): Register {
  const held = readRequiredField(
    context,
    { ...read, result: types?.met ?? read.result },
    witness,
    span,
  );
  return types === undefined
    ? held
    : fittedIn(context, { register: held, type: types.met }, read.result, span);
}

/** The field `name` read on `value`, as `witness` says its type meets it. */
function readRequiredField(
  context: CodeContext,
  { value, name, result }: FieldReadOf,
  witness: MetField['witness'],
  span: AnchoredSpan,
): Register {
  const { checker } = context;
  const { register, type } = value;
  const met = witness();
  if (met.kind === 'call') {
    const call = closeCall(met.call, undefined, checker);
    const reference = context.tables.types.reference(result);
    return emitFunctionCall(context, { span, call, arguments: [register] }, reference);
  }
  if (isPrimitive(type, 'Never')) {
    return register;
  }
  const stored = structFieldOf(checker, type, met.field);
  if (stored?.read.kind !== 'position') {
    return unreachable(`A type meeting a trait by its field '${name}' stores none of the name.`);
  }
  const reference = context.tables.types.reference(stored.member.type);
  return context.code.structField(register, stored.read.index, reference, span);
}
