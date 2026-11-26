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

import type { Expression, Is, Match } from '../../../../syntax/expressions/index.ts';
import { casesOf } from '../../../../syntax/expressions/readings.ts';
import type { AnchoredSpan } from '../../../../syntax/tree/positions.ts';
import type { BodyContext } from '../../../contexts/body-context.ts';
import type { Facts } from '../../../contexts/narrowing.ts';
import { checkerDiagnostics } from '../../../diagnostics/index.ts';
import { stoppedOperation } from '../../../resolution/calls/stopped-operations.ts';
import { cantMatch } from '../../../surface/checked-pattern.ts';
import { meetOf } from '../../../types/algebra/index.ts';
import { keyOwnerOfValue, recordPatternKeys } from '../../../types/traits/struct-keys.ts';
import { unfolded } from '../../../types/type/computed-types.ts';
import type { Type } from '../../../types/type/index.ts';
import { boolType, isPrimitive, neverType } from '../../../types/type/primitives.ts';
import { analyzedCases } from '../../patterns/exhaustiveness/outside-values.ts';
import { remainingOf, type TakingCase } from '../../patterns/exhaustiveness/remaining.ts';
import { witnessText } from '../../patterns/exhaustiveness/shapes.ts';
import { checkPattern } from '../../patterns/matching.ts';
import type { WalkedPattern } from '../../patterns/walk/index.ts';
import { decideComparison, writesElse } from '../operators/decided-conditions.ts';
import { Branches } from './branches.ts';

export function checkMatch(context: BodyContext, node: Match, expected: Type | undefined): Type {
  const subject = context.settled(node.subject);
  const branches = new Branches(context, node, expected);
  const cases: CoveringCase[] = [];
  const { narrowing } = context;
  const before = narrowing.current;
  const ends: Facts[] = [];
  let refused = false;
  for (const matchCase of casesOf(node)) {
    const remaining = remainingOf(context.checker, unfolded(subject), cases);
    const walked = checkPattern(context, matchCase.pattern, subject, remaining);
    const { shape, tests, surely } = walked;
    refused ||= walked.refused;
    recordPatternKeys(context, matchCase.pattern, keyOwnerOfValue(context, node.subject));
    const ruledOut = cantMatch(tests);
    // The body reads what the guard does, the guard holding too.
    const matching = caseFacts(context, before, node.subject, { walked, remaining });
    const { guard } = matchCase;
    const guarded =
      guard !== undefined && !ruledOut
        ? narrowing.within(matching, () =>
            narrowing.outcomes(guard, () => context.expectSettled(guard, boolType)),
          ).whenTrue
        : matching;
    if (ruledOut) {
      // A case its subject's type rules out matches no value, so it covers none.
      context.report(checkerDiagnostics.heldNoValue(matchCase.pattern.span));
      context.decisions.ruleOut(matchCase.body);
    } else {
      // A case with a guard, or refused after a report, may not match all its shape says.
      const covers = matchCase.guard === undefined && !walked.refused;
      cases.push({
        shape,
        guarded: !covers,
        surely: covers ? surely : neverType,
        at: matchCase.pattern.span,
      });
      ends.push(narrowing.flow(guarded, () => branches.add(matchCase.body)).end);
    }
  }
  narrowing.advance(narrowing.join(ends));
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
  const { tests, surely, shape, takesAnything, refused, matched, parts, bindings } = checkPattern(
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
  const taking = { shape, guarded: false, surely };
  const whole = unfolded(subject);
  const left = remainingOf(context.checker, whole, [taking]);
  // Always false where only values outside the subject's type reach the pattern, as a case would.
  const never =
    cantMatch(tests) || analyzedCases(context.checker, whole, [taking]).ruledOut.length > 0;
  // `else:` in place of an `is` binding a name would lose the name.
  const elseInstead = () => bindings.length === 0 && writesElse(context, node, [node.subject]);
  if (never) {
    decideComparison(context, node, false, elseInstead);
  } else if (!takesAnything && isPrimitive(left, 'Never')) {
    // Always true where the pattern leaves nothing of its subject, as a case would.
    decideComparison(context, node, true, elseInstead);
  }
  // Where it holds, the subject is what the pattern took of it, and its parts what the pattern
  // tested them to be; where it fails, what it left.
  const whenTrue = never ? neverType : matched;
  context.narrowing.recordTest(node, node.subject, { whenTrue, whenFalse: left, parts });
  return boolType;
}

/**
 * The facts a case's guard reads where `before` held before the `match`: its subject, and its
 * parts, as its pattern, `walked`, took them of what the cases before it left, `remaining`
 * (proposal 19, Rule 2); `before` where the pattern was refused.
 */
function caseFacts(
  context: BodyContext,
  before: Facts,
  subject: Expression,
  { walked, remaining }: { readonly walked: WalkedPattern; readonly remaining: Type },
): Facts {
  if (walked.refused) {
    return before;
  }
  const taken = meetOf(walked.matched, remaining, context.checker.typeRules);
  return context.narrowing.holding(before, subject, taken, walked.parts);
}

/** A case as exhaustiveness and later cases see it, and where its pattern is written. */
interface CoveringCase extends TakingCase {
  readonly at: AnchoredSpan;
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
