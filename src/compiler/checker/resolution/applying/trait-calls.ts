/**
 * Calls on a union through a trait (§8.2, ../conformance/union-traits.ts), kept only where the
 * union meets the trait: through its members, as such a call dispatches, or through a function
 * declared for the union whole, which is called in its place. A call on a type one of several per
 * instantiation (`keyedCandidates`) is kept where every one of them meets the trait. Choosing a
 * call (applied-call.ts) and the meaning of a member (../choosing/members/member-meaning.ts) read
 * candidates through here, so they agree on what such a call may mean.
 *
 * A trait's arguments the call infers (`Requirement.inferred`) are known only once it is chosen, so
 * such a candidate is kept for choosing, and `closedTraitCall` judges it the same way once
 * they are: one rule (`reachedThrough`), before choosing or after.
 */

import { directFunction } from '../../../binder/function-names.ts';
import type { TypeBinder } from '../../../syntax/declarations/binders.ts';
import type { FunctionDeclaration } from '../../../syntax/declarations/functions.ts';
import type { CheckerContext } from '../../contexts/context.ts';
import { searchSite, type UseSite } from '../../contexts/use-site.ts';
import type {
  ComputedRequirement,
  MembersRequirement,
} from '../../surface/calls/call-requirements.ts';
import { witnessCallAt } from '../../surface/calls/resolved-call.ts';
import { type Substitution, substituteAny } from '../../types/parts/substitution.ts';
import { keyedCandidates } from '../../types/traits/conditions/common-conditions.ts';
import { traitBoundSubstitution } from '../../types/traits/trait-bounds/index.ts';
import type { Type } from '../../types/type/index.ts';
import { errorType } from '../../types/type/primitives.ts';
import type { Candidate } from '../choosing/candidates.ts';
import type { ChosenInstantiation } from '../chosen-instantiation.ts';
import { traitMetBy } from '../conformance/union-traits.ts';
import { callWitnessesFor } from '../conformance/witnesses/root-goals.ts';

/** A call through a trait this module judges: on a union, or on a type one of several. */
type TraitCallOrigin = MembersRequirement | ComputedRequirement;

/**
 * `candidates`, each call through a trait kept where its type meets the trait through what it may
 * be, replaced by the function declared to meet it for a union whole, or dropped; one whose trait
 * arguments the call infers is kept, judged once they are known.
 */
export function metThroughTraits(
  checker: CheckerContext,
  candidates: readonly Candidate[],
): readonly Candidate[] {
  const site = searchSite(checker);
  return candidates.flatMap((candidate): readonly Candidate[] => {
    const origin = traitCallOrigin(checker, candidate);
    if (origin === undefined) {
      return [candidate];
    }
    const inferred = candidate.requirement?.inferred;
    if (inferred !== undefined) {
      return mayMeetThroughTrait(site, origin, inferred) ? [candidate] : [];
    }
    const reached = reachedThrough(site, origin);
    if (reached === undefined || reached === 'throughTrait') {
      return reached === undefined ? [] : [candidate];
    }
    const declared = candidates.some(({ declaration }) => declaration === reached);
    return declared ? [] : [directFunction(reached)];
  });
}

/**
 * `candidate`'s call through a trait on a union, or on a type one of several per instantiation, a
 * computed one; undefined for any other candidate, including a computed type's call through its
 * bound, which that bound already judged.
 */
function traitCallOrigin(
  checker: CheckerContext,
  candidate: Candidate,
): TraitCallOrigin | undefined {
  const origin = candidate.requirement?.origin;
  if (origin?.kind === 'members') {
    return origin;
  }
  return origin?.kind === 'computed' && keyedCandidates(checker, origin.on) !== undefined
    ? origin
    : undefined;
}

/**
 * Whether `origin`'s type may meet its trait with some arguments for the `inferred` parameters,
 * which a call finds only once chosen: it does with each standing for the error type, which fits
 * any, so a type none of whose arguments could make it meet the trait offers no call through it.
 */
function mayMeetThroughTrait(
  site: UseSite,
  origin: TraitCallOrigin,
  inferred: readonly TypeBinder[],
): boolean {
  const anyArguments = new Map(inferred.map((parameter) => [parameter, errorType] as const));
  const through = substituteAny(origin.through, anyArguments, site.checker.typeRules);
  return reachedThrough(site, { ...origin, through }) === 'throughTrait';
}

/**
 * How a call through `origin`'s trait reaches the function it calls: through the trait, the
 * function of whichever member or candidate the value is, or the function declared for a union
 * whole; undefined, after reporting at `site` why, when the type doesn't meet the trait.
 */
function reachedThrough(
  site: UseSite,
  origin: TraitCallOrigin,
): 'throughTrait' | FunctionDeclaration | undefined {
  if (origin.kind === 'computed') {
    return everyCandidateMeets(site, origin) ? 'throughTrait' : undefined;
  }
  const met = traitMetBy(origin.through, origin.on, site.checker.typeRules);
  const witness = witnessCallAt(callWitnessesFor(site, origin.on, met), origin.member);
  if (witness === undefined) {
    return undefined;
  }
  return witness.kind === 'requirement' && witness.requirement.kind === 'members'
    ? 'throughTrait'
    : witness.function;
}

/**
 * Whether every type `origin`'s may be per instantiation meets its trait, after reporting at
 * `site` why one doesn't.
 */
function everyCandidateMeets(site: UseSite, origin: ComputedRequirement): boolean {
  const { typeRules } = site.checker;
  const meets = (candidate: Type) =>
    callWitnessesFor(site, candidate, traitMetBy(origin.through, candidate, typeRules)) !==
    undefined;
  return keyedCandidates(site.checker, origin.on)?.every(meets) ?? false;
}

/** A call through a trait closed with the trait's arguments it inferred. */
type ClosedTraitCall =
  | {
      readonly kind: 'members';
      readonly candidate: Candidate;
      readonly instantiation: ChosenInstantiation;
    }
  | { readonly kind: 'declared'; readonly declaration: FunctionDeclaration };

/**
 * `candidate`, a call through a trait whose `inferred` parameters it found, as `instantiation`
 * found them: the trait named with them, and the function's own type arguments alone; or the
 * function declared for a union whole that meets the trait so. Undefined after reporting at
 * `site` that the type doesn't meet the trait with them.
 */
export function closedTraitCall(
  site: UseSite,
  candidate: Candidate,
  inferred: readonly TypeBinder[],
  instantiation: ChosenInstantiation,
): ClosedTraitCall | undefined {
  const { declaration } = candidate;
  const { checker } = site;
  const origin = traitCallOrigin(checker, candidate);
  if (origin === undefined) {
    return undefined;
  }
  const { typeRules } = checker;
  const through = substituteAny(origin.through, instantiation.substitution, typeRules);
  const closed: TraitCallOrigin = { ...origin, through };
  const reached = reachedThrough(site, closed);
  if (reached === undefined || reached !== 'throughTrait') {
    return reached === undefined ? undefined : { kind: 'declared', declaration: reached };
  }
  const own = instantiation.typeArguments.length - inferred.length;
  const substitution: Substitution = traitBoundSubstitution(
    traitMetBy(through, origin.on, typeRules),
    origin.on,
  );
  return {
    kind: 'members',
    candidate: {
      ...directFunction(declaration),
      requirement: { declaration, origin: closed, substitution },
    },
    instantiation: {
      typeArguments: instantiation.typeArguments.slice(0, own),
      substitution: instantiation.substitution,
      witnesses: new Map(
        [...instantiation.witnesses].filter(([parameter]) => !inferred.includes(parameter)),
      ),
    },
  };
}
