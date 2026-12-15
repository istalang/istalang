/**
 * Whether a conversion changes how a value is laid out (§8.1), so it must be built again: a rule
 * over the two types an instantiation made, apart from the code rebuilding one (parts.ts), so a
 * constant a conversion leaves as it is (../../tables/constants.ts) reads the same answer without
 * reaching code emission.
 */

import { unreachable } from '../../../../foundation/structures/unreachable.ts';
import {
  conversionParts,
  type PartRules,
  partPairs,
} from '../../../checker/types/fitting/conversion-parts.ts';
import type { Fit } from '../../../checker/types/fitting/fit/index.ts';
import { sameNormalForm } from '../../../checker/types/identity/identity.ts';
import { UnfoldingPairs } from '../../../checker/types/identity/unfolding-pairs.ts';
import { membersOf, type Type } from '../../../checker/types/type/index.ts';
import type { Lowering } from '../../context.ts';

/**
 * What pairing parts reads (conversion-parts.ts): fitting, and the fields and variants of declared
 * types as lowering reads them, concrete (../../declared-types.ts).
 */
export function partRulesOf({ checker, tables }: Lowering): PartRules {
  return {
    fitOf: checker.fitOf,
    wellKnownType: (declaration, typeArguments) =>
      checker.wellKnownType(declaration, typeArguments),
    fieldsOf: tables.declared.fieldsOf,
    variantsOf: tables.declared.variantsOf,
  };
}

/**
 * Whether making a value of `from` fit `to` changes how it is laid out, so it must be built again;
 * a pair met again while it is asked holds nothing new.
 */
export function changesLayout(
  rules: PartRules,
  from: Type,
  to: Type,
  relating = new UnfoldingPairs(),
): boolean {
  if (sameNormalForm(from, to)) {
    return false;
  }
  const fit = rules.fitOf(from, to) ?? unreachable('A conversion is between types that fit.');
  return fitChangesLayout(rules, from, fit, relating);
}

function fitChangesLayout(
  rules: PartRules,
  from: Type,
  fit: Fit,
  relating: UnfoldingPairs,
): boolean {
  const { conversion } = fit;
  if (fit.into !== undefined) {
    return true;
  }
  switch (conversion.kind) {
    case 'none':
      return false;
    case 'base':
      // A union of literals is a tag; a literal alone is its base's value already.
      return membersOf(from).length > 1;
    case 'parts':
      return relating.relate(from, conversion.to, false, (value, place) => {
        const parts = conversionParts(rules, value, place);
        return (
          parts.kind === 'members' ||
          (parts.kind === 'fields' &&
            value.kind !== 'anonymous' &&
            parts.to.kind === 'anonymous') ||
          (parts.kind === 'function' && parts.result.kind === 'resolved') ||
          partPairs(parts).some((pair) => changesLayout(rules, pair.from, pair.to, relating))
        );
      });
    default:
      return true;
  }
}
