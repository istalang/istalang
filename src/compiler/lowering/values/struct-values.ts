/**
 * Struct values built by their fields' names (§5.2 "Field order"): every struct is laid out in its
 * type's layout, name order (`laidOut`), so whatever builds one, a literal, a conversion into a
 * anonymous struct or a pattern's rest, names each field's value and never depends on the order it
 * has them in. The units below every builder of structs, so none of them imports another to build
 * one.
 */

import type { Place } from '../../../definition/instructions/places.ts';
import type { Register } from '../../../definition/operands.ts';
import { unreachable } from '../../../foundation/structures/unreachable.ts';
import { inFieldOrder, laidOut } from '../../checker/types/type/fields/field-order.ts';
import type {
  AnonymousStructType,
  NominalType,
  StructValueType,
  Type,
} from '../../checker/types/type/index.ts';
import { unitType } from '../../checker/types/type/primitives.ts';
import type { AnchoredSpan } from '../../syntax/tree/positions.ts';
import type { CodeContext } from '../context.ts';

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

/**
 * Stores each of `named` into its field of the struct of `type` in `struct`, as a struct a field
 * loop run at run time made is given its other fields (flow/field-loops/comprehensions.ts).
 */
export function storeFields(
  context: CodeContext,
  {
    struct,
    type,
    named,
  }: {
    readonly struct: Register;
    readonly type: NominalType | AnonymousStructType;
    readonly named: ReadonlyMap<string, Register>;
  },
  span: AnchoredSpan,
): void {
  const { code } = context;
  inFieldOrder(context.tables.declared.fieldsOf(type) ?? []).forEach((field, at) => {
    const value = named.get(field.name);
    if (value !== undefined) {
      const place: Place = {
        root: { kind: 'register', register: struct },
        path: [{ kind: 'field', field: at }],
      };
      code.emit({ kind: 'store', span, place, value: code.take(value, span) });
    }
  });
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
 * A struct of `to` built from `value`, a struct of `from`, each of `to`'s fields taken from the
 * field of `from` with its name: a nominal struct's value as its anonymous struct (§5.2), or the
 * fields a struct pattern's rest takes (§11.3).
 */
export function rebuiltAs(
  context: CodeContext,
  value: Register,
  { from, to }: { readonly from: Type; readonly to: StructValueType },
  span: AnchoredSpan,
): Register {
  const fromFields = context.tables.declared.fieldsOf(from) ?? [];
  const named = new Map(
    (context.tables.declared.fieldsOf(to) ?? []).map((field) => {
      const position = fromFields.findIndex((each) => each.name === field.name);
      const reference = context.tables.types.reference(fromFields[position]?.type ?? field.type);
      return position < 0
        ? unreachable(`'${field.name}' is no field of the struct it is taken from.`)
        : ([field.name, context.code.structField(value, position, reference, span)] as const);
    }),
  );
  return construct(context, to, named, span);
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
