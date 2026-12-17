/**
 * A type argument judged against every bound on its type parameter (§8.1), in one place for each
 * place one is given: a call's instantiation (conformance.ts), a written type's noted check
 * (constructs/declarations/noted-checks/index.ts), and probes of what an inference found
 * (choosing/found-bounds.ts). Its core, a type judged against a condition no parameter states
 * (`conditionWitnesses`), is also an `implements` clause's check (§8.2).
 *
 * - A mark parameter's argument first: a mark holds one kind at most (proposal 23, Rule 3), so one
 *   holding both, written or inferred, is refused here, every instantiation judged as one. Then
 *   its member union, its shape and its traits, whose witnesses an instantiation calls. The first
 *   unmet ends it, so an argument is reported once; one falling short at a type built of the error
 *   type, never: its error was reported where it was made, and the judge makes one thing of it
 *   (../meets/index.ts `Unbound`).
 * - The goals are the asker's (`ArgumentGoals`): the program's root goals, or a witness search's,
 *   which also says what an unmet bound with no witness fails as. A witness search's probe of its
 *   candidates' bounds asks its own (conformance.ts `candidateBoundGoals`).
 */

import { unreachable } from '../../../../foundation/structures/unreachable.ts';
import type { TypeBinder } from '../../../syntax/declarations/binders.ts';
import type { CheckerContext } from '../../contexts/context.ts';
import { type Failure, isFailure } from '../../contexts/goals.ts';
import { meetingEveryBoundAt } from '../../contexts/use-site.ts';
import { checkerDiagnostics } from '../../diagnostics/index.ts';
import type { Witness } from '../../surface/calls/resolved-call.ts';
import { meetOf } from '../../types/algebra/index.ts';
import { isEmpty } from '../../types/algebra/questions.ts';
import { substituteCondition } from '../../types/conditions/condition/index.ts';
import { distributedOf } from '../../types/conditions/reading/distributed.ts';
import { guaranteedBy, holdingTypeOf } from '../../types/conditions/reading/guarantees.ts';
import { openTypeBoundOf } from '../../types/conditions/reading/open-bounds.ts';
import { reportNotOneMember } from '../../types/fitting/member-arguments.ts';
import { holdsBothKinds, isMarkParameter } from '../../types/marks/marks.ts';
import { type Substitution, traitBoundOn } from '../../types/parts/substitution.ts';
import { conditionText } from '../../types/text/condition-text.ts';
import { typeText } from '../../types/text/type-text.ts';
import { budgetReadingOf, mustHold } from '../../types/type/answers.ts';
import type { Condition } from '../../types/type/conditions/conditions.ts';
import type { Type } from '../../types/type/index.ts';
import { meets } from '../meets/index.ts';
import { fallsShortAtError } from './shortfalls/standing.ts';
import { shortfallText, shortfallWording } from './shortfalls/wording.ts';
import type { ArgumentGoals } from './witnesses/root-goals.ts';
import { endlessIn } from './witnesses/witness-outcomes.ts';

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

/**
 * The witnesses `argument`, given for the parameter `bounds` bound, has for each trait of the
 * alternative it meets (`conditionWitnesses`); a mark parameter's argument holding both kinds, or
 * one lacking its member union, is reported by the parameter.
 */
export function argumentWitnesses(
  argument: Type,
  { parameter, condition }: ParameterBounds,
  goals: ArgumentGoals,
): readonly (readonly Witness[])[] | Failure {
  const { site } = goals;
  if (isMarkParameter(site.checker, parameter) && holdsBothKinds(argument)) {
    site.report((at) => checkerDiagnostics.holdsBothKinds(at, typeText(argument)));
    return 'failed';
  }
  return conditionWitnesses(argument, condition, goals, (union) =>
    reportNotOneMember(site, parameter, argument, union),
  );
}

/** Reports a judged type that isn't one member of the union its condition says, in its asker's words. */
export type NotOneMemberReport = (union: Type) => void;

