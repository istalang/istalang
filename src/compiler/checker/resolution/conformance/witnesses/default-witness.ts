/**
 * A type's `default()` (§19.3, §8.4): the function meeting `Default` for it, found as every witness
 * is, beside the type or the trait, so every construct that starts from a type's default finds
 * the same one wherever it is used.
 */

import { wellKnown } from '../../../../../foundation/language/well-known/index.ts';
import type { CheckerContext } from '../../../contexts/context.ts';
import { isFailure } from '../../../contexts/goals.ts';
import type { UseSite } from '../../../contexts/use-site.ts';
import { type ResolvedCall, witnessCallAt } from '../../../surface/calls/resolved-call.ts';
import { wellKnownConstraint } from '../../../types/traits/constraints/index.ts';
import type { TraitBound, Type } from '../../../types/type/index.ts';
import { conform } from '../conformance.ts';
import { witnessesFor } from './root-goals.ts';
import { type ConformanceOutcome, startSearch } from './witness-outcomes.ts';

/** The call giving `type`'s default, Default's witness; undefined after `site` reports why not. */
export function defaultWitness(site: UseSite, type: Type): ResolvedCall | undefined {
  return witnessCallAt(witnessesFor(site, type, defaultConstraint(site.checker)), 0);
}

/**
 * `type`'s `Default` conformance: `undeclared` when no `default()` is declared, or `failed` after
 * `site` reported why the declared one doesn't meet `Default`.
 */
export function resolveDefault(site: UseSite, type: Type): ConformanceOutcome {
  return conformWitnesses(site, type, defaultConstraint(site.checker));
}

function defaultConstraint(checker: CheckerContext): TraitBound {
  return wellKnownConstraint(checker, wellKnown.default);
}

/**
 * The witnesses of `constraint` for `type`: `undeclared` without reporting when a required
 * function has no declared candidate, or `failed` after reporting at `site` why `type` doesn't
 * meet `constraint`.
 */
function conformWitnesses(site: UseSite, type: Type, constraint: TraitBound): ConformanceOutcome {
  let undeclared = false;
  const witnesses = conform({ site, type, constraint }, startSearch(), () => {
    undeclared = true;
    return 'failed';
  });
  if (!isFailure(witnesses)) {
    return { kind: 'met', witnesses };
  }
  return undeclared ? { kind: 'undeclared' } : { kind: 'failed' };
}
