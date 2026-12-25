/**
 * Instantiating a chosen function and meeting its trait bounds (§8.1, §8.2).
 *
 * - A chosen generic function's type parameters are settled from what inference found
 *   (types/inference/settling/settle.ts), the call's expected type among it once the caller has
 *   given it (`Inference.expect`); one still open can't be inferred. Settling asks which types a
 *   parameter admits (`admitsAt`).
 * - Every type argument must meet its parameter's bounds, judged as parameter-bounds.ts judges
 *   them wherever an argument is given. A type meets a trait with the same
 *   functions wherever it is met: those the trait requires must be declared beside the types they
 *   take or beside the trait, or be a requirement of a type parameter's own trait bounds
 *   (resolution/choosing/candidates.ts). Each is the function declared to meet it
 *   (declared-witness.ts), which must give the required result. The calls found are the witnesses
 *   the instantiation calls (check.ts).
 * - A required field is met by a field of its name the type stores, of its type, or else by a
 *   getter chosen as a witness is, as `fn get name(self: Self)` giving that type (§8.2), a
 *   witness of the trait bound after its functions', through which lowering reads the field once
 *   it knows the type. A required associated type, and a struct constraint's entries, are met as
 *   shortfalls/ judges them.
 * - A trait the compiler derives (derived-traits.ts) asks what its rule asks of every type first,
 *   and a required function no function is declared for is met by the witness it derives. On a
 *   union, any other trait's is met through its members (union-traits.ts, §8.2).
 * - Struct-constraint field checks (meets/shapes.ts), union-member checks (`throughMembers`)
 *   and a derived codec's parts are coinductive on the active search stack for concrete types: a
 *   `(struct, struct constraint)`, `(union, constraint)` or `(type, codec trait)` goal already
 *   active counts as met (`silentAsking`). A search judges each goal once (witness-outcomes.ts
 *   `SearchGoals`), finding a failure again where its site reports.
 * - A witness's candidates are chosen as a call chooses them, their bounds judged by the search
 *   (`candidateBoundGoals`): a level deeper, as their instantiation asks them, and a trait goal
 *   the search is running counts as unmet there (witness-outcomes.ts), since a candidate needing
 *   it would be a witness cycle that never ends.
 * - A goal asked at the root, a trait's or a struct constraint's, is searched once per program
 *   (`rootSearch`, kept by root-goals.ts), each site asking making its reports again; its search
 *   runs it as a goal of its own, which its candidates' bounds see. A call's instantiation asks
 *   its type arguments' goals there too (`rootGoalsAt`), so every call made with the same
 *   arguments shares one search; a witness's asks them within the search it is nested in
 *   (`searchGoalsAt`), whose active goals it must see.
 * - A requirement with type parameters of its own is met by a function generic in the same way:
 *   resolving the call with those parameters as opaque types infers the candidate's own.
 * - A type parameter no argument decides comes from the required result: `Array.default<T>()`
 *   meets `Self.default()` for `Array<Int>` with `T` as `Int`. What the witness gives need only be
 *   within the required result (proposal 22, Rule 1); lowering converts it.
 * - A witness search that fails is reported once, as the trait bound not met, so searching itself
 *   reports nothing (`UseSite.report`). A search can recurse without end, when a witness needs
 *   the same trait bound again for a type as large or larger; it is bounded, and one that reaches
 *   the bound is reported as such at the root use site.
 * - One failure is a witness's own and is reported as such: a witness chosen whose type parameters
 *   its requirement leaves open asks for its type arguments (`cannotInfer`), as a call would
 *   (§8.1), at the site needing the trait bound, rather than reading as the type falling short. The
 *   function chosen is the type's witness, so naming what it lacks tells the author more than
 *   "doesn't satisfy"; a candidate tried and passed over still reports nothing.
 * - Each function requirement looked for is noted at the site (`UseSite.seeksWitness`), which
 *   checks the site's module declares no function that would meet it but can't be its witness.
 */

