/**
 * A fit a generic body recorded, as one instantiation makes it (instantiation.ts): the types it
 * converts into substituted. An instantiation may collapse the union a value went into (§8.1), or
 * merge its member into a wider one by inclusion (proposal 21, Rule 4), which the value then converts
 * into part by part, so lowering never meets a member the union no longer holds.
 */

import { unreachable } from '../../../../../foundation/structures/unreachable.ts';
import { isBelow } from '../../../types/algebra/questions.ts';
import type { Fit } from '../../../types/fitting/fit/index.ts';
import { hasMember, literalsBase } from '../../../types/identity/identity.ts';
import { typeText } from '../../../types/text/type-text.ts';
import { isYes } from '../../../types/type/answers.ts';
import { unfolded } from '../../../types/type/computed-types.ts';
import { membersOf, type Type } from '../../../types/type/index.ts';
import type { TypeRules } from '../../../types/type/type-rules.ts';
import type { Substituted } from './instantiation.ts';

/**
 * `fit` as one instantiation makes it: the type a conversion converts into, substituted. A union
 * the value goes into may collapse into one type (§8.1): a value that went in as a member then is
 * a value of that type already, its own or a literal of it, which is its base's value; one that
 * went in member by member was a union of that type's literals, or that type, taken as its base.
 * A union collapsing into an `any` type took the value's type whole (§4.2), so the value still goes
 * into it, as lowering derives. A member the instantiation merged into a wider one, whatever
 * conversion reached it, is recorded as merged into that one, which lowering converts it into.
 */
export function substitutedFit({ conversion, into }: Fit, substituted: Substituted): Fit {
  if (conversion.kind === 'instantiated') {
    // A value whose layout only this instantiation decides fits as its two types now do.
    const from = substituted.type(conversion.from);
    const to = substituted.type(conversion.to);
    return (
      substituted.fitOf(from, to) ??
      unreachable(`${typeText(from)} fits ${typeText(to)}, as its generic body was checked.`)
    );
  }
  const converted = substitutedConversion(conversion, substituted);
  if (into === undefined) {
    return { conversion: converted };
  }
  // A recursive union substituted is its use again (§4.6); the value goes into what it unfolds to.
  const union = unfolded(substituted.type(into.union));
  const member = into.member === undefined ? undefined : substituted.type(into.member);
  const holder = member === undefined ? undefined : widerHolder(member, union, substituted.rules);
  const merged = holder === undefined ? {} : { mergedInto: holder };
  if (union.kind === 'union' || union.kind === 'any') {
    return { conversion: converted, ...merged, into: { union, member: holder ?? member } };
  }
  if (member === undefined) {
    return { conversion: { kind: 'base' } };
  }
  return { conversion: converted, ...merged };
}

/**
 * The type `union`, substituted, merged `member` into by inclusion (Rule 4), which a value of it
 * converts into part by part: an instance into a wider one, `Box<Int>` into `Box<Int?>`, a tuple
 * into one of wider items, `(Int,)` into `(Int?,)`. Undefined where `member` stands in it as it is,
 * or as a literal of a base it holds, or inside an `any` type.
 */
function widerHolder(member: Type, union: Type, rules: TypeRules): Type | undefined {
  if (union.kind === 'any' || hasMember(union, member) || literalsBase(member) !== undefined) {
    return undefined;
  }
  return membersOf(union).find(
    (each) => each.kind !== 'any' && isYes(isBelow(member, each, rules)),
  );
}

function substitutedConversion(conversion: Fit['conversion'], substituted: Substituted) {
  switch (conversion.kind) {
    case 'any':
      return { kind: 'any', to: substituted.any(conversion.to) } as const;
    case 'shape':
      return { kind: 'shape', to: substituted.kept(conversion.to) } as const;
    case 'parts':
      return { kind: 'parts', to: substituted.type(conversion.to) } as const;
    case 'async':
      return { kind: 'async', to: substituted.kept(conversion.to) } as const;
    default:
      return conversion;
  }
}
