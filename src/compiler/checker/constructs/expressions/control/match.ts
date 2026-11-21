/**
 * `match` and `is` (§11.3, §11.1).
 *
 * - A `match` is an expression: its cases' bodies agree on its type, as an `if`'s branches do
 *   (constructs/expressions/control/branches.ts). Each case's pattern is checked against the
 *   subject's type, then its guard, then its body, in source order.
 * - It must be exhaustive: the cases without a guard must cover every value of the subject's type
 *   (constructs/patterns/exhaustiveness/exhaustiveness.ts). A comparison other than `==` against a
 *   literal or variant acts as a guard there (§11.3). A case no value can reach, given the cases
 *   before it, is warned of.
 * - A case whose pattern its subject's type can't hold, as a field loop's value or key in another
 *   field's pass (§11.2), never matches (`cantMatch`, §11.3): it is warned of, and its guard and body
 *   are neither checked nor lowered.
 * - `x is Pattern` is a boolean; the binder decides where its bindings are visible, and the names
 *   are declared here with their parts' types.
 */

import type { Is, Match } from '../../../../syntax/expressions/index.ts';
import { casesOf } from '../../../../syntax/expressions/readings.ts';
import { type Pattern, unparenthesizedPattern } from '../../../../syntax/patterns.ts';
import type { AnchoredSpan } from '../../../../syntax/tree/positions.ts';
import type { BodyContext } from '../../../contexts/body-context.ts';
import { checkerDiagnostics } from '../../../diagnostics/index.ts';
import { stoppedOperation } from '../../../resolution/calls/stopped-operations.ts';
import { cantMatch } from '../../../surface/checked-pattern.ts';
import { isBelow } from '../../../types/algebra/questions.ts';
import { keyOwnerOfValue, recordPatternKeys } from '../../../types/traits/struct-keys.ts';
import { isYes } from '../../../types/type/answers.ts';
import { unfolded } from '../../../types/type/computed-types.ts';
import type { Type } from '../../../types/type/index.ts';
import { boolType, neverType } from '../../../types/type/primitives.ts';
import { analyze, anyShape } from '../../patterns/exhaustiveness/exhaustiveness.ts';
import { remainingOf, type TakingCase } from '../../patterns/exhaustiveness/remaining.ts';
import { signatureOf, witnessText } from '../../patterns/exhaustiveness/shapes.ts';
import { checkPattern } from '../../patterns/matching.ts';
import { decideComparison } from '../operators/decided-conditions.ts';
import { Branches } from './branches.ts';

export function checkMatch(context: BodyContext, node: Match, expected: Type | undefined): Type {
  const subject = context.settled(node.subject);
  const branches = new Branches(context, node, expected);
  const cases: CoveringCase[] = [];
  for (const matchCase of casesOf(node)) {
    const remaining = remainingOf(context.checker, unfolded(subject), cases);
    const walked = checkPattern(context, matchCase.pattern, subject, remaining);
    const { shape, tests, surely } = walked;
    recordPatternKeys(context, matchCase.pattern, keyOwnerOfValue(context, node.subject));
    const ruledOut = cantMatch(tests);
    const { guard } = matchCase;
    if (guard !== undefined && !ruledOut) {
      context.expectSettled(guard, boolType);
    }
    if (ruledOut) {
      // A case its subject's type rules out matches no value, so it covers none.
      context.report(checkerDiagnostics.heldNoValue(matchCase.pattern.span));
      context.decisions.ruleOut(matchCase.body);
    } else {
      cases.push({
        shape: shape ?? anyShape,
        guarded: matchCase.guard !== undefined || shape === undefined,
        surely: matchCase.guard === undefined ? surely : neverType,
        at: matchCase.pattern.span,
      });
      branches.add(matchCase.body);
    }
  }
  if (subject.kind === 'error') {
    return branches.agreedType();
  }
  const stopped = stoppedOperation(context, node, [{ node: node.subject, type: subject }]);
  if (stopped !== undefined) {
    return stopped;
  }
  reportCoverage(context, node, subject, cases);
  return branches.agreedType();
}

/**
 * `x is P`: decided where the subject's type fixes it, warned of there (§11.1, proposal 21 Rule 9):
 * false where it rules the pattern out, true where the pattern surely matches all of it, unless
 * it takes anything whatever the type (`x is _`), which no type decides.
 */
export function checkIs(context: BodyContext, node: Is): Type {
  const subject = context.settled(node.subject);
  const { tests, surely } = checkPattern(context, node.pattern, subject);
  recordPatternKeys(context, node.pattern, keyOwnerOfValue(context, node.subject));
  const stopped = stoppedOperation(context, node, [{ node: node.subject, type: subject }]);
  if (stopped !== undefined) {
    return stopped;
  }
  const rules = context.checker.typeRules;
  if (cantMatch(tests)) {
    decideComparison(context, node, false);
  } else if (
    !takesAnything(context, node.pattern) &&
    isYes(isBelow(unfolded(subject), surely, rules))
  ) {
    decideComparison(context, node, true);
  }
  return boolType;
}

/** A case as exhaustiveness and later cases see it, and where its pattern is written. */
interface CoveringCase extends TakingCase {
  readonly at: AnchoredSpan;
}

function reportCoverage(
  context: BodyContext,
  node: Match,
  subject: Type,
  cases: readonly CoveringCase[],
): void {
  const { checker } = context;
  const { missing, unreachable } = analyze(signatureOf(checker), subject, cases);
  if (missing.length > 0) {
    const text = missing.map((shape) => witnessText(checker, shape, subject)).join(', ');
    context.report(checkerDiagnostics.nonExhaustiveMatch(node.subject.span, text));
  }
  for (const index of unreachable) {
    const at = cases[index]?.at;
    if (at !== undefined) {
      context.report(checkerDiagnostics.unreachableCase(at));
    }
  }
}

/** Whether `pattern` takes any value of any type: `_`, or a name it binds, maybe through `as`. */
function takesAnything(context: BodyContext, pattern: Pattern): boolean {
  const node = unparenthesizedPattern(pattern);
  switch (node.kind) {
    case 'WildcardPattern':
      return true;
    case 'AsPattern':
      return takesAnything(context, node.pattern);
    case 'NamePattern': {
      const [name, ...rest] = node.path;
      return rest.length === 0 && context.entityOf(name)?.kind === 'variable';
    }
    default:
      return false;
  }
}
