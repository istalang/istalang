/**
 * How an instantiation of a generic body reads one of its conversions (checked-fit.ts `FitStep`):
 * the pairs of types it fits again at the types the instantiation makes, one rule for lowering's
 * reading (wiring/body/facts/instantiated-fits.ts) and the check refusing an instantiation where a
 * pair no longer fits (constructs/declarations/noted-checks/any-entries.ts).
 */

import type { Type } from '../../types/type/index.ts';

/** A conversion as an instantiation fits it again: its two types, and the member it went into. */
export interface InstantiatedConversion {
  readonly from: Type;
  readonly to: Type;
  readonly member: Type | undefined;
}

/** Two types a conversion joins, a value of `from` fitting `to`. */
export interface TypePair {
  readonly from: Type;
  readonly to: Type;
}

/**
 * The two types each conversion of `conversion` joins at an instantiation `concrete` makes types
 * for: the value into the union member the generic body chose, where it chose one; then that
 * member, or the value, into what is expected. A body is checked once (§8.1), so the member stays;
 * each pair must fit again (wiring/body/facts/instantiated-fits.ts), else the instantiation is
 * refused where it is written (constructs/declarations/noted-checks/any-entries.ts).
 */
export function instantiatedPairs(
  { from, to, member }: InstantiatedConversion,
  concrete: (type: Type) => Type,
): { readonly intoMember: TypePair | undefined; readonly into: TypePair } {
  const found = concrete(from);
  const reached = member === undefined ? found : concrete(member);
  return {
    intoMember: member === undefined ? undefined : { from: found, to: reached },
    into: { from: reached, to: concrete(to) },
  };
}
