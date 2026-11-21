/**
 * A product split by its union part (checker/types/fitting/part-pairs.ts): a value of
 * `(Int, String | Bool)` where `(Int, String) | (Int, Bool)` is expected switches on the member its
 * union part holds, and each case rebuilds the product with that member's value there, of the
 * product type it then is, which fits the union expected as the checker fits it.
 *
 * - A product's parts are its elements or fields; a shape's field is read and written by its name,
 *   where its type's layout places it (§5.2 "Field order").
 */

import type { Register } from '../../../../definition/operands.ts';
import { unreachable } from '../../../../foundation/structures/unreachable.ts';
import { productSplitOf, withPartAt } from '../../../checker/types/fitting/part-pairs.ts';
import type { UnionType } from '../../../checker/types/type/index.ts';
import type { AnchoredSpan } from '../../../syntax/tree/positions.ts';
import type { CodeContext, TypedValue } from '../../context.ts';
import { eachMember } from '../../values/members/index.ts';
import { construct, tupleOf } from '../../values/struct-values.ts';

/** How a rebuilt product fits the union expected, as the checker fits the two types. */
type Fitted = (product: TypedValue, to: UnionType) => Register;

/** `typed`, a product with a union part, as a value of the union `to` (the banner). */
export function splitInto(
  context: CodeContext,
  typed: TypedValue,
  to: UnionType,
  { fitted, span }: { readonly fitted: Fitted; readonly span: AnchoredSpan },
): Register {
  const split =
    productSplitOf(typed.type) ?? unreachable('Only a product with a union part is split.');
  const part = partAt(context, typed, split.path, span);
  const union = { register: part.register, type: split.union };
  return eachMember(context, union, { result: to, span }, (member) => {
    const register = rebuiltWith(context, typed, { path: split.path, member }, span);
    return fitted({ register, type: withPartAt(typed.type, split.path, member.type) }, to);
  });
}

/** The part of the product `typed` at `path`, read through the products inside it. */
function partAt(
  context: CodeContext,
  typed: TypedValue,
  path: readonly number[],
  span: AnchoredSpan,
): TypedValue {
  return path.reduce(
    (product, index) => partsOf(context, product, span)[index] ?? noPart(index),
    typed,
  );
}

/** `typed`, a product, with its part at `path` holding `member`'s value, of the type it then is. */
function rebuiltWith(
  context: CodeContext,
  typed: TypedValue,
  { path, member }: { readonly path: readonly number[]; readonly member: TypedValue },
  span: AnchoredSpan,
): Register {
  const [index, ...inner] = path;
  if (index === undefined) {
    return member.register;
  }
  const parts = partsOf(context, typed, span).map((part, at) =>
    at === index ? rebuiltWith(context, part, { path: inner, member }, span) : part.register,
  );
  const type = withPartAt(typed.type, path, member.type);
  if (type.kind === 'tuple') {
    return tupleOf(context, parts, span);
  }
  if (type.kind !== 'anonymous') {
    return unreachable('Only a tuple or a shape is split.');
  }
  const named = new Map(type.fields.map((field, at) => [field.name, parts[at] ?? noPart(at)]));
  return construct(context, type, named, span);
}

/** The parts of the product `typed`: its elements, or its fields in its type's order. */
function partsOf(context: CodeContext, typed: TypedValue, span: AnchoredSpan): TypedValue[] {
  const { code, tables } = context;
  const { type, register } = typed;
  if (type.kind === 'tuple') {
    return type.elements.map((element, index) => ({
      register: code.tupleItem(register, index, tables.types.reference(element), span),
      type: element,
    }));
  }
  if (type.kind !== 'anonymous') {
    return unreachable('Only a tuple or a shape is split.');
  }
  const laid = tables.declared.fieldsOf(type) ?? [];
  return type.fields.map((field) => {
    const position = laid.findIndex((each) => each.name === field.name);
    const reference = tables.types.reference(field.type);
    return { register: code.structField(register, position, reference, span), type: field.type };
  });
}

function noPart(index: number): never {
  return unreachable(`A product has no part ${index}.`);
}
