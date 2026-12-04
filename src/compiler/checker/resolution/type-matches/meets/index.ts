/**
 * Whether a subject meets a condition (proposal 22 Rule 2), finding the condition's variables: a
 * type `match` case asks it of its subject (§4.6) and reads what each `infer` variable is bound to.
 *
 * - An alternative holds when its relations do, then each variable meets its own condition with
 *   what it was bound to substituted; the first alternative holding wins, what a failed one bound
 *   undone (./matching.ts `tried`).
 * - The relations binding variables are judged here: `exactly` (./relations.ts) and the shape
 *   (./shapes.ts). Every other relation, and a variable's own condition, binds nothing and is judged
 *   as any condition is (`conditionShortfall`), reporting nothing: not meeting one is a no, which is
 *   no error, or undecided while the subject isn't known.
 */

import type { CheckerContext } from '../../../contexts/context.ts';
import { searchSite } from '../../../contexts/use-site.ts';
import {
  conditionOf,
  conjunctionParts,
  substituteCondition,
} from '../../../types/conditions/condition/index.ts';
import { UnfoldingPairs } from '../../../types/identity/unfolding-pairs.ts';
import { awaitsInstantiation } from '../../../types/parts/knowing.ts';
import { conditionShortfall } from '../../../types/traits/conditions/shortfalls.ts';
import {
  type Answer,
  everyAsked,
  firstHolding,
  type NoAnswer,
  type NotYet,
  noAnswer,
  pendingAnswer,
  type YesAnswer,
  yesAnswer,
} from '../../../types/type/answers.ts';
import type { Condition, ConditionVariable, Conjunction } from '../../../types/type/conditions.ts';
import type { OpenKey, Type } from '../../../types/type/index.ts';
import { silentMeets } from '../../conformance/conformance.ts';
import { type Matching, tried } from './matching.ts';
import { relatesExactly } from './relations.ts';
import { meetsShape } from './shapes.ts';

/** Whether a subject meets a condition, and, when it does, what each of its variables is. */
export type Met = (YesAnswer & { readonly bound: ReadonlyMap<OpenKey, Type> }) | NoAnswer | NotYet;

/** Whether `subject` meets `condition`, reporting nothing, with its variables bound (the banner). */
export function meets(checker: CheckerContext, subject: Type, condition: Condition): Met {
  const matching: Matching = {
    checker,
    variables: new Set(condition.variables.map(({ variable }) => variable)),
    bound: new Map(),
    meets: silentMeets(searchSite(checker)),
    unfolding: new UnfoldingPairs(),
  };
  const { answer } = firstHolding(condition.alternatives, (alternative) =>
    tried(matching, () =>
      everyAsked([
        () => meetsConjunction(matching, alternative, subject),
        ...condition.variables.map((variable) => () => meetsOwnCondition(matching, variable)),
      ]),
    ),
  );
  return answer.kind === 'yes' ? { ...answer, bound: matching.bound } : answer;
}

/** Whether `subject` meets `conjunction`, its binding relations binding (the banner). */
function meetsConjunction(matching: Matching, conjunction: Conjunction, subject: Type): Answer {
  const { exactly, shape } = conjunction;
  const rest = conditionOf(
    conjunctionParts({ ...conjunction, exactly: undefined, shape: undefined }),
    matching.checker.typeRules,
  );
  return everyAsked([
    ...(exactly === undefined ? [] : [() => relatesExactly(matching, exactly, subject)]),
    () => judged(matching, subject, rest),
    ...(shape === undefined ? [] : [() => meetsShape(matching, shape, subject)]),
  ]);
}

/** Whether `variable`, bound to a type, meets its own condition (§4.6), as its case requires. */
function meetsOwnCondition(matching: Matching, { variable, condition }: ConditionVariable): Answer {
  const type = matching.bound.get(variable);
  if (type === undefined) {
    // Bound nothing: its pattern is undecided, which decides the question.
    return pendingAnswer;
  }
  const rules = matching.checker.typeRules;
  return judged(matching, type, substituteCondition(condition, new Map([[variable, type]]), rules));
}

/** Whether `subject` meets `condition`, which binds nothing: undecided while it isn't known. */
function judged(matching: Matching, subject: Type, condition: Condition): Answer {
  if (conditionShortfall(matching.checker, subject, condition, matching.meets) === undefined) {
    return yesAnswer;
  }
  return awaitsInstantiation(subject) ? pendingAnswer : noAnswer;
}