import type { FunctionDeclaration } from '../../../syntax/declarations/functions.ts';
import { type Asking, type Failure, isFailure } from '../../contexts/goals.ts';
import { judging, meetingEveryBoundAt, silent, type UseSite } from '../../contexts/use-site.ts';
import type { ResolvedCall, Witness } from '../../surface/calls/resolved-call.ts';
import type { RequiredField } from '../../surface/fields/checked-field.ts';
import { resultFitBetween } from '../../types/fitting/conversion-parts.ts';
import { settlingOf } from '../../types/inference/complete.ts';
import type { Settling } from '../../types/inference/settling/settle.ts';
import { awaitsInstantiation } from '../../types/parts/knowing.ts';
import { substitute, traitAsAny } from '../../types/parts/substitution.ts';
import { mentionsError } from '../../types/parts/type-parts.ts';
import { type Requirement, traitBoundSubstitution } from '../../types/traits/trait-bounds/index.ts';
import type { TraitBound, Type } from '../../types/type/index.ts';
import { isPrimitive } from '../../types/type/primitives.ts';
import { outerLayoutOf } from '../../types/type/recursive-types.ts';
import { callMade } from '../choosing/calls-made.ts';
import { type Candidate, requirementCandidate } from '../choosing/candidates.ts';
import type { Application, Choice, Signature } from '../choosing/choice.ts';
import type { ChosenInstantiation } from '../chosen-instantiation.ts';
import { derivationOf } from './derived/derived-traits.ts';
import { neverRuns } from './derived/never-traits.ts';
import { computedRequirement, traitBoundRequirements } from './known-requirements.ts';
import { admitting } from './settling/admits.ts';
import { instantiated } from './settling/instantiated.ts';
import { headKindSettledAt } from './settling/mark-settling.ts';
import { associatedShortfall } from './shortfalls/associated-types.ts';
import { type MembersMeeting, membersRequirementFor, membersShortfall } from './union-traits.ts';
import {
  chooseFieldGetter,
  chooseWitness,
  chooseWitnessAmong,
  instanceMeetsKind,
  type WantedWitness,
  witnessMisfit,
} from './witnesses/declared-witness.ts';
import type { Meeting, Met, RequiredFunction, RequirementMeeting } from './witnesses/meetings.ts';
import {
  callWitness,
  getterRequirementWitness,
  lacks,
  metBy,
  requiredOf,
  requirementWitnesses,
} from './witnesses/meetings.ts';
import { choosingWitnessOf, ownMeeting, searchedGoalKey } from './witnesses/own-parameters.ts';
import { requiredSignatureOf } from './witnesses/required-signature.ts';
import { type ArgumentGoals, type RootSearch, rootGoalsAt } from './witnesses/root-goals.ts';
import { deeper, type Search, startSearch } from './witnesses/search.ts';
import {
  askingWith,
  boundReached,
  endlessAt,
  maximumDepth,
  type WitnessOutcome,
} from './witnesses/witness-outcomes.ts';

/**
 * Completes `application`: its type parameters settled, then every trait bound met, its type
 * `match`es and its witnesses' noted to reduce. Undefined after reporting why it can't be.
 */
export function instantiate(
  site: UseSite,
  application: Application,
): ChosenInstantiation | undefined {
  const instantiation = instantiateAt(site, application);
  if (isFailure(instantiation)) {
    return undefined;
  }
  const { substitution, witnesses } = instantiation;
  site.instantiates(application.signature.declaration, substitution, witnesses);
  return instantiation;
}

/** `instantiate`, within the `search` a witness's instantiation is nested in, if any. */
function instantiateAt(
  site: UseSite,
  application: Application,
  search?: Search,
): ChosenInstantiation | Failure {
  // A trait bound chooses witnesses now, so what a local's uses still decide settles first (Rule 2).
  const settling = { ...settlingAt(site, application.signature, search), chosenNow: site.settled };
  const goals = search === undefined ? rootGoalsAt(site) : searchGoalsAt(site, search);
  return instantiated(site, application, { settling, goals });
}

/** A witness's goals, asked within the `search` it is nested in. */
function searchGoalsAt(site: UseSite, search: Search): ArgumentGoals {
  return {
    site,
    witnesses: (type, traitBound) =>
      goalSearch(search, search, 'witnessesReported')({ site, type, traitBound }),
    asking: askingWithin(judging(site), search, deeper(search)),
    endless: ({ type, bound }) => endlessAt(site, search, type, bound),
  };
}

/**
 * How a meeting is searched as a goal of `search` (`SearchGoals`), as `mode` keeps it, its
 * witnesses found within `within`.
 */
