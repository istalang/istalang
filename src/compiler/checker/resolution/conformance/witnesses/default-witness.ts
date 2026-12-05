/**
 * A type's `default()` (§19.3, §8.4): the function meeting `Default` for it, found as every witness
 * is, beside the type or the trait, so every construct that starts from a type's default finds
 * the same one wherever it is used.
 */

import { wellKnown } from '../../../../../foundation/language/well-known/index.ts';
import type { CheckerContext } from '../../../contexts/context.ts';
import type { UseSite } from '../../../contexts/use-site.ts';
import { type ResolvedCall, witnessCallAt } from '../../../surface/calls/resolved-call.ts';
import { wellKnownTraitBound } from '../../../types/traits/trait-bounds/index.ts';
import type { TraitBound, Type } from '../../../types/type/index.ts';
import { declaresWitness } from './declared-witness.ts';
import { witnessesFor } from './root-goals.ts';

/** The call giving `type`'s default, Default's witness; undefined after `site` reports why not. */
export function defaultWitness(site: UseSite, type: Type): ResolvedCall | undefined {
  return witnessCallAt(witnessesFor(site, type, defaultTraitBound(site.checker)), 0);
}

/** Whether a `default()` is declared for `type`, met or not (`declaresWitness`). */
export function declaresDefault(checker: CheckerContext, type: Type): boolean {
  return declaresWitness(checker, type, defaultTraitBound(checker));
}

function defaultTraitBound(checker: CheckerContext): TraitBound {
  return wellKnownTraitBound(checker, wellKnown.default);
}
