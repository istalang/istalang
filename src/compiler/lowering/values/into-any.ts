/**
 * A value converted into an `any` type (§8.3), as a fit or a conversion entry makes it: from a
 * concrete type, the variant holding it (members/holdings.ts); from another `any` type, whose constraints
 * stand for the target's, through the entry converting variant by variant; from the same `any` type,
 * the value itself; from a union, each member's value as a value of that member, unless the union
 * enters whole (`Fitting.enteredAs`), held in its own variant, whose functions run on it.
 */

import type { Register } from '../../../definition/operands.ts';
import type { AnyType, Type } from '../../checker/types/type/index.ts';
import type { AnchoredSpan } from '../../syntax/tree/positions.ts';
import type { CodeContext } from '../context.ts';
import { anyConverted, heldInAny, type IntoAny } from './members/holdings.ts';
import { eachMember } from './members/index.ts';

/** The value `conversion` converts, in the `any` type it converts into. */
export function convertedIntoAny(
  context: CodeContext,
  { value, from, to }: IntoAny,
  span: AnchoredSpan,
): Register {
  if (from.kind === 'any') {
    return anyConverted(context, { value, from, to }, span);
  }
  if (from.kind === 'union' && !entersWhole(context, from, to)) {
    return eachMember(context, { register: value, type: from }, { result: to, span }, (member) =>
      convertedIntoAny(context, { value: member.register, from: member.type, to }, span),
    );
  }
  return heldInAny(context, { value, from, to }, span);
}

/** Whether a value of `from`, a union, enters `to` whole, as its own functions meet the trait. */
function entersWhole(context: CodeContext, from: Type, to: AnyType): boolean {
  const [entered] = context.checker.traitObjects.enteredAs(from, to);
  return entered === from;
}
