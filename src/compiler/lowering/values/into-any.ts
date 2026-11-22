/**
 * A value converted into an `any` type (§8.3), as a fit or a conversion entry makes it: from a
 * concrete type, the variant holding it (members/holdings.ts); from another `any` type, whose constraints
 * stand for the target's, through the entry converting variant by variant; from the same `any` type,
 * the value itself; from a union, each member's value as a value of that member, unless the union
 * enters whole (`TraitObjects.entersWhole`), held in its own variant, whose functions run on it.
 */

import type { Register } from '../../../definition/operands.ts';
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
  if (from.kind === 'union' && !context.checker.traitObjects.entersWhole(from, to)) {
    return eachMember(context, { register: value, type: from }, { result: to, span }, (member) =>
      convertedIntoAny(context, { value: member.register, from: member.type, to }, span),
    );
  }
  return heldInAny(context, { value, from, to }, span);
}
