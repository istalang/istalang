/**
 * Struct values built by their fields' names (§5.2 "Field order"): every struct is laid out in its
 * type's layout, name order (`laidOut`), so whatever builds one, a literal, a conversion into a
 * anonymous struct or a pattern's rest, names each field's value and never depends on the order it
 * has them in. The units below every builder of structs, so none of them imports another to build
 * one.
 */

import type { Register } from '../../../definition/operands.ts';
import { unreachable } from '../../../foundation/structures/unreachable.ts';
import { laidOut } from '../../checker/types/type/fields/field-order.ts';
import type {
  AnonymousStructType,
  FieldMember,
  NominalType,
  StructValueType,
  Type,
} from '../../checker/types/type/index.ts';
import { unitType } from '../../checker/types/type/primitives.ts';
import type { AnchoredSpan } from '../../syntax/tree/positions.ts';
import type { CodeContext, TypedValue } from '../context.ts';

/**
 * Builds a value of the struct type `type` from its fields, each taken by its name from `named`:
 * the struct; or, for a shared struct, a new cell holding the anonymous struct its fields make,
 * whose handle is the shared struct's value (§5.4).
 */
export function structValue(
  context: CodeContext,
  type: NominalType | AnonymousStructType,
  named: ReadonlyMap<string, Register>,
  span: AnchoredSpan,
): Register {
  const shared = context.tables.declared.sharedValueOf(type);
  if (shared === undefined) {
    return construct(context, type, named, span);
  }
  const value = construct(context, shared, named, span);
  const dst = context.code.allocate(context.tables.types.reference(type));
  context.code.emit({ kind: 'newCell', span, dst, value });
  return dst;
}

/** Builds a struct of `type`, each of its fields taken by its name from `named`. */
export function construct(
  context: CodeContext,
  type: NominalType | AnonymousStructType,
  named: ReadonlyMap<string, Register>,
  span: AnchoredSpan,
): Register {
  const { code, tables } = context;
  const dst = code.allocate(tables.types.reference(type));
  const fields = laidOut(context.tables.declared.fieldsOf(type) ?? [], named).map((field) =>
    code.take(field, span),
  );
  code.emit({ kind: 'struct', span, dst, fields });
  return dst;
}

/**
 * How `rebuiltAs` takes each field: the one of its name read as it is, a field `from` lacks a
 * broken invariant; or, as a wrap rebuilds a context (functions/fits/wrapping.ts), fitted into the
 * field's type, a field `from` lacks given otherwise.
 */
export interface FieldTaking {
  readonly read: (read: TypedValue, field: FieldMember) => Register;
  readonly lacking: (field: FieldMember) => Register;
}

const fieldAsItIs: FieldTaking = {
  read: ({ register }) => register,
  lacking: (field) => unreachable(`'${field.name}' is no field of the struct it is taken from.`),
};

/**
 * A struct of `to` built from `value`, a struct of `from`, each of `to`'s fields taken from the
 * field of `from` with its name as `taking` says: a nominal struct's value as its anonymous struct
 * (§5.2), the fields a struct pattern's rest takes (§11.3), or a context a wrap rebuilds.
 */
export function rebuiltAs(
  context: CodeContext,
  value: Register,
  {
    from,
    to,
    taking = fieldAsItIs,
  }: { readonly from: Type; readonly to: StructValueType; readonly taking?: FieldTaking },
  span: AnchoredSpan,
): Register {
  const fields = context.tables.declared.fieldsOf(to) ?? [];
  return construct(context, to, fieldsRead(context, { value, from, fields, taking }, span), span);
}

/**
 * The fields `fields` of `value`, a struct of `from`, each the field of its name as `taking` says,
 * read as it is by default.
 */
export function fieldsRead(
  context: CodeContext,
  {
    value,
    from,
    fields,
    taking = fieldAsItIs,
  }: {
    readonly value: Register;
    readonly from: Type;
    readonly fields: readonly FieldMember[];
    readonly taking?: FieldTaking;
  },
  span: AnchoredSpan,
): Map<string, Register> {
  const fromFields = context.tables.declared.fieldsOf(from) ?? [];
  return new Map(
    fields.map((field) => {
      const position = fromFields.findIndex((each) => each.name === field.name);
      const found = fromFields[position];
      if (found === undefined) {
        return [field.name, taking.lacking(field)] as const;
      }
      const reference = context.tables.types.reference(found.type);
      const read = context.code.structField(value, position, reference, span);
      return [field.name, taking.read({ register: read, type: found.type }, field)] as const;
    }),
  );
}

/** The tuple of `elements`' values: the unit constant of none (§4.5). */
export function tupleOf(
  context: CodeContext,
  elements: readonly Register[],
  span: AnchoredSpan,
): Register {
  if (elements.length === 0) {
    return context.constant(null, unitType, span);
  }
  const { code } = context;
  const dst = code.allocate({ kind: 'tuple', elements: elements.map((each) => code.typeOf(each)) });
  code.emit({
    kind: 'tuple',
    span,
    dst,
    elements: elements.map((each) => code.take(each, span)),
  });
  return dst;
}
