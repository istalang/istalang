/**
 * The instantiation of a trait a type meets where an `any` type's trait bound asks for another
 * (§8.3): a value of `IntSource`, which meets `Source<Int>`, goes into an `any(Source<Int?>)` as
 * itself, called through `Source<Int>`'s witnesses, each call converting what it gives and takes
 * (lowering/synthesized/trait-objects.ts).
 *
 * - A type meeting the trait bound itself meets it so: a type meets a trait with the same functions
 *   wherever it is met (coherence), whatever converts around it.
 * - Else instantiations it may meet are proposed, and each must then be met as any trait bound is
 *   (../conformance.ts), which has the last word: those it meets by what it is
 *   (types/traits/conditions/known.ts: an `any` type's, a type parameter's, a computed type's),
 *   and those its witness candidates make. A candidate is matched against each requirement as a
 *   witness is chosen (../witnesses/declared-witness.ts), a by-value literal as its base and its
 *   trailing parameters left to their defaults; the trait's invariant parameters, its receiver's
 *   type among them (`C = Self`), are the trait bound's own, and one a generic candidate leaves to
 *   its own type parameters is left open by it. Every combination agreeing across the requirements
 *   and required fields, a parameter none finds taken from the trait bound, is proposed.
 * - Of those that fit the trait bound as the trait's variance says (types/variance/variance.ts),
 *   the closest is the one: the one every other fits. Several, none closer, are refused at a
 *   conversion showing them, as converting into several members of a union is (§4.2). Where none
 *   can be seen, a value an `any` type took from another, the first proposed stands, its functions
 *   declared first, as C# picks among interfaces a class implements.
 * - With no trait bound sought, each of the trait's parameters is found as a varying one is, and a
 *   call through `any` passes nothing where it mentions one: what a type may meet whatever it is
 *   converted into, which inference relates through. A type holding type parameters, inference's
 *   variables among them, can't be asked whether it meets one until they are known, so what its
 *   witnesses' signatures propose stands; a nominal one's are its declaration's own instance's,
 *   the receiver binding exactly (§8.2), so one search per declaration serves them all.
 * - A parameter no witness binds, one generic in it (`fn draw<E>(self: Stat) -> Array<E>`), is
 *   met at every type there (`everyArgument`), which relating binds nothing through (§8.1): a type
 *   holding no type parameter is asked whether it meets the trait at the trait's own parameter
 *   there, which stands for each, so a witness parameter with bounds proposes nothing; one holding
 *   type parameters isn't asked, as no proposal of it is, its meeting judged once they are known.
 */

import { distinctItems } from '../../../../../foundation/structures/equality.ts';
import { unreachable } from '../../../../../foundation/structures/unreachable.ts';
import { typeParametersOf } from '../../../../syntax/declarations/binders.ts';
import type { CheckerContext } from '../../../contexts/context.ts';
import { searchSite } from '../../../contexts/use-site.ts';
import { traitBoundFits } from '../../../types/fitting/fit/index.ts';
import {
  type EveryArgument,
  type MetInstantiation,
  type ProposedArgument,
  type ProposedInstantiation,
  type ProposedTraitBound,
  proposedAt,
  sameProposedInstantiation,
} from '../../../types/fitting/met-instantiation.ts';
import {
  type Substitution,
  substitute,
  substituteTraitBoundBy,
  substitutionFor,
} from '../../../types/parts/substitution.ts';
import { openKeysIn } from '../../../types/parts/type-parts.ts';
import { traitBoundText, typeText } from '../../../types/text/type-text.ts';
import { knownTraitsOf } from '../../../types/traits/conditions/known.ts';
import { fieldOf } from '../../../types/traits/fields/field-reads.ts';
import { requiredFunctionsOf, requirementsOf } from '../../../types/traits/trait-record.ts';
import {
  nominalType,
  type OpenKey,
  parameterType,
  type TraitBound,
  type Type,
} from '../../../types/type/index.ts';
import { type Trait, traitParametersOf } from '../../../types/type/traits/trait.ts';
import type { TypeRules } from '../../../types/type/type-rules.ts';
import type { Variance } from '../../../types/type/variance-lattice.ts';
import { fieldGetterCandidates } from '../../choosing/candidates.ts';
import { signatureOf } from '../../choosing/choice.ts';
import { fieldGetterSignature } from '../witnesses/declared-witness.ts';
import { meetsTraitAt } from '../witnesses/root-goals.ts';
import { selfDefaultOf } from '../witnesses/self-defaults.ts';
import {
  agreed,
  type Binding,
  bindingsAmong,
  bindingsOf,
  candidateBindings,
} from './witness-bindings.ts';

/**
 * The instantiation of `traitBound`'s trait `found` meets in its place (the banner), searched: the
 * program keeps each answer (`Fitting.metInstantiation`), which every other reader asks.
 */
