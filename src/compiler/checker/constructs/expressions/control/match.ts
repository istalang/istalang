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
 * - Of a subject of an enum whose tests left it some variants alone (proposal 19, Rule 3), the
 *   others' values cover first, as values outside its type do: a case only they reach is ruled out,
 *   none is asked for, and an `is` only they reach is always false; one taking every variant left
 *   always true.
 */

import type { Expression, Is, Match } from '../../../../syntax/expressions/index.ts';
import { casesOf } from '../../../../syntax/expressions/readings.ts';
import type { AnchoredSpan } from '../../../../syntax/tree/positions.ts';
import type { BodyContext } from '../../../contexts/body-context.ts';
import type { Facts, Variants } from '../../../contexts/narrowing.ts';
import { checkerDiagnostics } from '../../../diagnostics/index.ts';
import { stoppedOperation } from '../../../resolution/calls/stopped-operations.ts';
import { meetVariants, normalizedKnown } from '../../../rules/narrowing/variants.ts';
import { cantMatch } from '../../../surface/checked-pattern.ts';
import { meetOf } from '../../../types/algebra/index.ts';
import { keyOwnerOfValue, recordPatternKeys } from '../../../types/traits/struct-keys.ts';
import { unfolded } from '../../../types/type/computed-types.ts';
import type { Type } from '../../../types/type/index.ts';
import { boolType, isPrimitive, neverType } from '../../../types/type/primitives.ts';
import { analyzedCases } from '../../patterns/exhaustiveness/outside-values.ts';
import {
  remainingOf,
  type TakingCase,
  variantsLeft,
} from '../../patterns/exhaustiveness/remaining.ts';
import { witnessText } from '../../patterns/exhaustiveness/shapes.ts';
import { variantsMatched } from '../../patterns/exhaustiveness/variant-evidence.ts';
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
  const possible = narrowing.variantsOf(node.subject);
  const declared = narrowing.narrowedFrom(node.subject);
  const ends: Facts[] = [];
  let refused = false;
  for (const matchCase of casesOf(node)) {
    const remaining = remainingOf(context.checker, unfolded(subject), cases);
    const walked = checkPattern(context, matchCase.pattern, { subject, remaining, declared });
    const { shape, tests, surely } = walked;
    refused ||= walked.refused;
    recordPatternKeys(context, matchCase.pattern, keyOwnerOfValue(context, node.subject));
    const ruledOut = cantMatch(tests);
    // The body reads what the guard does, the guard holding too.
    const whole = unfolded(subject);
    const left = {
      subject: whole,
      type: remaining,
      variants: () => variantsLeft(context.checker, whole, possible, cases),
    };
    const matching = caseFacts(context, before, node.subject, { walked, left });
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
  reportCoverage(context, { node, subject, refused, possible }, cases);
  return branches.agreedType();
}

/**
 * `x is P`: decided where the subject's type fixes it, warned of there (§11.1, proposal 21 Rule 9):
 * false where it rules the pattern out, true where the pattern surely matches all of it, unless
 * it takes anything whatever the type (`x is _`), which no type decides.
 */
export function checkIs(context: BodyContext, node: Is): Type {
  const subject = context.settled(node.subject);
  const declared = context.narrowing.narrowedFrom(node.subject);
  const walked = checkPattern(context, node.pattern, { subject, declared });
  const { tests, surely, shape, takesAnything, refused, matched, parts, bindings } = walked;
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
  const { checker } = context;
  const possible = context.narrowing.variantsOf(node.subject);
  // What it leaves of its subject's type and its enum's variants, the variants left saying it too.
  const left = normalizedKnown(checker.typeRules, {
    type: remainingOf(checker, whole, [taking]),
    variants: variantsLeft(checker, whole, possible, [taking]),
  });
  // Always false where only values outside the subject's type reach the pattern, as a case would.
  const never =
    cantMatch(tests) || analyzedCases(checker, whole, [taking], possible).ruledOut.length > 0;
  // `else:` in place of an `is` binding a name would lose the name.
  const elseInstead = () => bindings.length === 0 && writesElse(context, node, [node.subject]);
  if (never) {
    decideComparison(context, node, false, elseInstead);
  } else if (!takesAnything && isPrimitive(left.type, 'Never')) {
    // Always true where the pattern leaves nothing of its subject, as a case would.
    decideComparison(context, node, true, elseInstead);
  }
  // Where it holds, the subject is what the pattern took of it, its variants those it may take,
  // and its parts what the pattern tested them to be; where it fails, what it left.
  const variants = variantsMatched(checker.typeRules, { subject: whole, matched }, shape);
  const whenTrue = { type: never ? neverType : matched, variants };
  context.narrowing.recordTest(node, node.subject, {
    whenTrue: { known: whenTrue, parts, bound: walked.bound },
    whenFalse: left,
  });
  return boolType;
}

/**
 * The facts a case's guard reads where `before` held before the `match`: its subject, its parts
 * and the names it binds, as its pattern, `walked`, took them of what the cases before it left,
 * `left` (proposal 19, Rules 2 and 3); `before` where the pattern was refused. The variants left
 * are asked only where something can know of them: the subject is a value narrowing knows, or the
 * pattern binds names.
 */
function caseFacts(
  context: BodyContext,
  before: Facts,
  subject: Expression,
  { walked, left }: { readonly walked: WalkedPattern; readonly left: CaseLeft },
): Facts {
  if (walked.refused) {
    return before;
  }
  const { narrowing, checker } = context;
  const rules = checker.typeRules;
  const type = meetOf(walked.matched, left.type, rules);
  const { bound } = walked;
  const asked = narrowing.isStable(subject) || bound.length > 0;
  const variants = asked
    ? meetVariants(
        left.variants(),
        variantsMatched(rules, { subject: left.subject, matched: walked.matched }, walked.shape),
      )
    : undefined;
  return narrowing.holding(before, subject, {
    known: { type, variants },
    parts: walked.parts,
    bound,
  });
}

/** What the cases before a case leave of its subject: its type, and the variants it may hold. */
interface CaseLeft {
  readonly subject: Type;
  readonly type: Type;
  readonly variants: () => Variants | undefined;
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
    possible,
  }: {
    readonly node: Match;
    readonly subject: Type;
    readonly refused: boolean;
    readonly possible: Variants | undefined;
  },
  cases: readonly CoveringCase[],
): void {
  const { checker } = context;
  const { missing, unreachable, ruledOut } = analyzedCases(checker, subject, cases, possible);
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
