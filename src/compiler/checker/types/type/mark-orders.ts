/**
 * `Sendability`'s order (proposal 8, Rule 4), the one qualifier order left: `"sendable"` below
 * `"inert"` below `"plain"`. It orders this type alone, not its members as subtypes, so fitting and
 * inference read it here wherever a `Send` is compared: a function type's slot, and a variable
 * standing for one (types/properties/qualifiers.ts), whose bounds agree and join by it.
 *
 * A sendability variable is a member between the ends, apart from `"inert"`, so it and `"inert"`
 * join only at `"plain"`, no member naming the greater of the two: conservative, as joining
 * captures needs (traits/derived/sendability.ts).
 */

import type { Sendability } from '../../../../foundation/language/well-known/marks.ts';
import { distinctItems } from '../../../../foundation/structures/equality.ts';
import type { Type } from './index.ts';
import { literalType } from './literals.ts';

/** How two types are the same, which may infer them. */
type Same = (first: Type, second: Type) => boolean;

/** An order on a qualifier type's members, as the banner says. */
export interface QualifierOrder {
  /** The least member: what an argument of no bound gives, and below every other. */
  readonly bottom: Type;
  /** Whether `lower` is at or below `upper`. */
  readonly below: (lower: Type, upper: Type, same: Same) => boolean;
  /** The least member at or above each of `types`. */
  readonly join: (types: readonly Type[], same: Same) => Type;
}

const sendable: Type = sendType('sendable');
const plain: Type = sendType('plain');

function isLiteral(type: Type, value: string): boolean {
  return type.kind === 'literal' && type.value === value;
}

/** `types` but `bottom`, each once. */
function aboveBottom(types: readonly Type[], bottom: Type, same: Same): readonly Type[] {
  return distinctItems(
    types.filter((type) => !same(type, bottom)),
    same,
  );
}

/**
 * The greatest member at or below each of `types` in `order`: the lower of two where one is below
 * the other, else the bottom, below every member, as the order has no other.
 */
export function qualifierMeet(order: QualifierOrder, types: readonly Type[], same: Same): Type {
  const [first, ...others] = types;
  return others.reduce((met, each) => {
    if (order.below(met, each, same)) {
      return met;
    }
    return order.below(each, met, same) ? each : order.bottom;
  }, first ?? order.bottom);
}

/**
 * `Sendability`'s order: `"sendable"` below `"inert"` below `"plain"`, a variable between the ends
 * and apart from `"inert"`.
 */
export const sendabilityOrder: QualifierOrder = {
  bottom: sendable,
  below: (lower, upper, same) =>
    isLiteral(lower, 'sendable') || isLiteral(upper, 'plain') || same(upper, lower),
  join: (types, same) => {
    const [only, ...others] = aboveBottom(types, sendable, same);
    return others.length > 0 ? plain : (only ?? sendable);
  },
};

/** The sendability `sendability` (§6.4) as a type: its `Sendability` member, a literal. */
export function sendType(sendability: Sendability): Type {
  return literalType(sendability);
}
