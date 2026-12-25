/**
 * Choosing the function a call means among its candidates (§6.3): calls are resolved from the
 * arguments alone, never from the result.
 *
 * - A candidate applies when it can take the arguments (binding/applicability.ts).
 * - At a call, a candidate whose found type arguments meet their bounds beats one whose don't
 *   (§6.3, §8.1; `BoundGoals`); then a function taking a union whole beats a call on it through a
 *   trait (§8.2); among the rest, when concrete candidates apply, only they are chosen among: a
 *   concrete function beats a generic one (§6.3); then a function without a rest parameter beats
 *   one with (§6.1); then one taking every argument as it is beats one making a plain function
 *   async (§6.4), converting between a one-element tuple and its element (§4.5), a struct's value
 *   into its anonymous struct or an argument's parts (§8.1), or building a `struct{…}` as a struct
 *   (§5.2), so `Array<Int>` beats `Array<Int?>` for an `Array<Int>`, and a pair taking `fn(A)` and
 *   `async fn(A)` keeps each function its own type; then the most specific
 *   (ranking/specificity.ts). Written type arguments consider only generic candidates. One
 *   trait bound's requirement met through several parts of a meet is the meet's own, whose instance
 *   chooses the function (Rule 6). Any other tie is ambiguous.
 * - Among several candidates that apply, an argument one takes only as a relation not yet decided
 *   (Rule 2) counts only where it fits the parameter as the call instantiates it so far: a
 *   `T & (Int,)` given `1`, which gives `T` an `Int` (§4.2), takes nothing. One applying alone is
 *   chosen still, the call judging it once it settles.
 *
 * `inapplicability` is the one rule: choosing keeps the candidates it finds nothing against, and a
 * report about a failed call explains the reason it found.
 */

import { memo } from '../../../../foundation/structures/memo/index.ts';
import type { TypeBinder } from '../../../syntax/declarations/binders.ts';
import { typeParametersOf } from '../../../syntax/declarations/binders.ts';
import { isMethod } from '../../../syntax/declarations/function-roles.ts';
import type { FunctionDeclaration } from '../../../syntax/declarations/functions.ts';
import type { NodeOf } from '../../../syntax/tree/node.ts';
import type { SignatureParameter } from '../../check.ts';
import type { ContextReading } from '../../contexts/body/pass-records.ts';
import type { CheckerContext } from '../../contexts/context.ts';
import { withinBudget } from '../../types/algebra/emptiness/measures.ts';
import type { Fitting } from '../../types/fitting/fit/index.ts';
import { sameNormalForm, sameTraitBound } from '../../types/identity/identity.ts';
import type { Inference } from '../../types/inference/infer.ts';
import { markOfFunction } from '../../types/marks/function-marks.ts';
import {
  noSubstitution,
  type Substitution,
  substitute,
  traitAsAny,
} from '../../types/parts/substitution.ts';
import type { Type } from '../../types/type/index.ts';
import { budgetHolding, type TypeRules } from '../../types/type/type-rules.ts';
import { traitCallOriginOf } from '../conformance/union-traits.ts';
import type { ArgumentGoals } from '../conformance/witnesses/root-goals.ts';
import { type Given, type Taken, takenBy } from './binding/applicability.ts';
import { bindArguments, bindValue } from './binding/binding.ts';
import type { CallArgument, Inapplicability, SignatureSlot } from './binding/call-arguments.ts';
import { type SignatureContext, signatureContext } from './binding/signature-contexts.ts';
import type { Candidate } from './candidates.ts';
import { foundMeetBounds } from './found-bounds.ts';
import { mostSpecific, type Ranked } from './ranking/specificity.ts';
import {
  preferringNumericBases,
  reshapesArguments,
  unsettledMisfit,
} from './ranking/tie-breaking.ts';

/**
 * What a candidate takes and gives, with a requirement's trait mapped
 * (types/traits/trait-bounds/index.ts). Choosing never looks at results (§6.3), and a result may
 * only be known by checking a body, so `result` is computed only when asked, for the function
 * chosen.
 */
