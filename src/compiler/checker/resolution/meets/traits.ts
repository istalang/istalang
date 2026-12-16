/**
 * The traits a condition asks of a subject, judged for `meets` (./index.ts): each by the asker's
 * search (./matching.ts), which gives its witnesses, so the judge of a condition has those of the
 * alternative it holds by.
 *
 * A trait whose arguments name a variable binds it through the instantiation of the trait the
 * subject meets (Rule 7, `boundThroughMet`), before it is searched.
 */

import { isFailure } from '../../contexts/goals.ts';
import type { Witness } from '../../surface/calls/resolved-call.ts';
import { traitBoundFits } from '../../types/fitting/fit/index.ts';
import { proposedAt } from '../../types/fitting/met-instantiation.ts';
import { substituteTraitBound, traitBoundOn } from '../../types/parts/substitution.ts';
import { pendingAnswer, type YesAnswer, yesAnswer } from '../../types/type/answers.ts';
import type { Shortfall } from '../../types/type/conditions/shortfalls.ts';
import type { TraitBound, Type } from '../../types/type/index.ts';
import { relatesTraitBound } from './inclusion.ts';
import { type Judged, lacking, type Matching, mentionsVariable, probed } from './matching.ts';

/** A conjunction held, with the witnesses of each of its traits, in its order. */
export type Witnessed = YesAnswer & { readonly witnesses: readonly (readonly Witness[])[] };

/**
 * The witnesses of each of `traits` on `subject`, in their order; else the first it doesn't meet,
 * undecided while the subject is `open` to what it becomes.
 */
export function traitsJudged(
  matching: Matching,
  traits: readonly TraitBound[],
  subject: Type,
  open: boolean,
): Witnessed | Exclude<Judged, YesAnswer> {
  const rules = matching.asking.checker.typeRules;
  const witnesses: (readonly Witness[])[] = [];
  for (const written of traits) {
    const bound = boundThroughMet(matching, written, subject);
    const found = matching.asking.trait(subject, traitBoundOn(bound, subject, rules));
    if (isFailure(found)) {
      const shortfall: Shortfall =
        found === 'endless'
          ? { kind: 'endless', type: subject, bound }
          : { kind: 'unmetTrait', type: subject, bound };
      return open ? { ...pendingAnswer, shortfall } : lacking(shortfall);
    }
    witnesses.push(found);
  }
  return { ...yesAnswer, witnesses };
}

/**
 * `written` with its variables bound through the instantiation of its trait `subject` meets that
 * stands where it asks, the closest of several (Rule 7: `infer` inside a trait's arguments binds
 * among the instantiations the subject's own declarations give it); as it is where it binds none,
 * or none stands so, for the trait's search to refuse.
 */
function boundThroughMet(matching: Matching, written: TraitBound, subject: Type): TraitBound {
  const { checker } = matching.asking;
  const rules = checker.typeRules;
  const bound = substituteTraitBound(written, matching.bound, rules);
  if (!bound.arguments.some((argument) => mentionsVariable(matching, argument))) {
    return bound;
  }
  const sought = traitBoundOn(bound, subject, rules);
  const relating = checker.fitting
    .proposedInstantiations(subject, bound.trait)
    .map(({ traitBound }) => proposedAt(traitBound, sought))
    .filter(
      (met) =>
        probed(matching, () => relatesTraitBound(matching, sought, met, rules)).kind === 'yes',
    );
  const closest = relating.find((met) =>
    relating.every((other) => traitBoundFits(met, other, checker.fitting)),
  );
  if (closest === undefined) {
    return bound;
  }
  // It held as a probe, so binding it holds the same.
  relatesTraitBound(matching, sought, closest, rules);
  return substituteTraitBound(bound, matching.bound, rules);
}
