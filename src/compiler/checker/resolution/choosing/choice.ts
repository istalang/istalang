/**
 * Choosing the function a call means among its candidates (§6.3): calls are resolved from the
 * arguments alone, never from the result.
 *
 * - A candidate applies when it can take the arguments (applicability.ts).
 * - A function taking a union whole beats a call on it through a trait (§8.2); among the rest, when
 *   concrete candidates apply, only they are chosen among: a concrete function beats a
 *   generic one (§6.3); then a function without a rest parameter beats one with (§6.1); then one
 *   taking every argument as it is beats one making a plain function async (§6.4), converting
 *   between a one-element tuple and its element (§4.5), a struct's value into its shape or an
 *   argument's parts (§8.1), or building a `struct{…}` as a struct (§5.2), so `Array<Int>` beats `Array<Int?>` for an `Array<Int>`, and a pair taking `fn(A)` and
 *   `async fn(A)` keeps each function its own type; then the most specific, as in C#, Kotlin and
 *   Java: one whose parameter types, as the call instantiates them, all fit another's, and not the
 *   reverse, so `f(x: Int)` beats `f(x: Int?)` for `f(1)`. Written type arguments consider only
 *   generic candidates. Any other tie is ambiguous.
 * - Among several candidates, an argument a candidate takes only as a relation not yet decided
 *   (Rule 2) counts only where it fits the parameter as the other arguments instantiate it: a
 *   `T & (Int,)` given `1`, nothing else giving `T`, takes nothing (§4.2). A lone candidate is
 *   chosen still, the call judging it once it settles.
 *
 * `inapplicability` is the one rule: choosing keeps the candidates it finds nothing against, and a
 * report about a failed call explains the reason it found.
 */

import { memo } from '../../../../foundation/structures/memo.ts';
import {
  type FunctionDeclaration,
  type TypeParameter,
  typeParametersOf,
} from '../../../syntax/declarations/index.ts';
import { isMethod } from '../../../syntax/declarations/methods.ts';
import type { NodeOf } from '../../../syntax/tree/node.ts';
import type { SignatureParameter } from '../../check.ts';
import type { CheckerContext } from '../../contexts/context.ts';
import { withinBudget } from '../../types/algebra/measures.ts';
import { type Fitting, fitOf } from '../../types/fitting/fit/index.ts';
import type { Inference } from '../../types/inference/infer.ts';
import { kindOfFunction } from '../../types/marks/function-kinds.ts';
import { noSubstitution, type Substitution, substitute } from '../../types/parts/substitution.ts';
import type { Type } from '../../types/type/index.ts';
import { budgetHolding, type TypeRules } from '../../types/type/type-rules.ts';
import { membersRequirementOf } from '../conformance/union-traits.ts';
import { type Given, reshapesArguments, type Taken, takenBy } from './applicability.ts';
import { bindArguments, bindValue } from './binding.ts';
import type { CallArgument, Inapplicability, SignatureSlot } from './call-arguments.ts';
import type { Candidate } from './candidates.ts';

/**
 * What a candidate takes and gives, with a requirement's trait mapped
 * (types/traits/constraints.ts). Choosing never looks at results (§6.3), and a result may only be
 * known by checking a body, so `result` is computed only when asked, for the function chosen.
 */
