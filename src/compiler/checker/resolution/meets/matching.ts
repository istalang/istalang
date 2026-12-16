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

import type { Asking } from '../../contexts/goals.ts';
import { variablesOf } from '../../types/conditions/condition/index.ts';
import { conditionsWithin } from '../../types/conditions/reading/entry-rows.ts';
import { typesNamedBy } from '../../types/conditions/reading/named-types.ts';
import { sameNormalForm } from '../../types/identity/identity.ts';
import { UnfoldingPairs } from '../../types/identity/unfolding-pairs.ts';
import { isKnown } from '../../types/parts/knowing.ts';
import { mentionsAnyOf, openKeysIn } from '../../types/parts/type-parts.ts';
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
import { errorType } from '../../types/type/primitives.ts';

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
  | Lacking
  | (NotYet & { readonly shortfall?: Shortfall | undefined });

/** A part's answer that the subject doesn't hold, with what it lacks. */
type Lacking = NoAnswer & { readonly shortfall: Shortfall };

/** The answer that the subject doesn't hold, lacking `shortfall`. */
export function lacking(shortfall: Shortfall): Lacking {
  return { ...noAnswer, shortfall };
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
  return mentionsAnyOf(type, matching.variables);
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

/**
 * Each of the question's variables an error took the place of bound to the error type where
 * nothing bound it: the error, reported where it was made, stands for what would have bound them
 * (./index.ts `Unbound`). They are `variables`, and those `patterns` mention or `conditions` find.
 */
export function bindToError(
  matching: Matching,
  took: {
    readonly variables?: readonly OpenKey[];
    readonly patterns?: readonly Type[];
    readonly conditions?: readonly Condition[];
  },
): void {
  const { variables = [], patterns = [], conditions = [] } = took;
  const named = [...patterns, ...conditions.flatMap(typesNamedBy)]
    .flatMap(openKeysIn)
    .filter((key) => matching.variables.has(key));
  for (const variable of [...variables, ...named, ...conditions.flatMap(allVariablesOf)]) {
    if (!matching.bound.has(variable)) {
      matching.bound.set(variable, errorType);
    }
  }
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
  return conditionsWithin(condition).flatMap((each) =>
    variablesOf(each).map(({ variable }) => variable),
  );
}