export interface Signature {
  readonly declaration: FunctionDeclaration;
  readonly typeParameters: readonly TypeBinder[];
  /**
   * What a requirement's trait is mapped by, `Self` and its parameters; nothing for a function's
   * own. A bound on one of `typeParameters` naming them is read through it (§8.2):
   * `join<U: Turns<Self>>` required of `Bag` bounds `U` by `Turns<Bag>`.
   */
  readonly mapping: Substitution;
  readonly parameters: readonly SignatureSlot[];
  /** The context it takes after them (§6.1), a requirement's trait mapped; none for none. */
  readonly context: SignatureContext | undefined;
  readonly result: () => Type;
  /** The mark of the function's code (§9.1), a requirement's trait mapped. */
  readonly mark: () => Type;
}

/**
 * A candidate that applies: which parameter each argument fills, and what inference has found for
 * its type parameters so far.
 */
export interface Application extends Taken {
  readonly candidate: Candidate;
  readonly signature: Signature;
}

/** What choosing found: one application, none with each candidate's reason, or several tied. */
export type Choice =
  | { readonly kind: 'chosen'; readonly application: Application }
  | { readonly kind: 'none'; readonly reasons: readonly Inapplicability[] }
  | { readonly kind: 'several'; readonly tied: readonly Application[] };

/** What reading a signature asks of the checker. */
export type SignatureReader = Pick<
  CheckerContext,
  | 'functionAliasOf'
  | 'parametersOf'
  | 'declaredContextOf'
  | 'contextParameterOf'
  | 'resultOf'
  | 'markOf'
  | 'typeRules'
>;

/**
 * The signature of `declaration`, with a requirement's trait mapped by `substitution`; a trait's
 * parameters it leaves `inferred` are found as the function's own are, after them, so type
 * arguments written at the call give the function's own (types/traits/trait-bounds/index.ts
 * `Requirement`).
 */
export function signatureOf(
  checker: SignatureReader,
  declaration: FunctionDeclaration,
  substitution: Substitution = noSubstitution,
  inferred: readonly TypeBinder[] = [],
): Signature {
  const target = checker.functionAliasOf(declaration);
  if (target !== undefined) {
    const signature = signatureOf(checker, target, substitution, inferred);
    const labels = checker.parametersOf(declaration);
    return {
      ...signature,
      parameters: signature.parameters.map((slot, index) => ({
        ...slot,
        name: slot.isReceiver ? undefined : labels[index]?.node.name?.text,
      })),
    };
  }
  const { typeRules: rules } = checker;
  const parameters = checker.parametersOf(declaration);
  const receives = isMethod(declaration);
  return {
    declaration,
    context: signatureContext(checker, declaration, substitution),
    typeParameters: [...typeParametersOf(declaration.typeParameters), ...inferred],
    mapping: substitution,
    parameters:
      substitution.size === 0
        ? memo(ownSlots, parameters, () => slotsOf(parameters, receives, substitution, rules))
        : slotsOf(parameters, receives, substitution, rules),
    result: () => substitute(checker.resultOf(declaration), substitution, rules),
    mark: () => substitute(markOfFunction(checker, declaration), substitution, rules),
  };
}

/** What `candidate` takes and gives, a requirement's trait mapped as its trait bound says. */
export function candidateSignature(checker: CheckerContext, candidate: Candidate): Signature {
  const { declaration, requirement } = candidate;
  return signatureOf(checker, declaration, requirement?.substitution, requirement?.inferred);
}

/**
 * A function's own slots, mapped by no requirement, by the parameters they are made from. Choosing
 * asks a candidate's signature at every call it may mean; a requirement's substitution differs per
 * call, so only these are kept.
 */
const ownSlots = new WeakMap<readonly SignatureParameter[], readonly SignatureSlot[]>();

/**
 * The slots of `parameters` as choosing takes them, their types mapped by `substitution`; the first
 * is the receiver when they are a method's (`receives`).
 */
function slotsOf(
  parameters: readonly SignatureParameter[],
  receives: boolean,
  substitution: Substitution,
  rules: TypeRules,
): readonly SignatureSlot[] {
  return parameters.map(({ node, type, passing, rest }, index) => {
    const isReceiver = receives && index === 0;
    return {
      type: substitute(type, substitution, rules),
      passing,
      name: isReceiver ? undefined : node.name?.text,
      isReceiver,
      hasDefault: node.defaultValue !== undefined,
      rest:
        rest?.kind === 'array'
          ? { kind: 'array', item: substitute(rest.item, substitution, rules) }
          : rest,
    };
  });
}