export function searchMetInstantiation(
  checker: CheckerContext,
  found: Type,
  traitBound: TraitBound,
): MetInstantiation {
  const fitting = fittingInstantiations(checker, found, traitBound);
  const [closest, ...others] = fitting.filter((candidate) =>
    fitting.every((other) => traitBoundFits(other, candidate, checker.fitting)),
  );
  if (closest !== undefined && others.length === 0) {
    return { kind: 'met', traitBound: closest };
  }
  return fitting.length === 0 ? { kind: 'none' } : { kind: 'several', fitting };
}

/**
 * The instantiation a value of `found`, inside an `any` type, is called through for `traitBound`:
 * `Fitting.metInstantiation`'s, or, where none is closest, the first proposed (the banner). A value
 * an `any` type took from another met that one's trait bound, which stands for this one, so one
 * fits.
 */
export function memberTraitBound(
  checker: CheckerContext,
  found: Type,
  traitBound: TraitBound,
): TraitBound {
  const met = checker.fitting.metInstantiation(found, traitBound);
  switch (met.kind) {
    case 'met':
      return met.traitBound;
    case 'several':
      return met.fitting[0] ?? unreachable('Several instantiations are some.');
    default:
      return unreachable(
        `${typeText(found)} went into an any(${traitBoundText(traitBound)}) without meeting it.`,
      );
  }
}

/**
 * The instantiations `found` meets that fit `traitBound`, the trait bound itself alone when met.
 */
function fittingInstantiations(
  checker: CheckerContext,
  found: Type,
  traitBound: TraitBound,
): readonly TraitBound[] {
  const site = searchSite(checker);
  if (meetsTraitAt(site, found, traitBound)) {
    return [traitBound];
  }
  const variances = checker.fitting.varianceOf(traitBound.trait);
  if (variances.every((each) => each === 'invariant')) {
    return [];
  }
  const sought = { trait: traitBound.trait, arguments: traitBound.arguments, variances, free: [] };
  return proposedFor(checker, found, sought).flatMap(({ traitBound: proposed }) => {
    const each = proposedAt(proposed, traitBound);
    return traitBoundFits(each, traitBound, checker.fitting) && meetsTraitAt(site, found, each)
      ? [each]
      : [];
  });
}

/**
 * The instantiations of a trait a value of `found` may meet, each of its parameters found by what
 * the type is or by its witnesses' signatures, none sought (the banner): what inference relates a
 * value through where an `any` type is expected (types/inference/system/relating/relate.ts), each
 * type's answer kept (`kept`). Of a nominal type holding type parameters, inference's variables
 * among them, those its declaration's own instance is proposed, its type arguments put in: whether
 * it meets one is judged once they are known, a witness's own trait bounds and the instantiation it
 * is declared for among what decides it.
 */
export function proposedInstantiations(
  checker: CheckerContext,
  found: Type,
  kept: (type: Type) => readonly ProposedInstantiation[],
): readonly ProposedInstantiation[] {
  if (found.kind !== 'nominal' || openKeysIn(found).length === 0) {
    return kept(found);
  }
  const { typeParameters } = found.entity.declaration;
  const own = nominalType(found.entity, typeParametersOf(typeParameters).map(parameterType));
  const given = substitutionFor(typeParameters, found.arguments);
  const rules = checker.typeRules;
  return kept(own).map((proposed) => substituteProposed(proposed, given, rules));
}

/**
 * The instantiations of `trait` that `found` itself may meet, none sought
 * (`proposedInstantiations`): those it meets when it holds no type parameter, else every one
 * proposed.
 */
export function instantiationsOf(
  checker: CheckerContext,
  found: Type,
  trait: Trait,
): readonly ProposedInstantiation[] {
  const parameters = traitParametersOf(trait);
  const free = openKeysIn(found);
  const proposed = proposedFor(checker, found, {
    trait,
    // A parameter standing for `Self` unless written (`C = Self`) is sought as the type itself.
    arguments: parameters.map((parameter) =>
      selfDefaultOf(checker, parameter) === trait ? found : undefined,
    ),
    variances: checker.fitting.varianceOf(trait),
    free,
  });
  if (free.length > 0) {
    return proposed;
  }
  const site = searchSite(checker);
  // A position met at every type is asked at the trait's own parameter, which stands for each.
  const own = { trait, arguments: parameters.map(parameterType) };
  return proposed.filter(({ traitBound }) =>
    meetsTraitAt(site, found, proposedAt(traitBound, own)),
  );
}

/**
 * The instantiations of a trait `found` may meet, met or not, once each: those it meets by what it
 * is, then those its witness candidates make.
 */
function proposedFor(
  checker: CheckerContext,
  found: Type,
  sought: Sought,
): readonly ProposedInstantiation[] {
  const proposed = [
    ...knownTraitsOf(checker, found)
      .filter((each) => each.trait === sought.trait)
      .map((traitBound) => ({ self: found, traitBound })),
    ...instantiationsMet(checker, found, sought),
  ];
  return distinctItems(proposed, sameProposedInstantiation);
}

