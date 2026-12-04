/**
 * A type argument judged against every bound on its type parameter (§8.1), in one place for each
 * place one is given: a call's instantiation (conformance.ts), a written type's noted check
 * (constructs/declarations/type-parameters/index.ts), and probes of what an inference found
 * (`foundMeetBounds`): a receiver's (choosing/members/receivers.ts) and a candidate's ranked as
 * declared (choosing/choice.ts).
 *
 * - Its member union first, then its shape, then its traits, whose witnesses an instantiation
 *   calls. The first unmet ends it, so an argument is reported once.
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

import { unreachable } from '../../../../foundation/structures/unreachable.ts';
import {
  type GenericDeclaration,
  type TypeBinder,
  typeParametersOf,
} from '../../../syntax/declarations/binders.ts';
import type { TraitDeclaration } from '../../../syntax/declarations/type-declarations.ts';
import type { CheckerContext } from '../../contexts/context.ts';
import { meetingEveryBoundAt, searchSite } from '../../contexts/use-site.ts';
import type { Witness } from '../../surface/calls/resolved-call.ts';
import { substituteCondition } from '../../types/conditions/condition/index.ts';
import {
  guaranteedBy,
  memberUnionOf,
  typesNamedBy,
} from '../../types/conditions/reading/guarantees.ts';
import { reportNotOneMember } from '../../types/fitting/member-arguments.ts';
import type { Inference } from '../../types/inference/infer.ts';
import { mentionsAnyVariable } from '../../types/inference/variables.ts';
import type { Substitution } from '../../types/parts/substitution.ts';
import { openKeysIn } from '../../types/parts/type-parts.ts';
import { conditionText } from '../../types/text/condition-text.ts';
import { meets } from '../../types/traits/conditions/meets/index.ts';
import { requirementType } from '../../types/traits/constraints/index.ts';
import type { Condition } from '../../types/type/conditions.ts';
import { membersOf, type OpenKey, type TraitBound, type Type } from '../../types/type/index.ts';
import { reportUnmetCondition } from './shortfalls/index.ts';
import { type ArgumentGoals, rootGoalsAt } from './witnesses/root-goals.ts';
import { type Failure, isFailure } from './witnesses/witness-outcomes.ts';

/** What bounds a type parameter (§8.1), read with the arguments given its other parameters. */
export interface ParameterBounds {
  readonly parameter: TypeBinder;
  readonly condition: Condition;
}

/** `parameter`'s condition, with `substitution` applied. */
export function parameterBounds(
  checker: CheckerContext,
  parameter: TypeBinder,
  substitution: Substitution,
): ParameterBounds {
  return {
    parameter,
    condition: substituteCondition(checker.conditionOf(parameter), substitution, checker.typeRules),
  };
}

/** The type parameters `condition` mentions, a type parameter's or an associated type's. */
function boundParameters(condition: Condition): readonly OpenKey[] {
  return typesNamedBy(condition).flatMap(openKeysIn);
}

/**
 * The witnesses `argument`, given for the parameter `bounds` bound, has for each trait of the
 * alternative it meets, asked of `goals`; else the failure it fails as, reported at their site: a
 * member union it lacks by its own message, a trait by the goals' search, any other part by its
 * words. Judged by `meets` once, its traits found through the goals, so each is searched once.
 */
export function argumentWitnesses(
  argument: Type,
  { parameter, condition }: ParameterBounds,
  goals: ArgumentGoals,
): readonly (readonly Witness[])[] | Failure {
  const { site } = goals;
  if (meetingEveryBoundAt(site, argument) !== undefined) {
    // Taken as meeting every bound, it has the witnesses its traits' requirements give.
    return traitWitnesses(argument, guaranteedBy(condition).traits, goals);
  }
  const met = meets(argument, condition, goals.asking);
  if (met.kind === 'yes') {
    return traitWitnesses(argument, met.alternative.traits, goals);
  }
  const shortfall = met.shortfall ?? unreachable('A bound names no variable.');
  switch (shortfall.kind) {
    case 'notOneMember':
      reportNotOneMember(site, parameter, argument, shortfall.union);
      return goals.unmet();
    case 'unmetTrait': {
      // The goals' own search reports it, by the trait's message. Met there, the judge saw a goal
      // still running as unmet; a lone trait lack is one alternative's, whose traits it then meets.
      const found = goals.witnesses(argument, shortfall.bound);
      return isFailure(found)
        ? found
        : traitWitnesses(argument, guaranteedBy(condition).traits, goals);
    }
    default: {
      const asked = (hidden: (bound: TraitBound) => boolean) => conditionText(condition, hidden);
      reportUnmetCondition(site, { argument, shortfall, asked }, goals.asking);
      return goals.unmet();
    }
  }
}

/** The witnesses of each of `traits` on `argument`, asked of `goals`, until one fails. */
function traitWitnesses(
  argument: Type,
  traits: readonly TraitBound[],
  goals: ArgumentGoals,
): readonly (readonly Witness[])[] | Failure {
  const witnesses: (readonly Witness[])[] = [];
  for (const trait of traits) {
    const found = goals.witnesses(argument, trait);
    if (isFailure(found)) {
      return found;
    }
    witnesses.push(found);
  }
  return witnesses;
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
    memberUnionOf(checker.conditionOf(parameter)) !== undefined &&
    !requirementsMention(checker, declaration, parameter);
  return takesUnion ? membersOf(argument) : [argument];
}

/** Whether a requirement of `trait`, a function, a field or an associated type, mentions `key`. */
function requirementsMention(
  checker: CheckerContext,
  trait: TraitDeclaration,
  key: TypeBinder,
): boolean {
  return checker.traitRecordOf(trait).requirements.some((requirement) => {
    switch (requirement.kind) {
      case 'function':
        return [
          ...openKeysIn(requirementType(checker, requirement.declaration)),
          ...typeParametersOf(requirement.declaration.typeParameters).flatMap((own) =>
            boundParameters(checker.conditionOf(own)),
          ),
        ].includes(key);
      case 'getter':
        return openKeysIn(requirement.result).includes(key);
      case 'associated':
        return boundParameters(checker.conditionOf(requirement.declaration.binder)).includes(key);
      default: {
        const unhandled: never = requirement;
        return unhandled;
      }
    }
  });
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
    return (
      boundParameters(bounds.condition).some(isOpen) ||
      !isFailure(argumentWitnesses(found, bounds, goals))
    );
  });
}
