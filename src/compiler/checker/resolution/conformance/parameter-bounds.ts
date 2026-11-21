/**
 * A type argument judged against every bound on its type parameter (§8.1), in one place for each
 * place one is given: a call's instantiation (conformance.ts), a written type's noted check
 * (constructs/declarations/type-parameters.ts) and a receiver probe (choosing/receivers.ts).
 *
 * - Its member union first, then its struct constraints, then its trait constraints, whose
 *   witnesses an instantiation calls. The first unmet ends it, so an argument is reported once.
 * - The goals are the asker's (`ArgumentGoals`): the program's root goals, or a witness search's,
 *   which also says what an unmet bound with no witness fails as.
 * - A probe whose inference left parameters open judges only a parameter whose bounds mention none
 *   of them (`boundParameters`); the call's own instantiation judges the rest once they are given.
 * - A trait bound gives a member parameter none of its trait's requirements mentions a union of
 *   members too, meaning any of them (proposal 21 Rule 14.2): no call through the trait reads which
 *   member it is, so `DataKind<"live" | "simple">` bounds a kind to either. Each member is judged
 *   as the one member it may be (`givenMembers`). One a requirement mentions takes one member, or a
 *   call through the trait would have no one type.
 */

import {
  type GenericDeclaration,
  type TraitDeclaration,
  type TypeParameter,
  typeParametersOf,
} from '../../../syntax/declarations/index.ts';
import type { CheckerContext } from '../../contexts/context.ts';
import type { UseSite } from '../../contexts/use-site.ts';
import type { ResolvedCall } from '../../surface/resolved-call.ts';
import { standsForMember } from '../../types/fitting/member-arguments.ts';
import {
  parametersInStructConstraint,
  substituteStructConstraint,
} from '../../types/parts/struct-constraint.ts';
import {
  type Substitution,
  substitute,
  substituteConstraint,
} from '../../types/parts/substitution.ts';
import { openKeysIn } from '../../types/parts/type-parts.ts';
import {
  declaredFieldType,
  requiredAssociatedTypes,
  requiredFields,
  requiredFunctions,
  requirementType,
} from '../../types/traits/constraints.ts';
import { type Constraint, membersOf, type OpenKey, type Type } from '../../types/type/index.ts';
import type { StructConstraintModel } from '../../types/type/struct-constraint-model.ts';
import type { ArgumentGoals } from './root-goals.ts';
import { type Failure, isFailure } from './witness-outcomes.ts';

/** What bounds a type parameter (§8.1), read with the arguments given its other parameters. */
export interface ParameterBounds {
  readonly parameter: TypeParameter;
  readonly memberOf: Type | undefined;
  readonly structs: readonly StructConstraintModel[];
  readonly traits: readonly Constraint[];
}

/** `parameter`'s bounds, with `substitution` applied. */
export function parameterBounds(
  checker: CheckerContext,
  parameter: TypeParameter,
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
export function boundParameters({
  memberOf,
  structs,
  traits,
}: Omit<ParameterBounds, 'parameter'>): readonly OpenKey[] {
  return [
    ...(memberOf === undefined ? [] : openKeysIn(memberOf)),
    ...structs.flatMap(parametersInStructConstraint),
    ...traits.flatMap((trait) => trait.arguments.flatMap(openKeysIn)),
  ];
}

/**
 * The witnesses `argument`, given for the parameter `bounds` bound, has for each of their traits
 * once it meets their member union and struct constraints, asked of `goals`; the failure of the
 * first it doesn't.
 */
export function boundWitnesses(
  site: UseSite,
  argument: Type,
  { parameter, memberOf, structs, traits }: ParameterBounds,
  goals: ArgumentGoals,
): readonly (readonly ResolvedCall[])[] | Failure {
  if (
    !(
      standsForMember(site, parameter, argument, memberOf) &&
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
  parameter: TypeParameter,
  argument: Type,
): readonly Type[] {
  const takesUnion =
    declaration.kind === 'TraitDeclaration' &&
    parameter.memberOf !== undefined &&
    !requirementsMention(checker, declaration, parameter);
  return takesUnion ? membersOf(argument) : [argument];
}

/** Whether a requirement of `trait`, a function, a field or an associated type, mentions `key`. */
function requirementsMention(
  checker: CheckerContext,
  trait: TraitDeclaration,
  key: TypeParameter,
): boolean {
  const functions = requiredFunctions(trait).flatMap((required) => [
    ...openKeysIn(requirementType(checker, required)),
    ...typeParametersOf(required.typeParameters).flatMap((own) =>
      boundParameters(parameterBounds(checker, own, new Map())),
    ),
  ]);
  const fields = requiredFields(trait).flatMap((field) =>
    openKeysIn(declaredFieldType(checker, trait, field)),
  );
  const associated = requiredAssociatedTypes(trait).flatMap((requirement) =>
    boundParameters(checker.associatedBoundsOf(requirement)),
  );
  return [...functions, ...fields, ...associated].includes(key);
}
