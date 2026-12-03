/**
 * A type argument judged against every bound on its type parameter (§8.1), in one place for each
 * place one is given: a call's instantiation (conformance.ts), a written type's noted check
 * (constructs/declarations/type-parameters/index.ts), and probes of what an inference found
 * (`foundMeetBounds`): a receiver's (choosing/members/receivers.ts) and a candidate's ranked as
 * declared (choosing/choice.ts).
 *
 * - Its member union first, then its struct constraints, then its trait constraints, whose
 *   witnesses an instantiation calls. The first unmet ends it, so an argument is reported once.
 * - The goals are the asker's (`ArgumentGoals`): the program's root goals, or a witness search's,
 *   which also says what an unmet bound with no witness fails as. A witness search's probe of its
 *   candidates' bounds asks its own (conformance.ts `candidateBoundGoals`).
 * - A probe whose inference left parameters open judges only a parameter whose bounds mention none
 *   of them (`boundParameters`); the call's own instantiation judges the rest once they are given.
 * - A trait bound gives a member parameter none of its trait's requirements mentions a union of
 *   members too, meaning any of them (proposal 21 Rule 14.2): no call through the trait reads which
 *   member it is, so `DataKind<"live" | "simple">` bounds a kind to either. Each member is judged
 *   as the one member it may be (`givenMembers`). One a requirement mentions takes one member, or a
 *   call through the trait would have no one type.
 */

import type { GenericDeclaration, TypeBinder } from '../../../syntax/declarations/binders.ts';
import type { TraitDeclaration } from '../../../syntax/declarations/type-declarations.ts';
import type { CheckerContext } from '../../contexts/context.ts';
import { searchSite } from '../../contexts/use-site.ts';
import type { ResolvedCall } from '../../surface/calls/resolved-call.ts';
import { standsForMember } from '../../types/fitting/member-arguments.ts';
import type { Inference } from '../../types/inference/infer.ts';
import { mentionsAnyVariable } from '../../types/inference/variables.ts';
import { substituteStructConstraint } from '../../types/parts/struct-constraint.ts';
import {
  type Substitution,
  substitute,
  substituteConstraint,
} from '../../types/parts/substitution.ts';
import { openKeysIn } from '../../types/parts/type-parts.ts';
import { requirementParts } from '../../types/traits/constraints/required-members.ts';
import {
  type StructConstraintModel,
  typesNamedBy,
} from '../../types/type/fields/struct-constraint-model.ts';
import { membersOf, type OpenKey, type TraitBound, type Type } from '../../types/type/index.ts';
import { writtenMemberOf } from '../../types/written/written-conditions.ts';
import { type ArgumentGoals, rootGoalsAt } from './witnesses/root-goals.ts';
import { type Failure, isFailure } from './witnesses/witness-outcomes.ts';

/** What bounds a type parameter (§8.1), read with the arguments given its other parameters. */
export interface ParameterBounds {
  readonly parameter: TypeBinder;
  readonly memberOf: Type | undefined;
  readonly structs: readonly StructConstraintModel[];
  readonly traits: readonly TraitBound[];
}

/** `parameter`'s bounds, with `substitution` applied. */
export function parameterBounds(
  checker: CheckerContext,
  parameter: TypeBinder,
  substitution: Substitution,
): ParameterBounds {
  const rules = checker.typeRules;
  const memberOf = checker.memberUnionOf(parameter);
  return {
    parameter,
    memberOf: memberOf === undefined ? undefined : substitute(memberOf, substitution, rules),
    structs: checker
      .structConstraintsOf(parameter)
      .map((model) => substituteStructConstraint(model, substitution, rules)),
    traits: checker
      .constraintsOf(parameter)
      .map((constraint) => substituteConstraint(constraint, substitution, rules)),
  };
}

/** The type parameters `bounds` mention, a type parameter's or an associated type's. */
function boundParameters(bounds: Omit<ParameterBounds, 'parameter'>): readonly OpenKey[] {
  return typesNamedBy(bounds).flatMap(openKeysIn);
}

/**
 * The witnesses `argument`, given for the parameter `bounds` bound, has for each of their traits
 * once it meets their member union and struct constraints, asked of `goals`; the failure of the
 * first it doesn't.
 */
export function boundWitnesses(
  argument: Type,
  { parameter, memberOf, structs, traits }: ParameterBounds,
  goals: ArgumentGoals,
): readonly (readonly ResolvedCall[])[] | Failure {
  if (
    !(
      standsForMember(goals.site, parameter, argument, memberOf) &&
      structs.every((model) => goals.structMet(argument, model))
    )
  ) {
    return goals.unmet();
  }
  const met: (readonly ResolvedCall[])[] = [];
  for (const trait of traits) {
    const witnesses = goals.witnesses(argument, trait);
    if (isFailure(witnesses)) {
      return witnesses;
    }
    met.push(witnesses);
  }
  return met;
}

/**
 * What `argument`, given `parameter` of `declaration`, stands for, each judged against its bounds:
 * each member of a union a trait's member parameter none of its requirements mentions takes, else
 * `argument` itself.
 */
export function givenMembers(
  checker: CheckerContext,
  declaration: GenericDeclaration,
  parameter: TypeBinder,
  argument: Type,
): readonly Type[] {
  const takesUnion =
    declaration.kind === 'TraitDeclaration' &&
    writtenMemberOf(parameter) !== undefined &&
    !requirementsMention(checker, declaration, parameter);
  return takesUnion ? membersOf(argument) : [argument];
}

/** Whether a requirement of `trait`, a function, a field or an associated type, mentions `key`. */
function requirementsMention(
  checker: CheckerContext,
  trait: TraitDeclaration,
  key: TypeBinder,
): boolean {
  const { functions, fields, associated } = requirementParts(checker, trait);
  return [
    ...functions.flatMap(({ type, ownBounds }) => [
      ...openKeysIn(type),
      ...ownBounds.flatMap(boundParameters),
    ]),
    ...fields.flatMap(openKeysIn),
    ...associated.flatMap(boundParameters),
  ].includes(key);
}

/**
 * Whether the type parameters `inference` found meet their bounds, asked of `goals`, by default the
 * root goals. Each is judged as the call settles it so far; a parameter still open, settling to a
 * type still holding a variable, or whose bounds mention one, waits for the arguments that decide
 * it.
 */
export function foundMeetBounds(
  checker: CheckerContext,
  parameters: readonly TypeBinder[],
  inference: Inference,
  goals: ArgumentGoals = rootGoalsAt(searchSite(checker)),
): boolean {
  const substitution = inference.substitution();
  const isOpen = (parameter: OpenKey) =>
    inference.isUnknown(parameter) && inference.boundOf(parameter) === undefined;
  return parameters.every((parameter) => {
    // As the call settles it so far, as a `struct{…}` it decides; one still open waits.
    const bound = inference.boundOf(parameter);
    const found = bound === undefined ? undefined : inference.tentativeIn(bound);
    if (found === undefined || mentionsAnyVariable(found)) {
      return true;
    }
    const bounds = parameterBounds(checker, parameter, substitution);
    return boundParameters(bounds).some(isOpen) || !isFailure(boundWitnesses(found, bounds, goals));
  });
}