function goalSearch(
  search: Search,
  within: Search,
  mode: 'witnesses' | 'witnessesReported' | 'witnessesUnlessRunning',
): (meeting: Meeting) => readonly Witness[] | Failure {
  return (meeting) =>
    search.goals[mode](searchedGoalKey(meeting.site.checker.typeKeys, within, meeting), () =>
      conform(meeting, within),
    );
}

/**
 * How `signature`'s type parameters settle at `site`, within `search`
 * (types/inference/settling/settle.ts): a type is admitted where it meets their trait bounds, asked
 * as a probe reporting nothing. A placeholder a candidate probes asks it before the call is
 * instantiated (constructs/expressions/postponed.ts).
 */
export function settlingAt(
  site: UseSite,
  signature: Signature,
  search: Search = startSearch(),
): Settling {
  const { typeParameters } = signature;
  const admits = admitting(site.checker, silentAsking(site, search).trait);
  return headKindSettledAt(site, signature, settlingOf(site.checker, typeParameters, admits));
}

/** How a trait goal is searched from its root at a site, which root-goals.ts keeps the answer of. */
export const rootSearch: RootSearch = (site, goal) => {
  const search = startSearch();
  return goalSearch(search, search, 'witnesses')({ site, ...goal });
};

/**
 * The witness of every function `traitBound` requires of `type`, then of every getter (a field it
 * has, or the getter meeting it), in the trait's order; a function none is declared for is met by
 * the one a derived trait derives, else reported missing. `Never` meets it by never-traits.ts's
 * rule alone. A trait no derivation writes is met as the type the value is laid out as meets it
 * (`outerLayoutOf`), through that type's witnesses: a value of `A - P` is an `A` (proposal 21,
 * Rule 6). A derived one, a codec checking its values, is derived for it.
 */
function conform(meeting: Meeting, search: Search): readonly Witness[] | Failure {
  const { site, type, traitBound } = meeting;
  if (type.kind === 'error') {
    return 'failed';
  }
  const meetingAny = meetingEveryBoundAt(site, type) ?? ownMeeting(meeting, search);
  if (meetingAny !== undefined) {
    return throughRequirements(
      meeting,
      traitBoundRequirements(site.checker, meetingAny, traitBound),
      search,
    );
  }
  const { checker } = site;
  const never = isPrimitive(type, 'Never');
  const derivation = never ? undefined : derivationOf(checker, traitBound.trait);
  if (derivation === undefined && outerLayoutOf(type) !== type) {
    return conform({ ...meeting, type: outerLayoutOf(type) }, search);
  }
  const missing =
    derivation?.lacking(site, type, traitBound) ??
    (meeting.onValues === true
      ? undefined
      : associatedShortfall(checker, type, traitBound, silentAsking(site, search)));
  if (missing !== undefined) {
    return lacks(meeting, search, missing);
  }
  return requirementWitnesses(meeting, search, requirementMeeting(meeting, search));
}

/** How `meeting`'s type meets each requirement of its trait in `search`, each on its own. */
export function requirementMeeting(meeting: Meeting, search: Search): RequirementMeeting {
  const undeclared = undeclaredWitness(meeting, search);
  return (requirement) =>
    requirement.kind === 'function'
      ? functionWitness(meeting, search, requirement.declaration, undeclared)
      : getterRequirementWitness(meeting, search, requirement, (required) =>
          getterWitness(meeting.site, meeting.type, required, search),
        );
}

/**
 * How a search judges traits and active goals (`Asking`) without reporting unmet ones.
 */
export function silentAsking(site: UseSite, search: Search = startSearch()): Asking {
  return askingWithin(silent(site), search, deeper(search));
}

/** How a witness's candidates' bounds are judged within `search`, reporting nothing (the banner). */
function candidateBoundGoals(site: UseSite, search: Search): ArgumentGoals {
  const quiet = silent(site);
  const find = goalSearch(search, deeper(search), 'witnessesUnlessRunning');
  const witnesses = (type: Type, traitBound: TraitBound) => find({ site: quiet, type, traitBound });
  return {
    site: quiet,
    witnesses,
    asking: askingWith(quiet, search, witnesses),
    endless: ({ type, bound }) => endlessAt(quiet, search, type, bound),
  };
}