/**
 * The witnesses `argument` has for each trait of the alternative of `condition` it meets, judged by
 * `meets` through `goals`; else the failure it fails as, reported at their site: a member union it
 * lacks by `notOneMember`, a trait by the goals' search, any other part by its words. A `notYet` is
 * a no: a bound judged here must be known to hold.
 */
export function conditionWitnesses(
  argument: Type,
  condition: Condition,
  goals: ArgumentGoals,
  notOneMember: NotOneMemberReport,
): readonly (readonly Witness[])[] | Failure {
  const { site } = goals;
  if (meetingEveryBoundAt(site, argument) !== undefined) {
    return everyBoundWitnesses(argument, condition, goals);
  }
  const met = meets(argument, condition, goals.asking);
  if (met.kind === 'yes') {
    return met.witnesses;
  }
  const shortfall = met.shortfall ?? unreachable('A bound names no variable.');
  // An argument falling short at a type built of the error type, itself or a part of it as a
  // declared struct's field, falls short as that error made it, reported where it was made: one
  // more diagnostic would spell the error `?`, so it fails unreported (`Pair<Nope, String>` for
  // `Pair<_, Int>`, a field `tag: Nope` for `{ tag: _ }`).
  if (fallsShortAtError(argument, shortfall)) {
    return 'failed';
  }
  switch (shortfall.kind) {
    case 'notOneMember':
      notOneMember(shortfall.union);
      return 'failed';
    case 'unmetTrait': {
      // The goals' search, asked again, reports it by the trait's message. The judge searched a
      // level deeper, so near the depth bound the two can disagree: an answer depending on how
      // deep it was searched is endless.
      const { type, bound } = shortfall;
      const found = goals.witnesses(type, traitBoundOn(bound, type, site.checker.typeRules));
      return isFailure(found) ? found : goals.endless({ kind: 'endless', type, bound });
    }
    default: {
      const endless = endlessIn(shortfall);
      if (endless !== undefined) {
        return goals.endless(endless);
      }
      const wording = shortfallWording(site.checker, argument);
      const lacking = shortfallText(shortfall, wording, argument);
      const asked = conditionText(condition, wording);
      site.report((at) =>
        checkerDiagnostics.unmetCondition(at, lacking, typeText(argument), asked),
      );
      return 'failed';
    }
  }
}

/**
 * The witnesses of `argument`, a type parameter taken as meeting every bound, for `condition`: those
 * its traits' requirements give, where it shares some type with the condition.
 */
function everyBoundWitnesses(
  argument: Type,
  condition: Condition,
  goals: ArgumentGoals,
): readonly (readonly Witness[])[] | Failure {
  if (!sharesSomeType(goals.site.checker, argument, condition)) {
    return 'failed';
  }
  const witnesses: (readonly Witness[])[] = [];
  for (const trait of guaranteedBy(condition).traits) {
    const found = goals.witnesses(argument, trait);
    if (isFailure(found)) {
      return found;
    }
    witnesses.push(found);
  }
  return witnesses;
}

/**
 * Whether some type besides `Never` is within both the type `parameter`'s relations hold it below
 * and some alternative of `condition`: a type parameter taken as meeting every bound stands for one
 * type both take, so `T: Int` never stands for a `U: String` (§6.3). Relations alone decide
 * (proposal 22, Rule 6), never traits a type may yet meet, so either side tried answers alike.
 */
function sharesSomeType(checker: CheckerContext, parameter: Type, condition: Condition): boolean {
  const rules = checker.fitting;
  const own = openTypeBoundOf(parameter, rules);
  return distributedOf(condition).some((alternative) => {
    const asked = holdingTypeOf(alternative);
    return (
      own === undefined ||
      asked === undefined ||
      !mustHold(isEmpty(meetOf(own, asked, rules), rules), budgetReadingOf(rules))
    );
  });
}