/**
 * Chooses among `candidates` for `callArguments` and any `written` type arguments, at the call's
 * own `site` when it has one.
 */
export function choose(
  checker: CheckerContext,
  candidates: readonly Candidate[],
  callArguments: readonly CallArgument[],
  {
    contextReading,
    endsInTrailing,
    written,
    site,
    scope,
    fitting,
    notesConflictingUses,
    preferring,
  }: {
    /** How the body making the call reads contexts (`Given`). */
    readonly contextReading?: ContextReading | undefined;
    /** Whether the last of `callArguments` is the call's trailing lambda (§6.5). */
    readonly endsInTrailing?: boolean | undefined;
    readonly written?: readonly Type[] | undefined;
    readonly site?: NodeOf<string> | undefined;
    /** The constraint scope's inference each candidate's system starts as a copy of. */
    readonly scope?: Inference | undefined;
    /** What each candidate's arguments fit by: the checker's, unless a failed choice is asked again. */
    readonly fitting?: Fitting | undefined;
    /** Whether a use a body's local refuses is noted rather than failing (`Inference`). */
    readonly notesConflictingUses?: boolean | undefined;
    /** What the preference for candidates meeting their bounds judges by (`BoundGoals`). */
    readonly preferring?: ArgumentGoals | undefined;
  } = {},
): Choice {
  return chosenAmong(
    checker,
    candidates,
    {
      callArguments,
      contextReading,
      endsInTrailing,
      written,
      binder: bindArguments,
      site,
      scope,
      fitting,
      notesConflictingUses,
    },
    { preferring },
  );
}

/**
 * `choose` asked again with a question past its budget holding (`budgetHolding`), so a choice that
 * ruled a candidate out on one, counted as no, tells itself from one that didn't (proposal 21, Rule
 * 2); undefined where the arguments' types and the candidates' parameters' are within a question's
 * measure (types/algebra/emptiness/measures.ts), as every question of choosing among them then is,
 * since what it asks is built of those types, so most choices are asked once.
 */
export function chosenWithBudgetHolding(
  checker: CheckerContext,
  candidates: readonly Candidate[],
  callArguments: readonly CallArgument[],
  given: Parameters<typeof choose>[3] = {},
): Choice | undefined {
  const types = [
    ...callArguments.flatMap(({ type }) => (type === undefined ? [] : [type])),
    ...candidates.flatMap(({ declaration }) =>
      checker.parametersOf(declaration).map(({ type }) => type),
    ),
  ];
  if (withinBudget(types)) {
    return undefined;
  }
  return choose(checker, candidates, callArguments, {
    ...given,
    fitting: budgetHolding(checker.fitting),
  });
}

/**
 * Chooses among `candidates` for a function value taking `callArguments`
 * (resolution/choosing/binding/binding.ts), and any type arguments written after its name, judging
 * their bounds by `boundGoals`, the program's root goals unless a witness search's.
 */
export function chooseAsValue(
  checker: CheckerContext,
  candidates: readonly Candidate[],
  callArguments: readonly CallArgument[],
  {
    written,
    site,
    boundGoals,
  }: {
    readonly written?: readonly Type[] | undefined;
    readonly site?: NodeOf<string> | undefined;
    readonly boundGoals?: ArgumentGoals | undefined;
  } = {},
): Choice {
  return chosenAmong(
    checker,
    candidates,
    { callArguments, written, binder: bindValue, site },
    { preferring: boundGoals, ranking: boundGoals },
  );
}

/**
 * The goals a choice judges its candidates' found type arguments against (`foundMeetBounds`), the
 * program's root goals unless given: those `preferring` the candidates meeting their bounds, and
 * those `ranking` as declared by them (ranking/specificity.ts). A witness search gives its own for
 * both (conformance/conformance.ts); a clash check prefers by goals taking its trial's type
 * parameters as meeting every bound, since they stand for any argument meeting both functions'
 * bounds, while its ranking judges them as declared
 * (constructs/declarations/functions/clashes/index.ts).
 */
interface BoundGoals {
  readonly preferring?: ArgumentGoals | undefined;
  readonly ranking?: ArgumentGoals | undefined;
}