/**
 * A trait whose instantiations are being found, with its parameters' variances and the argument
 * sought for each, a call through `any` passing it; undefined where none is, the parameter then
 * found as a varying one is. The type's own `free` parameters may be found too, where a witness is
 * declared for one instantiation of it, which then meets the trait.
 */
interface Sought {
  readonly trait: Trait;
  readonly arguments: readonly (Type | undefined)[];
  readonly variances: readonly Variance[];
  readonly free: readonly OpenKey[];
}

/**
 * The instantiations of the trait `found`'s witness candidates make, met or not: every combination
 * of what each requirement's candidates and each required field, stored or a getter's, find,
 * agreeing. One leaving a
 * parameter neither found nor sought meets every instantiation there.
 */
function instantiationsMet(
  checker: CheckerContext,
  found: Type,
  sought: Sought,
): readonly ProposedInstantiation[] {
  const { trait, variances, free } = sought;
  const parameters = traitParametersOf(trait);
  const given = (index: number) => sought.arguments[index];
  const varies = (index: number) =>
    given(index) === undefined || (variances[index] ?? 'invariant') !== 'invariant';
  const open = parameters.filter((_, index) => varies(index));
  // `Self` the type, and the parameters given an argument there, those `include` takes.
  const givenSubstitution = (include: (index: number) => boolean): Substitution =>
    new Map<OpenKey, Type>([
      [trait, found],
      ...parameters.flatMap((parameter, index) => {
        const argument = given(index);
        return argument === undefined || !include(index) ? [] : [[parameter, argument] as const];
      }),
    ]);
  const self = givenSubstitution((index) => !varies(index));
  // Where a call through `any` is made: every parameter sought at its argument.
  const called = givenSubstitution(() => true);
  const unsought = parameters.filter((_, index) => given(index) === undefined);
  const findings = [
    ...requiredFunctionsOf(checker, trait).map((required) =>
      candidateBindings(checker, found, {
        required: signatureOf(checker, required, self),
        called: signatureOf(checker, required, called),
        open,
        unsought,
        free,
      }),
    ),
    ...requirementsOf(checker.traitRecordOf(trait), 'getter').map(({ name, result }) => {
      const declared = (substitution: Substitution) =>
        substitute(result, substitution, checker.typeRules);
      const own = fieldOf(checker, found, name);
      if (own !== undefined) {
        const pairs = [[declared(self), own.member.type] as const];
        return bindingsOf(checker, { reported: open, unknown: open }, pairs);
      }
      return bindingsAmong(checker, fieldGetterCandidates(checker, found, { trait, name }), {
        required: fieldGetterSignature(found, () => declared(self)),
        called: fieldGetterSignature(found, () => declared(called)),
        open,
        unsought,
        free,
      });
    }),
  ];
  const combined = findings.reduce<readonly Binding[]>(
    (sofar, options) =>
      sofar.flatMap((binding) => options.flatMap((option) => agreed(binding, option) ?? [])),
    [new Map()],
  );
  return combined.flatMap((binding) => proposalOf(checker, found, binding, sought));
}

/**
 * What `binding` proposes: the trait at what it found, or else was sought, met by `found` as the
 * type's own parameters it found make it; at every type where a parameter is neither, a witness
 * generic in it leaving it to whoever asks.
 */
function proposalOf(
  checker: CheckerContext,
  found: Type,
  binding: Binding,
  { trait, arguments: sought, free }: Sought,
): readonly ProposedInstantiation[] {
  const instantiated: ProposedTraitBound['arguments'] = traitParametersOf(trait).map(
    (parameter, index) => binding.get(parameter) ?? sought[index] ?? everyArgument,
  );
  const receiver = new Map(free.flatMap((key) => receiverEntry(binding, key)));
  const meeting = receiver.size === 0 ? found : substitute(found, receiver, checker.typeRules);
  return [{ self: meeting, traitBound: { trait, arguments: instantiated } }];
}

/** What `binding` found the type's own parameter `key` to be, as an entry; none if nothing. */
function receiverEntry(binding: Binding, key: OpenKey): readonly (readonly [OpenKey, Type])[] {
  const type = binding.get(key);
  return type === undefined ? [] : [[key, type]];
}

/** The one argument proposed at every type (`EveryArgument`). */
const everyArgument: EveryArgument = { kind: 'every' };

/** `proposed` with `substitution` applied to each type it proposes; every type stays every type. */
function substituteProposed(
  proposed: ProposedInstantiation,
  substitution: Substitution,
  rules: TypeRules,
): ProposedInstantiation {
  return {
    self: substitute(proposed.self, substitution, rules),
    traitBound: substituteTraitBoundBy(
      proposed.traitBound,
      substitution,
      rules,
      (substituted, argument: ProposedArgument) =>
        argument.kind === 'every' ? argument : substituted(argument),
    ),
  };
}