export interface Signature {
  readonly declaration: FunctionDeclaration;
  readonly typeParameters: readonly TypeParameter[];
  readonly parameters: readonly SignatureSlot[];
  readonly result: () => Type;
  /** The kind of the function's code (§9.1), a requirement's trait mapped. */
  readonly kind: () => Type;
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

/**
 * The signature of `declaration`, with a requirement's trait mapped by `substitution`; a trait's
 * parameters it leaves `inferred` are found as the function's own are, after them, so type
 * arguments written at the call give the function's own (types/traits/constraints.ts
 * `Requirement`).
 */
export function signatureOf(
  checker: CheckerContext,
  declaration: FunctionDeclaration,
  substitution: Substitution = noSubstitution,
  inferred: readonly TypeParameter[] = [],
): Signature {
  const { typeRules: rules } = checker;
  const parameters = checker.parametersOf(declaration);
  const receives = isMethod(declaration);
  return {
    declaration,
    typeParameters: [...typeParametersOf(declaration.typeParameters), ...inferred],
    parameters:
      substitution.size === 0
        ? memo(ownSlots, parameters, () => slotsOf(parameters, receives, substitution, rules))
        : slotsOf(parameters, receives, substitution, rules),
    result: () => substitute(checker.resultOf(declaration), substitution, rules),
    kind: () => substitute(kindOfFunction(checker, declaration), substitution, rules),
  };
}

/** What `candidate` takes and gives, a requirement's trait mapped as its constraint says. */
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
  return parameters.map(({ node, type, reference, rest }, index) => {
    const isReceiver = receives && index === 0;
    return {
      type: substitute(type, substitution, rules),
      reference,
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
    written,
    site,
    scope,
    fitting,
    notesConflictingUses,
  }: {
    readonly written?: readonly Type[] | undefined;
    readonly site?: NodeOf<string> | undefined;
    /** The constraint scope's inference each candidate's system starts as a copy of. */
    readonly scope?: Inference | undefined;
    /** What each candidate's arguments fit by: the checker's, unless a failed choice is asked again. */
    readonly fitting?: Fitting | undefined;
    /** Whether a use a body's local refuses is noted rather than failing (`Inference`). */
    readonly notesConflictingUses?: boolean | undefined;
  } = {},
): Choice {
  return chosenAmong(checker, candidates, {
    callArguments,
    written,
    binder: bindArguments,
    site,
    scope,
    fitting,
    notesConflictingUses,
  });
}

/**
 * `choose` asked again with a question past its budget holding (`budgetHolding`), so a choice that
 * ruled a candidate out on one, counted as no, tells itself from one that didn't (proposal 21, Rule
 * 2); undefined where the arguments' types and the candidates' parameters' are within a question's
 * measure (types/algebra/measures.ts), as every question of choosing among them then is, since
 * what it asks is built of those types, so most choices are asked once.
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
 * (resolution/choosing/binding.ts), and any type arguments written after its name.
 */
export function chooseAsValue(
  checker: CheckerContext,
  candidates: readonly Candidate[],
  callArguments: readonly CallArgument[],
  {
    written,
    site,
  }: {
    readonly written?: readonly Type[] | undefined;
    readonly site?: NodeOf<string> | undefined;
  } = {},
): Choice {
  return chosenAmong(checker, candidates, {
    callArguments,
    written,
    binder: bindValue,
    site,
  });
}

function chosenAmong(
  checker: CheckerContext,
  candidates: readonly Candidate[],
  given: Given,
): Choice {
  const applications: Application[] = [];
  const reasons: Inapplicability[] = [];
  for (const candidate of candidates) {
    const applied = applicationOf(checker, candidate, given);
    // Among overloads, a relation not yet decided counts for no candidate: an argument fitting only
    // so must fit once what the others found stands in for its parameters. A lone candidate is
    // still chosen, its arguments judged once the call settles.
    const outcome =
      candidates.length > 1 && 'inference' in applied
        ? (unsettledMisfit(checker, applied, given.callArguments) ?? applied)
        : applied;
    if ('inference' in outcome) {
      applications.push(outcome);
    } else {
      reasons.push(outcome);
    }
  }
  // Each rank only breaks a tie the ranks before it leave, so one left over is never ranked
  // further.
  const preferred = [
    ({ candidate }: Application) => membersRequirementOf(candidate) === undefined,
    ({ signature }: Application) => signature.typeParameters.length === 0,
    ({ signature }: Application) => !signature.parameters.some((slot) => slot.rest !== undefined),
    (application: Application) => !reshapesArguments(checker, application, given.callArguments),
  ].reduce((chosen, isPreferred) => {
    if (chosen.length <= 1) {
      return chosen;
    }
    const kept = chosen.filter(isPreferred);
    return kept.length > 0 ? kept : chosen;
  }, applications);
  // Ranked by what the arguments fit by, so a choice asked again ranks as it applies.
  const ranking = { fitting: given.fitting ?? checker.fitting };
  const specific = preferred.filter(
    (application) =>
      !preferred.some(
        (other) => other !== application && isMoreSpecific(ranking, other, application),
      ),
  );
  const kept = specific.length > 0 ? specific : preferred;
  const [only] = kept;
  if (kept.length === 1 && only !== undefined) {
    return { kind: 'chosen', application: only };
  }
  return kept.length === 0 ? { kind: 'none', reasons } : { kind: 'several', tied: kept };
}

/**
 * Whether `first` is more specific than `second` for the call both take: `second`'s parameter
 * types, as each instantiates them, take `first`'s as values fit (types/fitting/fit/index.ts), and
 * not the reverse.
 */
function isMoreSpecific(
  checker: Pick<CheckerContext, 'fitting'>,
  first: Application,
  second: Application,
): boolean {
  const pairs = [...first.slots].flatMap(([index, slot]) => {
    const other = second.slots.get(index);
    return other === undefined
      ? []
      : [
          [
            first.inference.substituted(slot.type),
            second.inference.substituted(other.type),
          ] as const,
        ];
  });
  const { fitting } = checker;
  return (
    pairs.length > 0 &&
    pairs.every(([narrow, wide]) => fitOf(narrow, wide, fitting) !== undefined) &&
    !pairs.every(([narrow, wide]) => fitOf(wide, narrow, fitting) !== undefined)
  );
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

/**
 * Why `application` takes an argument it fits only as a relation not yet decided: one not fitting
 * its parameter as the other arguments instantiate it, which, where they leave a type parameter
 * unknown, holds it, so a meet over it takes nothing (§4.2). Undefined where each fits.
 */
function unsettledMisfit(
  checker: Pick<CheckerContext, 'fitOf'>,
  { inference, slots, waiting }: Application,
  callArguments: readonly CallArgument[],
): Inapplicability | undefined {
  const misfits = [...waiting].flatMap((index) => {
    const given = callArguments[index]?.type;
    // What the scope still infers is what its bounds tell so far, as `reshapesArguments` reads it.
    const type = given === undefined ? undefined : inference.tentativeIn(given);
    const slot = slots.get(index);
    if (type === undefined || slot === undefined) {
      return [];
    }
    const expected = inference.substituted(slot.type);
    return checker.fitOf(type, expected) === undefined ? [{ index, expected }] : [];
  });
  return misfits.length === 0 ? undefined : { kind: 'arguments', misfits };
}