function chosenAmong(
  checker: CheckerContext,
  candidates: readonly Candidate[],
  given: Given,
  { preferring, ranking }: BoundGoals,
): Choice {
  const meetsBoundsBy =
    (goals: ArgumentGoals | undefined) =>
    ({ signature, inference }: Pick<Ranked, 'signature' | 'inference'>) =>
      foundMeetBounds(checker, signature.typeParameters, inference, goals);
  const applied = candidates.map((candidate) => applicationOf(checker, candidate, given));
  // Among several that apply, a relation not yet decided counts for none: an argument fitting only
  // so must fit once what the others found stands in for its parameters. One applying alone is
  // still chosen, its arguments judged once the call settles.
  const outcomes =
    applied.filter(isApplication).length > 1
      ? applied.map((outcome) =>
          isApplication(outcome)
            ? (unsettledMisfit(checker, outcome, given.callArguments) ?? outcome)
            : outcome,
        )
      : applied;
  const applications = outcomes.filter(isApplication);
  const reasons = outcomes.filter((outcome): outcome is Inapplicability => !isApplication(outcome));
  // Each rank only breaks a tie the ranks before it leave, so one left over is never ranked
  // further.
  const preferringMatches =
    (predicate: (application: Application) => boolean) => (choices: Application[]) => {
      const kept = choices.filter(predicate);
      return kept.length > 0 ? kept : choices;
    };
  const preferred = [
    preferringMatches(meetsBoundsBy(preferring)),
    (choices: Application[]) => preferringNumericBases(checker, choices, given.callArguments),
    preferringMatches(({ candidate }) => traitCallOriginOf(candidate) === undefined),
    preferringMatches(({ signature }) => signature.typeParameters.length === 0),
    preferringMatches(
      ({ signature }) => !signature.parameters.some((slot) => slot.rest !== undefined),
    ),
    preferringMatches(
      (application) => !reshapesArguments(checker, application, given.callArguments),
    ),
  ].reduce((choices, rank) => (choices.length <= 1 ? choices : rank(choices)), applications);
  const kept = mostSpecific(preferred, { checker, given, meetsBounds: meetsBoundsBy(ranking) });
  const [only] = kept;
  if (kept.length === 1 && only !== undefined) {
    return { kind: 'chosen', application: only };
  }
  const throughMeet = meetRequirementAmong(applications, kept);
  if (throughMeet !== undefined) {
    return { kind: 'chosen', application: throughMeet };
  }
  return kept.length === 0 ? { kind: 'none', reasons } : { kind: 'several', tied: kept };
}

/**
 * The meet's own requirement among `applications`, where `tied` are one trait bound's requirement
 * met through several of the meet's parts (Rule 6): its instance chooses the function, so
 * `x.describe()` on `A & B`, both `is Describe`, runs the one `A & B`'s instance meets the trait
 * with, however the meet is written. Sought among all that apply, since the ranking rightly drops a
 * meet's own requirement wherever one part's function or one taking the value whole answers alone
 * (`A & B`, `B` unconstrained; `Int & T`); only a tie between parts brings it back.
 */
function meetRequirementAmong(
  applications: readonly Application[],
  tied: readonly Application[],
): Application | undefined {
  const origins = tied.map(({ candidate }) => candidate.requirement?.origin);
  const [first] = origins;
  const oneRequirement =
    first?.kind === 'traitBound' &&
    origins.every(
      (origin) =>
        origin?.kind === 'traitBound' &&
        origin.member === first.member &&
        sameTraitBound(origin.traitBound, first.traitBound),
    );
  if (!oneRequirement) {
    return undefined;
  }
  return applications.find(({ candidate }) => {
    const origin = candidate.requirement?.origin;
    return (
      origin?.kind === 'members' &&
      origin.on.kind === 'meet' &&
      origin.member === first.member &&
      sameNormalForm(origin.through, traitAsAny(first.traitBound, origin.on))
    );
  });
}

/** Whether `outcome` is how a candidate takes the arguments, not why it can't. */
function isApplication(outcome: Application | Inapplicability): outcome is Application {
  return 'inference' in outcome;
}

/** Why `candidate` can't take the arguments `given`, or how it takes them. */
function applicationOf(
  checker: CheckerContext,
  candidate: Candidate,
  given: Given,
): Application | Inapplicability {
  const signature = candidateSignature(checker, candidate);
  const taken = takenBy(checker, signature, given);
  return 'inference' in taken ? { candidate, signature, ...taken } : taken;
}
