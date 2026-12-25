/**
 * What a witness search finds (../conformance.ts, §8.1, §8.2): a witness, or why there is none. A
 * search that fails has reported why at its use site already; one reaching the depth bound counts
 * as endless, which the root reports as such. The state a search carries is search.ts's; here is
 * what it comes to, how a goal is keyed, and how a search asks what the condition model can't.
 */

import type { FunctionDeclaration } from '../../../../syntax/declarations/functions.ts';
import type { Asking, Failure, TraitGoal } from '../../../contexts/goals.ts';
import type { UseSite } from '../../../contexts/use-site.ts';
import { checkerDiagnostics } from '../../../diagnostics/index.ts';
import type { ResolvedCall, Witness } from '../../../surface/calls/resolved-call.ts';
import { byMeaning, type KeyStyle, shapeKey } from '../../../types/conditions/condition/keys.ts';
import type { TypeKeys } from '../../../types/identity/type-keys/index.ts';
import { boundKeyOf } from '../../../types/identity/type-keys/structure.ts';
import { typeText } from '../../../types/text/type-text.ts';
import type { Shape } from '../../../types/type/conditions/conditions.ts';
import type { EndlessSearch, Shortfall } from '../../../types/type/conditions/shortfalls.ts';
import type { FieldMember, TraitBound, Type } from '../../../types/type/index.ts';
import { traitNameOf } from '../../../types/type/traits/trait.ts';
import { nestedShortfalls } from '../shortfalls/standing.ts';
import type { Search } from './search.ts';

/** How deeply witness searches nest before one counts as endless. */
export const maximumDepth = 16;

/**
 * What searching for a single required function's witness found: the call, nothing declared
 * (`none`), several candidates tying (`ambiguous`), a declared function giving another result
 * (`wrongResult`), or a declared function whose own instantiation failed (`failed` / `endless`).
 */
export type WitnessOutcome =
  | { readonly kind: 'call'; readonly call: ResolvedCall }
  | { readonly kind: 'none' }
  | { readonly kind: 'ambiguous' }
  | { readonly kind: 'unconfined'; readonly witness: FunctionDeclaration }
  | { readonly kind: 'unprovidedContext'; readonly field: FieldMember }
  | { readonly kind: 'wrongResult'; readonly required: Type; readonly given: Type }
  | { readonly kind: 'failed' }
  | { readonly kind: 'endless' };

/** What a search finds at the depth bound: endless, keeping nothing the goals running found. */
export function boundReached(search: Search): WitnessOutcome {
  search.goals.reachedBound();
  return { kind: 'endless' };
}

/** Reports an endless conformance search at `site` when `search` is at the root. */
export function endlessAt(
  site: UseSite,
  search: Search,
  type: Type,
  traitBound: TraitBound,
): Failure {
  if (search.depth === 0) {
    const trait = traitNameOf(traitBound.trait);
    site.report((at) => checkerDiagnostics.endlessConformance(at, typeText(type), trait));
  }
  return 'endless';
}

/**
 * Builds the `Asking` helper for `site` and `search` from `check`, which runs a deeper trait search
 * and returns its outcome.
 */
export function askingWith(
  site: UseSite,
  search: Search,
  check: (type: Type, traitBound: TraitBound) => readonly Witness[] | Failure,
): Asking {
  const { checker } = site;
  const keys = checker.typeKeys;
  return {
    checker,
    trait: check,
    enter: (type: Type, goal: TraitBound | Shape, step: () => Shortfall | undefined) =>
      search.goals.lack(goalKey(keys, type, goal), step),
  };
}

/**
 * The key of `type` meeting `goal`, a trait or a shape, in `style`: by meaning by default, as
 * spelled where what is kept is spelled through it (root-goals.ts).
 */
export function goalKey(
  keys: TypeKeys,
  type: Type,
  goal: TraitBound | Shape,
  style: KeyStyle = byMeaning,
): string {
  const goalText =
    'trait' in goal ? boundKeyOf(goal, keys.identityOf, style.type) : shapeKey(goal, style);
  return `${style.type(type)}:${goalText}`;
}

/**
 * The key of a trait goal, `goalKey`'s, apart for one only calls on its values need (`onValues`).
 */
export function traitGoalKey(
  keys: TypeKeys,
  { type, traitBound, onValues }: TraitGoalAsked,
  style?: KeyStyle,
): string {
  return `${onValues === true ? 'values ' : ''}${goalKey(keys, type, traitBound, style)}`;
}

/** A trait goal as a search asks it, `onValues` where only calls on its values need it. */
export type TraitGoalAsked = Omit<TraitGoal, 'onValues'> & { readonly onValues?: boolean };

/**
 * The search `shortfall` ran into its depth bound in, wherever it nests; undefined when it was
 * judged in full. Its tellers report it as such, never as a lack.
 */
export function endlessIn(shortfall: Shortfall): EndlessSearch | undefined {
  return shortfall.kind === 'endless'
    ? shortfall
    : nestedShortfalls(shortfall)
        .map(({ lacks }) => endlessIn(lacks))
        .find((each) => each !== undefined);
}