/** How `quiet`, a site reporting nothing, asks within `search`, each trait searched in `within`. */
function askingWithin(quiet: UseSite, search: Search, within: Search): Asking {
  const find = goalSearch(search, within, 'witnesses');
  return askingWith(quiet, search, (type, traitBound) => find({ site: quiet, type, traitBound }));
}

/**
 * What meets a required function no function is declared for: derived, union members, nothing
 * for `Never` where it can't run, or missing.
 */
function undeclaredWitness(
  meeting: Meeting,
  search: Search,
): (declaration: FunctionDeclaration) => Met {
  const { site, type, traitBound } = meeting;
  const derivation = derivationOf(site.checker, traitBound.trait);
  return (declaration) => {
    if (isPrimitive(type, 'Never')) {
      return { kind: 'unfit', shortfall: { kind: 'neverRunsIt', name: declaration.name.text } };
    }
    if (type.kind === 'union' && derivation?.derive === undefined) {
      const through = traitAsAny(traitBound, type);
      return throughMembers(meeting, { union: type, through, declaration }, search);
    }
    // A derived codec's parts are judged within the search at its own depth: each is smaller than
    // the type or reached again, where the codec, decided coinductively, ends the search.
    // Its parts are needed as the codec is, so their witnesses sought are noted as its own are.
    const derived = derivation?.derive?.(site, type, askingWithin(judging(site), search, search));
    if (derived?.kind === 'derived') {
      // An instantiation may reduce the type to one meeting the trait otherwise (`T - None` at
      // `T = Int`), so the witness is chosen then.
      const required = requiredOf(meeting, declaration);
      const call = awaitsInstantiation(type)
        ? calledThrough(meeting, computedRequirement(traitBound, type, required), search)
        : derived.call;
      return callWitness(call);
    }
    const name = declaration.name.text;
    return derived?.missing === undefined
      ? { kind: 'missing', shortfall: { kind: 'noFunction', name, bound: traitBound } }
      : { kind: 'unfit', shortfall: derived.missing };
  };
}

/**
 * The witness of a required function a union meets through its members (`enter` is coinductive).
 */
function throughMembers(meeting: Meeting, members: MembersMeeting, search: Search): Met {
  const { site, traitBound } = meeting;
  const memberMeets = silentAsking(site, search);
  const shortfall = memberMeets.enter(members.union, traitBound, () =>
    membersShortfall(site.checker, members, memberMeets.trait),
  );
  if (shortfall !== undefined) {
    return { kind: 'unfit', shortfall };
  }
  const requirement = membersRequirementFor(site.checker, meeting, members.declaration);
  return callWitness(calledThrough(meeting, requirement, search));
}

/**
 * The witnesses calling each of `requirements` through it, as a type parameter taken as meeting the
 * trait bound meets it: by its functions alone, since nothing instantiates a choice made where it
 * is taken so (use-site.ts), which reads no associated type or field of it.
 */
function throughRequirements(
  meeting: Meeting,
  requirements: readonly Requirement[],
  search: Search,
): readonly Witness[] | Failure {
  const witnesses = requirements.map((each) => callWitness(calledThrough(meeting, each, search)));
  return witnesses.find(isFailure) ?? witnesses.filter((each): each is Witness => !isFailure(each));
}

/** The witness calling the function `requirement` names through it, chosen as one would be. */
function calledThrough(
  meeting: Meeting,
  requirement: Requirement,
  search: Search,
): ResolvedCall | Failure {
  const { site, type, traitBound } = meeting;
  const { checker } = site;
  const { declaration } = requirement;
  const substitution = traitBoundSubstitution(traitBound, type);
  const wanted = { type, signature: requiredSignatureOf(checker, declaration, substitution) };
  const witness = witnessAmong(site, [requirementCandidate(requirement)], wanted, search);
  switch (witness.kind) {
    case 'call':
      return witness.call;
    case 'endless':
      return endlessAt(site, search, type, traitBound);
    default:
      return 'failed';
  }
}

/** The witness of the function `declaration` `meeting`'s trait requires; `unmet`'s where none is declared. */
function functionWitness(
  meeting: Meeting,
  search: Search,
  declaration: FunctionDeclaration,
  unmet: (declaration: FunctionDeclaration) => Met,
): Met {
  const { site, type, traitBound } = meeting;
  const required = { declaration, substitution: traitBoundSubstitution(traitBound, type) };
  // `Never` meets one it can't run whatever is declared (derived/never-traits.ts).
  if (isPrimitive(type, 'Never') && !neverRuns(site.checker, required)) {
    const members = membersRequirementFor(site.checker, meeting, declaration);
    return callWitness(calledThrough(meeting, members, search));
  }
  site.seeksWitness({ type, traitBound, required: declaration });
  return metBy(meeting, search, witnessOf(site, type, required, search), {
    name: declaration.name.text,
    unmet: () => unmet(declaration),
  });
}

