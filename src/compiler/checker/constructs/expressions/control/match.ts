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

import type { Is, Match, MatchCase } from '../../../../syntax/expressions/index.ts';
import { casesOf } from '../../../../syntax/expressions/readings.ts';
import type { AnchoredSpan } from '../../../../syntax/tree/positions.ts';
import type { BodyContext } from '../../../contexts/body-context.ts';
import { checkerDiagnostics } from '../../../diagnostics/index.ts';
import { stoppedOperation } from '../../../resolution/calls/stopped-operations.ts';
import { cantMatch } from '../../../surface/checked-pattern.ts';
import { keyOwnerOfValue, recordPatternKeys } from '../../../types/traits/struct-keys.ts';
import { unfolded } from '../../../types/type/computed-types.ts';
import type { Type } from '../../../types/type/index.ts';
import { boolType, isPrimitive, neverType } from '../../../types/type/primitives.ts';
import { analyzedCases } from '../../patterns/exhaustiveness/outside-values.ts';
import { remainingOf, type TakingCase } from '../../patterns/exhaustiveness/remaining.ts';
import { witnessText } from '../../patterns/exhaustiveness/shapes.ts';
import { checkPattern } from '../../patterns/matching.ts';
import type { WalkedPattern } from '../../patterns/walk/index.ts';
import { decideComparison } from '../operators/decided-conditions.ts';
import { Branches } from './branches.ts';

export function checkMatch(context: BodyContext, node: Match, expected: Type | undefined): Type {
  const subject = context.settled(node.subject);
  const branches = new Branches(context, node, expected);
  const cases: CoveringCase[] = [];
  let refused = false;
  for (const matchCase of casesOf(node)) {
    const remaining = remainingOf(context.checker, unfolded(subject), cases);
    const walked = checkPattern(context, matchCase.pattern, subject, remaining);
    const { tests } = walked;
    refused ||= walked.refused;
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
      cases.push(coveringCase(walked, matchCase));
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
  reportCoverage(context, { node, subject, refused }, cases);
  return branches.agreedType();
}

/**
 * `x is P`: decided where the subject's type fixes it, warned of there (§11.1, proposal 21 Rule 9):
 * false where it rules the pattern out, true where the pattern surely matches all of it, unless
 * it takes anything whatever the type (`x is _`), which no type decides.
 */
export function checkIs(context: BodyContext, node: Is): Type {
  const subject = context.settled(node.subject);
  const { tests, surely, reaches, covers, takesAnything, refused } = checkPattern(
    context,
    node.pattern,
    subject,
  );
  recordPatternKeys(context, node.pattern, keyOwnerOfValue(context, node.subject));
  const stopped = stoppedOperation(context, node, [{ node: node.subject, type: subject }]);
  if (stopped !== undefined) {
    return stopped;
  }
  if (refused) {
    return boolType;
  }
  const taking = { reaches, covers, surely };
  const whole = unfolded(subject);
  // Always false where only values outside the subject's type reach the pattern, as a case would.
  if (cantMatch(tests) || analyzedCases(context.checker, whole, [taking]).ruledOut.length > 0) {
    decideComparison(context, node, false);
  } else if (
    !takesAnything &&
    isPrimitive(remainingOf(context.checker, whole, [taking]), 'Never')
  ) {
    // Always true where the pattern leaves nothing of its subject, as a case would.
    decideComparison(context, node, true);
  }
  return boolType;
}

/** A case as exhaustiveness and later cases see it, and where its pattern is written. */
interface CoveringCase extends TakingCase {
  readonly at: AnchoredSpan;
}

/**
 * The case `matchCase`, its pattern walked as `walked`: one with a guard, or refused after a
 * report, may not match all its pattern says, so it covers nothing.
 */
function coveringCase(walked: WalkedPattern, matchCase: MatchCase): CoveringCase {
  const { reaches, covers, surely } = walked;
  const taking = matchCase.guard === undefined && !walked.refused;
  return {
    reaches,
    covers: taking ? covers : undefined,
    surely: taking ? surely : neverType,
    at: matchCase.pattern.span,
  };
}

/**
 * Reports what the cases of `node` leave of `subject`, those no value reaches, and those only values
 * outside its type would; not what they leave where a case was `refused` after a report, since
 * that depends on what it meant.
 */
function reportCoverage(
  context: BodyContext,
  {
    node,
    subject,
    refused,
  }: { readonly node: Match; readonly subject: Type; readonly refused: boolean },
  cases: readonly CoveringCase[],
): void {
  const { checker } = context;
  const { missing, unreachable, ruledOut } = analyzedCases(checker, subject, cases);
  if (missing.length > 0 && !refused) {
    const text = missing.map((shape) => witnessText(checker, shape, subject)).join(', ');
    context.report(checkerDiagnostics.nonExhaustiveMatch(node.subject.span, text));
  }
  for (const index of unreachable) {
    const at = cases[index]?.at;
    if (at !== undefined) {
      context.report(checkerDiagnostics.unreachableCase(at));
    }
  }
  // A case only values outside the subject's type reach holds none of its values (§11.3).
  for (const index of ruledOut) {
    const at = cases[index]?.at;
    if (at !== undefined) {
      context.report(checkerDiagnostics.heldNoValue(at));
    }
  }
}
