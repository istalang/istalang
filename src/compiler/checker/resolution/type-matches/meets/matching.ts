/**
 * What one `meets` question (./index.ts) carries while it judges its relations: the variables it
 * finds and what each is bound to so far, how traits are met, and the recursive types being
 * related. Shared by the relations (./relations.ts) and shapes (./shapes.ts), so each binds a
 * variable one way.
 *
 * - A variable binds the part standing where it is written; standing again, it must be that part.
 * - A failed try binds nothing (`tried`): what it bound is undone, so probing a union's members or
 *   an alternative leaves no state behind.
 */

import type { CheckerContext } from '../../../contexts/context.ts';
import { sameNormalForm } from '../../../types/identity/identity.ts';
import type { UnfoldingPairs } from '../../../types/identity/unfolding-pairs.ts';
import { isKnown } from '../../../types/parts/knowing.ts';
import { openKeysIn } from '../../../types/parts/type-parts.ts';
import type { Meets } from '../../../types/traits/conditions/shortfalls.ts';
import {
  type Answer,
  mustHold,
  noAnswer,
  pendingAnswer,
  yesAnswer,
} from '../../../types/type/answers.ts';
import type { OpenKey, Type } from '../../../types/type/index.ts';

/** A question's variables, and what they have bound so far. */
export interface Matching {
  readonly checker: CheckerContext;
  readonly variables: ReadonlySet<OpenKey>;
  readonly bound: Map<OpenKey, Type>;
  readonly meets: Meets;
  /** The pairs of types holding recursion being related, which hold when met again. */
  readonly unfolding: UnfoldingPairs;
}

/** What `attempt` gives, what it bound undone unless it holds: a failed try binds nothing. */
export function tried(matching: Matching, attempt: () => Answer): Answer {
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
