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
 */

import { sameNormalForm } from '../../../identity/identity.ts';
import type { UnfoldingPairs } from '../../../identity/unfolding-pairs.ts';
import { isKnown } from '../../../parts/knowing.ts';
import { openKeysIn } from '../../../parts/type-parts.ts';
import {
  type Answer,
  mustHold,
  type NoAnswer,
  type NotYet,
  noAnswer,
  pendingAnswer,
  type YesAnswer,
  yesAnswer,
} from '../../../type/answers.ts';
import type { Shortfall } from '../../../type/conditions.ts';
import type { OpenKey, Type } from '../../../type/index.ts';
import type { Asking } from './asking.ts';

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
    if (judged.kind === 'notYet' && open?.kind !== 'notYet') {
      open = judged;
    }
  }
  return open ?? yesAnswer;
}

/** What `attempt` gives, what it bound undone unless it holds: a failed try binds nothing. */
export function tried<Outcome extends Answer>(matching: Matching, attempt: () => Outcome): Outcome {
  const before = new Map(matching.bound);
  const outcome = attempt();
  if (!mustHold(outcome, 'fails')) {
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
