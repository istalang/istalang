/**
 * A product split by its union part (checker/types/fitting/part-pairs.ts `productSplitOf`): a value
 * of `(Int, String | Bool)` where `(Int, String) | (Int, Bool)` is expected switches on the member
 * its union part holds, and each case rebuilds the product (parts.ts `rebuilt`) as the product type
 * that member makes it, which then fits the union expected as the checker fits it.
 *
 * - The union part is read by position, a tuple's element or a shape's field, whose fields a shape
 *   keeps in its layout's order (§5.2 "Field order"), as `rebuilt` reads them.
 * - Rebuilding takes every part as it is but the union part, whose member the case read, and the
 *   products holding it, rebuilt around it.
 */

import type { Register } from '../../../../definition/operands.ts';
import { unreachable } from '../../../../foundation/structures/unreachable.ts';
import { productSplitOf, withPartAt } from '../../../checker/types/fitting/part-pairs.ts';
import { sameNormalForm } from '../../../checker/types/identity/identity.ts';
import type { Type, UnionType } from '../../../checker/types/type/index.ts';
import type { CodeContext, TypedValue } from '../../context.ts';
import { eachMember } from '../../values/members/index.ts';
import { type Rebuilding, rebuilt } from './parts.ts';

/** How a split is rebuilt: as any value is (`Rebuilding`), and how a product fits the union. */
interface Splitting extends Rebuilding {
  readonly fitted: (product: TypedValue, to: UnionType) => Register;
}

/** `typed`, a product with a union part, as a value of the union `to` (the banner). */
export function splitInto(
  context: CodeContext,
  typed: TypedValue,
  to: UnionType,
  how: Splitting,
): Register {
  const split =
    productSplitOf(typed.type) ?? unreachable('Only a product with a union part is split.');
  const part = split.path.reduce((product, index) => partAt(context, product, index, how), typed);
  const union = { register: part.register, type: split.union };
  return eachMember(context, union, { result: to, span: how.span }, (member) => {
    const product = withPartAt(typed.type, split.path, member.type);
    const taking: Rebuilding = {
      ...how,
      converted: (each, into) => {
        if (sameNormalForm(each.type, into)) {
          return each.register;
        }
        return each.type.kind === 'union' ? member.register : rebuilt(context, each, into, taking);
      },
    };
    return how.fitted({ register: rebuilt(context, typed, product, taking), type: product }, to);
  });
}

/** The part of the product `typed` at `index`: a tuple's element, or a shape's field. */
function partAt(
  context: CodeContext,
  typed: TypedValue,
  index: number,
  { span }: Pick<Rebuilding, 'span'>,
): TypedValue {
  const { code, tables } = context;
  const { type, register } = typed;
  if (type.kind !== 'tuple' && type.kind !== 'anonymous') {
    return unreachable('Only a tuple or a shape is split.');
  }
  const parts: readonly Type[] =
    type.kind === 'tuple' ? type.elements : type.fields.map((field) => field.type);
  const part = parts[index] ?? unreachable(`A product has no part ${index}.`);
  const reference = tables.types.reference(part);
  return {
    register:
      type.kind === 'tuple'
        ? code.tupleItem(register, index, reference, span)
        : code.structField(register, index, reference, span),
    type: part,
  };
}
