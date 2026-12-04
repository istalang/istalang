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

import {
  type GenericDeclaration,
  type TypeBinder,
  typeParametersOf,
} from '../../../syntax/declarations/binders.ts';
import type { TraitDeclaration } from '../../../syntax/declarations/type-declarations.ts';
import type { CheckerContext } from '../../contexts/context.ts';
import { meetingEveryBoundAt, searchSite } from '../../contexts/use-site.ts';
import type { Witness } from '../../surface/calls/resolved-call.ts';
import {
  conditionOf,
  conjunctionParts,
  substituteCondition,
} from '../../types/conditions/condition/index.ts';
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
import { meets, shortfallOf } from '../../types/traits/conditions/meets/index.ts';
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
 * alternative it meets, asked of `goals`; else the failure it fails as, reported at their site.
 * All but its traits is judged reporting nothing (`meets`), a member union it lacks then reported
 * by its own message and any other part by its words; its traits are its witnesses, each found
 * once by the goals' search, which reports one it lacks.
 */
export function argumentWitnesses(
  argument: Type,
  { parameter, condition }: ParameterBounds,
  goals: ArgumentGoals,
): readonly (readonly Witness[])[] | Failure {
  const { site } = goals;
  const asked = askedOf(argument, condition, goals);
  const rules = site.checker.typeRules;
  const [alternative] = asked.alternatives;
  const parts = alternative === undefined ? [] : conjunctionParts(alternative);
  const untraited = conditionOf(
    parts.filter((part) => part.kind !== 'trait'),
    rules,
  );
  const shortfall = shortfallOf(
    argument,
    asked.alternatives.length === 1 ? untraited : asked,
    goals.asking,
  );
  if (shortfall?.kind === 'notOneMember') {
    reportNotOneMember(site, parameter, argument, shortfall.union);
    return goals.unmet();
  }
  if (shortfall !== undefined) {
    const text = (hidden: (bound: TraitBound) => boolean) => conditionText(asked, hidden);
    reportUnmetCondition(site, { argument, shortfall, asked: text }, goals.asking);
    return goals.unmet();
  }
  // Its witnesses are the program's root goals or the search's, each found once.
  const witnesses: (readonly Witness[])[] = [];
  for (const trait of guaranteedBy(asked).traits) {
    const found = goals.witnesses(argument, trait);
    if (isFailure(found)) {
      return found;
    }
    witnesses.push(found);
  }
  return witnesses;
}

/**
 * What `argument` is held to of `condition`: the alternative it meets, probed reporting nothing,
 * else the whole; only the traits where its site takes it as meeting every bound, whose
 * requirements give their witnesses.
 */
function askedOf(argument: Type, condition: Condition, goals: ArgumentGoals): Condition {
  const rules = goals.site.checker.typeRules;
  if (meetingEveryBoundAt(goals.site, argument) !== undefined) {
    const { traits } = guaranteedBy(condition);
    return conditionOf(
      traits.map((bound) => ({ kind: 'trait', bound })),
      rules,
    );
  }
  if (condition.alternatives.length < 2) {
    return condition;
  }
  const alternatives = condition.alternatives.map((alternative) =>
    conditionOf(conjunctionParts(alternative), rules),
  );
  return (
    alternatives.find((alternative) => meets(argument, alternative, goals.asking).kind === 'yes') ??
    condition
  );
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
