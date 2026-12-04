/**
 * What one `meets` question (./index.ts) carries while it judges a condition: the variables it
 * finds and what each is bound to so far, how traits are met, and the recursive types being
 * related. Shared by the relations (./relations.ts) and shapes (./shapes.ts), so each binds a
 * variable one way.
 *
 * - A variable binds the part standing where it is written; standing again, it must be that part.
 * - A failed try binds nothing (`tried`): what it bound is undone, so probing a union's members or
 *   an alternative leaves no state behind.
 * - A part's answer carries what the subject lacks when it doesn't hold (`Judged`), so the one
 *   judgment serves a case's yes or no and a bound's message alike.
 * - What the model can't judge alone, a trait's witnesses and the goals active on a search's stack,
 *   is the asker's (`Asking`: resolution/conformance/conformance.ts `silentAsking`, or the root
 *   goals' own), so the judge sits beneath conformance without a cycle.
 */

import type { CheckerContext } from '../../contexts/context.ts';
import type { GoalAsking } from '../../contexts/goals.ts';
import { variablesOf } from '../../types/conditions/condition/index.ts';
import { sameNormalForm } from '../../types/identity/identity.ts';
import { UnfoldingPairs } from '../../types/identity/unfolding-pairs.ts';
import { isKnown } from '../../types/parts/knowing.ts';
import { openKeysIn } from '../../types/parts/type-parts.ts';
import {
  type Answer,
  mustHold,
  type NoAnswer,
  type NotYet,
  noAnswer,
  pendingAnswer,
  type YesAnswer,
  yesAnswer,
} from '../../types/type/answers.ts';
import type { Condition } from '../../types/type/conditions/conditions.ts';
import type { Shortfall } from '../../types/type/conditions/shortfalls.ts';
import type { OpenKey, Type } from '../../types/type/index.ts';

/** A question's variables, and what they have bound so far. */
export interface Matching {
  readonly asking: Asking;
  readonly variables: ReadonlySet<OpenKey>;
  readonly bound: Map<OpenKey, Type>;
  /** The pairs of types holding recursion being related, which hold when met again. */
  readonly unfolding: UnfoldingPairs;
}

/**
 * A part's answer, with what the subject lacks when it doesn't hold: a "not yet" knows it unless a
 * variable it waits on is bound to nothing.
 */
export type Judged =
  | YesAnswer
  | (NoAnswer & { readonly shortfall: Shortfall })
  | (NotYet & { readonly shortfall?: Shortfall | undefined });

/** `answer`, lacking `shortfall` when it doesn't hold. */
export function judgedAs(answer: Answer, shortfall: () => Shortfall): Judged {
  return answer.kind === 'yes' ? answer : { ...answer, shortfall: shortfall() };
}

/** Whether every part `asks` asks holds: the first no, else the first not yet, else yes. */
export function everyJudged(asks: readonly (() => Judged)[]): Judged {
  let open: Judged | undefined;
  for (const ask of asks) {
    const judged = ask();
    if (judged.kind === 'no') {
      return judged;
    }
    if (judged.kind === 'notYet' && open === undefined) {
      open = judged;
    }
  }
  return open ?? yesAnswer;
}

/** What `attempt` gives, what it bound undone unless it holds: a failed try binds nothing. */
export function tried<Outcome extends Answer>(matching: Matching, attempt: () => Outcome): Outcome {
  return attemptedOn(matching, attempt, (outcome) => mustHold(outcome, 'fails'));
}

/** What `attempt` gives, whatever it bound undone: a probe binds nothing. */
export function probed<Outcome extends Answer>(
  matching: Matching,
  attempt: () => Outcome,
): Outcome {
  return attemptedOn(matching, attempt, () => false);
}

function attemptedOn<Outcome extends Answer>(
  matching: Matching,
  attempt: () => Outcome,
  keeps: (outcome: Outcome) => boolean,
): Outcome {
  const before = new Map(matching.bound);
  const outcome = attempt();
  if (!keeps(outcome)) {
    matching.bound.clear();
    for (const [variable, bound] of before) {
      matching.bound.set(variable, bound);
    }
  }
  return outcome;
}

/** Whether `type` is one of the question's variables, standing whole. */
export function variableOf(matching: Matching, type: Type): OpenKey | undefined {
  return type.kind === 'parameter' && matching.variables.has(type.declaration)
    ? type.declaration
    : undefined;
}

/** Whether `type` mentions one of the question's variables. */
export function mentionsVariable(matching: Matching, type: Type): boolean {
  return openKeysIn(type).some((each) => matching.variables.has(each));
}

/** `variable` taking `type` whole, or, standing again, finding the part it bound there. */
export function bindVariable(matching: Matching, variable: OpenKey, type: Type): Answer {
  const bound = matching.bound.get(variable);
  if (bound === undefined) {
    matching.bound.set(variable, type);
    return yesAnswer;
  }
  if (sameNormalForm(bound, type)) {
    return yesAnswer;
  }
  return isKnown(bound) && isKnown(type) ? noAnswer : pendingAnswer;
}

/** How a question meets traits and enters goals, in its checker (the banner). */
export interface Asking extends GoalAsking {
  readonly checker: CheckerContext;
}

/** A question of `condition` asked through `asking`, nothing bound yet. */
export function matchingOf(condition: Condition, asking: Asking): Matching {
  return {
    asking,
    variables: new Set(allVariablesOf(condition)),
    bound: new Map(),
    unfolding: new UnfoldingPairs(),
  };
}

/**
 * Every variable `condition` finds, its alternatives', its shapes' entries' and each variable's own
 * condition's: one question binds them all.
 */
function allVariablesOf(condition: Condition): readonly OpenKey[] {
  return variablesOf(condition)
    .flatMap(({ variable, condition: own }) => [variable, ...allVariablesOf(own)])
    .concat(
      condition.alternatives.flatMap(({ shape }) =>
        shape === undefined
          ? []
          : [
              ...shape.entries.map((entry) => entry.condition),
              ...(shape.others ? [shape.others] : []),
            ].flatMap(allVariablesOf),
      ),
    );
}
