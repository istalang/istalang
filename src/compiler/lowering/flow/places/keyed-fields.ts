/**
 * A struct's field reached by a key's value (§5.2, §10.2): `s[k]` where `k` may name several fields.
 * A key of several names is a value of the union of their literals, a tag (members/index.ts), so reaching
 * its field switches on the tag, and each member reaches the field its name names at that field's
 * position in the struct's layout, which is name order (§5.2). Nothing is looked up by name when
 * the program runs.
 *
 * - Reading puts each field's value, or the part of it a place reaches past the field, into the
 *   type the read gives. A field can itself hold a union whose tags must be converted into the
 *   joined result, just as when assigning its value to that result type.
 * - Writing converts the value into each field's own type: the checker made sure it fits each
 *   (checker constructs/statements/assignments.ts), and how it converts is derived here from the
 *   types the instantiation made concrete, so a key the instantiation left one name converts by the
 *   same rule (`fittedIn`).
 * - A key of one name never switches: it reads as the name does (checked-field.ts).
 */

import type { Register } from '../../../../definition/operands.ts';
import { unreachable } from '../../../../foundation/structures/unreachable.ts';
import type { FieldMember, Type, UnionType } from '../../../checker/types/type/index.ts';
import type { Expression } from '../../../syntax/expressions/index.ts';
import type { AnchoredSpan } from '../../../syntax/tree/positions.ts';
import type { FunctionContext, TypedValue } from '../../context.ts';
import { fittedIn } from '../../functions/fits/index.ts';
import { eachVariant, onEachMember } from '../../values/variant-values.ts';

/** A field reached by a key: the struct type `on`, and the key's value. */
export interface KeyedField {
  readonly on: Type;
  readonly key: TypedValue;
}

/**
 * The value the place past the field `keyed`'s key names holds, as a value of `result`; `readAt`
 * reads it for the field at a position of the struct's layout.
 */
export function readKeyed(
  context: FunctionContext,
  { keyed, result }: { readonly keyed: KeyedField; readonly result: Type },
  readAt: (field: FieldMember, position: number) => TypedValue,
  span: AnchoredSpan,
): Register {
  return eachVariant(context, keyUnion(keyed.key, span), span, {
    result,
    each: (member) =>
      fittedIn(context, readAt(...fieldNamedBy(context, keyed.on, member, span)), result, span),
  });
}

/**
 * Writes `value` to the field `keyed`'s key names, written at `site`, converted into that field's
 * type; `writeAt` writes the field at a position of the struct's layout.
 */
export function writeKeyed(
  context: FunctionContext,
  {
    keyed,
    value,
    site,
  }: { readonly keyed: KeyedField; readonly value: TypedValue; readonly site: Expression },
  writeAt: (field: FieldMember, position: number, value: Register) => void,
): void {
  // Each case writes the value, so none moves it out.
  context.code.pin(value.register);
  eachKeyedField(context, keyed, site.span, (field, position) => {
    writeAt(field, position, fittedIn(context, value, field.type, site.span));
  });
}

/** Switches on `key`'s value, each member's case running `visit` for the field its name names. */
export function eachKeyedField(
  context: FunctionContext,
  { on, key }: KeyedField,
  span: AnchoredSpan,
  visit: (field: FieldMember, position: number) => void,
): void {
  onEachMember(context, keyUnion(key, span), span, {
    each: (member) => visit(...fieldNamedBy(context, on, member, span)),
  });
}

/** `key`, a key of several names, as the union of their literals it is. */
function keyUnion(key: TypedValue, span: AnchoredSpan): TypedValue<UnionType> {
  const { register, type } = key;
  return type.kind === 'union'
    ? { register, type }
    : unreachable(`A key of ${type.kind} names no field by its value at ${span.from}.`);
}

/** The field of the struct `on` the key member `member`, a literal, names, and its position. */
function fieldNamedBy(
  context: FunctionContext,
  on: Type,
  member: Type,
  span: AnchoredSpan,
): [field: FieldMember, position: number] {
  const fields = context.tables.declared.fieldsOf(on) ?? [];
  const position = fields.findIndex(
    ({ name }) => member.kind === 'literal' && name === member.value,
  );
  const field =
    fields[position] ?? unreachable(`A key names no field of the struct at ${span.from}.`);
  return [field, position];
}
