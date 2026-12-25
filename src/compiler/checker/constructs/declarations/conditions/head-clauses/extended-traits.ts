/**
 * A trait bound with the traits its trait extends (§8.2), joined in where a written trait becomes a
 * condition's part, so every reader of the condition (implication, `any` and its normalization,
 * object safety, witness search, `@OnUnmet`) sees `Ordered` as `Ordered & Comparable & Stringable`,
 * the written name kept first.
 *
 * Not in the condition constructor: a part's `Self`, written or as a trait parameter's default
 * (`Comparable<T = Self>`), is what the site's `Self` stands for (`Reading.selfOf`), the subject of
 * a binder's condition, a trait's own where `any` or a shape's entry reads it, which only the site
 * knows. Each part is spelled as the site would spell it written, so `T: Ordered & Comparable`
 * holds `Comparable` once.
 *
 * Invariant: no trait bound built in TypeScript names a trait that extends another, since such a
 * bound skips this site and would hold no parts. The only one today is a `convertedTrait`'s, which
 * extends nothing. Should one appear, move expansion behind one bound constructor instead.
 */

import type { CheckerContext } from '../../../../contexts/context.ts';
import { substituteTraitBound } from '../../../../types/parts/substitution.ts';
import { substitutionFor } from '../../../../types/parts/substitution-building.ts';
import type { TraitBound, Type } from '../../../../types/type/index.ts';
import type { Trait } from '../../../../types/type/traits/trait.ts';

/**
 * `bound`, then what its trait extends, transitively (`extendedTraitsOf`): its type parameters
 * replaced by `bound`'s arguments, each part's `Self` by `selfOf` its trait, each part held
 * `through` `bound`'s trait.
 */
export function withExtendedTraits(
  checker: CheckerContext,
  bound: TraitBound,
  selfOf: (trait: Trait) => Type,
): readonly TraitBound[] {
  const { trait } = bound;
  if (trait.kind !== 'TraitDeclaration' || trait.extends === undefined) {
    return [bound];
  }
  const parameters = substitutionFor(trait.typeParameters, bound.arguments);
  return [
    bound,
    ...checker.extendedTraitsOf(trait).map((part) => ({
      ...substituteTraitBound(
        part,
        new Map([...parameters, [trait, selfOf(part.trait)]]),
        checker.typeRules,
      ),
      through: trait,
    })),
  ];
}