/** The getter meeting `required`'s field for `type`, which stores none of its name (§8.2). */
function getterWitness(
  site: UseSite,
  type: Type,
  required: RequiredField,
  search: Search,
): WitnessOutcome {
  if (search.depth >= maximumDepth) {
    return boundReached(search);
  }
  const goals = candidateBoundGoals(site, search);
  const { choice, signature } = chooseFieldGetter(site.checker, type, required, goals);
  return witnessChosen(site, choice, { type, signature }, search);
}

/** The function declared to meet `required` for `type`, as a search chooses and instantiates it. */
function witnessOf(
  site: UseSite,
  type: Type,
  required: RequiredFunction,
  search: Search,
): WitnessOutcome {
  if (search.depth >= maximumDepth) {
    return boundReached(search);
  }
  const signature = requiredSignatureOf(site.checker, required.declaration, required.substitution);
  const choosing = choosingWitnessOf(search, signature);
  const choice = chooseWitness(site.checker, type, signature, candidateBoundGoals(site, choosing));
  const outcome = witnessChosen(site, choice, { type, signature }, choosing);
  return outcome.kind === 'call'
    ? (witnessMisfit(site.checker, signature, outcome.call) ?? outcome)
    : outcome;
}

/** Whether `candidates` hold `wanted`'s witness at `site`, as a search chooses and instantiates it. */
export function holdsWitness(
  site: UseSite,
  candidates: readonly Candidate[],
  wanted: WantedWitness,
): boolean {
  return witnessAmong(site, candidates, wanted, startSearch()).kind === 'call';
}

/** `wanted`'s witness among `candidates`, chosen and instantiated within `search`. */
function witnessAmong(
  site: UseSite,
  candidates: readonly Candidate[],
  wanted: WantedWitness,
  search: Search,
): WitnessOutcome {
  const goals = candidateBoundGoals(site, search);
  return witnessChosen(
    site,
    chooseWitnessAmong(site.checker, candidates, wanted, goals),
    wanted,
    search,
  );
}

function witnessChosen(
  site: UseSite,
  choice: Choice,
  { type, signature }: WantedWitness,
  search: Search,
): WitnessOutcome {
  if (choice.kind !== 'chosen') {
    return { kind: choice.kind === 'none' ? 'none' : 'ambiguous' };
  }
  const { application } = choice;
  const { inference, signature: chosen } = application;
  const instantiateWitness = () => instantiateAt(site, application, deeper(search));
  const open = chosen.typeParameters.some((each) => inference.boundOf(each) === undefined);
  if (!open) {
    // The required result is expected of the witness, as a function value's expected type is of
    // it (§6.4, §8.1 rule 2), advising only where it agrees: `Field.make<T>(…, data: T?) -> Field<T>`
    // meets `Self.make` for `Field<String?>` with `T` as `String?`, not the `String` its parameter
    // alone bounds it by; a result it can't give still reads as the wrong result below.
    inference.expect(chosen.result(), signature.result());
  }
  // Even a wrong result can identify a witness's type arguments for its shortfall.
  const instantiation = open
    ? inference.withTentativeEquality(chosen.result(), signature.result(), instantiateWitness)
    : instantiateWitness();
  if (isFailure(instantiation)) {
    return { kind: instantiation };
  }
  const { checker } = site;
  const result = substitute(
    application.signature.result(),
    instantiation.substitution,
    checker.typeRules,
  );
  const required = signature.result();
  // A witness's result fits the required one as a function value's does (proposal 22, Rule 1),
  // its parameters having fitted as it was chosen: lowering converts the witness's.
  if (!(mentionsError(required) || resultFitBetween(checker, result, required) !== undefined)) {
    return { kind: 'wrongResult', required, given: result };
  }
  const call = callMade(application, instantiation);
  return instanceMeetsKind(checker, signature, call, type)
    ? { kind: 'call', call }
    : { kind: 'none' };
}
