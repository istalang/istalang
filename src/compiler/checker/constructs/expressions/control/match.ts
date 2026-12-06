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
 * - Literal cases that cover what an open subject is `within` but leave the subject uncovered
 *   report 5880, suggesting it be declared `in` (proposal 22, Rule 6): cases over each member are
 *   written for a subject that is one member, which only `in` declares. Other cases cover an open
 *   subject as they cover its bound, every value of it being one of the bound's (Rule 3).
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

import type { Is, Match, MatchCase } from '../../../../syntax/expressions/control/match.ts';
import { casesOf } from '../../../../syntax/expressions/control/match.ts';
import type { Expression } from '../../../../syntax/expressions/index.ts';
import { matchesLiteralsOnly } from '../../../../syntax/patterns/readings.ts';
import type { AnchoredSpan } from '../../../../syntax/tree/positions.ts';
import type { BodyContext } from '../../../contexts/body/body-context.ts';
import type { Evidence, Facts, Variants } from '../../../contexts/narrowing-facts.ts';
import { checkerDiagnostics } from '../../../diagnostics/index.ts';
import { cantMatch } from '../../../surface/patterns/checked-tests.ts';
import type { AlgebraRules } from '../../../types/algebra/algebra-rules.ts';
import { meetOf } from '../../../types/algebra/index.ts';
import { openTypeBoundOf } from '../../../types/conditions/reading/open-bounds.ts';
import { typeText } from '../../../types/text/type-text.ts';
import { keyOwnerOfValue, recordPatternKeys } from '../../../types/traits/fields/struct-keys.ts';
import { unfolded } from '../../../types/type/computed-types.ts';
import type { Type } from '../../../types/type/index.ts';
import { boolType, isPrimitive, neverType } from '../../../types/type/primitives.ts';
import { meetVariants, normalizedKnown } from '../../narrowing/variants.ts';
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
import { rowOf } from '../../patterns/walk/taking/rows.ts';
import { noteTest, typesLearned, writesElse } from '../operators/decided-conditions.ts';
import { stoppedOperation } from '../stopped-operations.ts';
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
    const rules = context.checker.typeRules;
    const remaining = remainingOf(
      context.checker,
      unfolded(subject),
      casesRead(rules, unfolded(subject), cases),
    );
    const walked = checkPattern(context, matchCase.pattern, { subject, remaining, declared });
    const { tests } = walked;
    refused ||= walked.refused;
    recordPatternKeys(context, matchCase.pattern, keyOwnerOfValue(context, node.subject));
    const ruledOut = cantMatch(tests);
    // The body reads what the guard does, the guard holding too.
    const whole = unfolded(subject);
    const left = {
      subject: whole,
      type: remaining,
      variants: () =>
        variantsLeft(context.checker, whole, possible, casesRead(rules, whole, cases)),
    };
    const matching = caseFacts(context, before, node.subject, { walked, left, matchCase });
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
      context.decisions.decide(matchCase.body, false);
    } else {
      cases.push(coveringCase(walked, matchCase));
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
  const { tests, surely, take, own, takesAnything, refused, bindings } = walked;
  recordPatternKeys(context, node.pattern, keyOwnerOfValue(context, node.subject));
  const stopped = stoppedOperation(context, node, [{ node: node.subject, type: subject }]);
  if (stopped !== undefined) {
    return stopped;
  }
  if (refused) {
    return boolType;
  }
  const whole = unfolded(subject);
  const { checker } = context;
  const taking = { shape: rowOf(checker.typeRules, whole, take, own), guarded: false, surely };
  const possible = context.narrowing.variantsOf(node.subject);
  // What it leaves of its subject's type and its enum's variants, the variants left saying it too.
  const left = normalizedKnown(checker.typeRules, {
    type: remainingOf(checker, whole, [taking]),
    variants: variantsLeft(checker, whole, possible, [taking]),
  });
  // Always false where only values outside the subject's type reach the pattern, as a case would.
  const never =
    cantMatch(tests) || analyzedCases(checker, whole, [taking], possible).ruledOut.length > 0;
  // Always true where the pattern leaves nothing of its subject, as a case would.
  const always = !takesAnything && isPrimitive(left.type, 'Never');
  let decided: boolean | undefined;
  if (never || always) {
    decided = !never;
  }
  // Where it holds, what the pattern took of its subject; where it fails, what it left, but for a
  // pattern taking anything, which no type decides, so its failing teaches nothing.
  const all = { subject: whole, type: never ? neverType : whole, variants: () => possible };
  const proof = {
    whenTrue: evidenceOf(context, node.subject, { walked, left: all }),
    whenFalse: takesAnything ? { type: whole } : left,
  };
  // `else:` in place of an `is` binding a name would lose the name.
  const elseInstead = () => bindings.length === 0 && writesElse(context, node, [node.subject]);
  noteTest(context, node, { proven: { subject: node.subject, proof }, decided }, elseInstead);
  return boolType;
}

/**
 * The facts a case's guard reads where `before` held before the `match`: what its pattern, `walked`,
 * proves where it matches of what the cases before it left, `left`; `before` where the pattern was
 * refused. What it learns is recorded of the case's body (surface/body/decisions.ts).
 */
function caseFacts(
  context: BodyContext,
  before: Facts,
  subject: Expression,
  taken: { readonly walked: WalkedPattern; readonly left: CaseLeft; readonly matchCase: MatchCase },
): Facts {
  if (taken.walked.refused) {
    return before;
  }
  const evidence = evidenceOf(context, subject, taken);
  context.decisions.test(taken.matchCase.body, { holding: typesLearned(evidence), failing: [] });
  return context.narrowing.holding(before, subject, evidence);
}

/**
 * What `walked`, a pattern tested of `subject`, proves where it matches of what is left of the
 * subject, `left` (proposal 19, Rules 2 and 3): the subject is what the pattern took of it, its
 * variants those the pattern may take of those left, its parts what the pattern tested them to be,
 * and the names it binds hold what is known there. The variants are asked only where something
 * can know of them: the subject is a value narrowing knows, or the pattern binds names.
 */
function evidenceOf(
  context: BodyContext,
  subject: Expression,
  { walked, left }: { readonly walked: WalkedPattern; readonly left: CaseLeft },
): Evidence {
  const rules = context.checker.typeRules;
  const { matched, take, own, parts, bound } = walked;
  const asked = context.narrowing.isStable(subject) || bound.length > 0;
  const variants = asked
    ? meetVariants(
        left.variants(),
        variantsMatched(
          rules,
          { subject: left.subject, matched },
          rowOf(rules, left.subject, take, own),
        ),
      )
    : undefined;
  return { known: { type: meetOf(matched, left.type, rules), variants }, parts, bound };
}

/** What the cases before a case leave of its subject: its type, and the variants it may hold. */
interface CaseLeft {
  readonly subject: Type;
  readonly type: Type;
  readonly variants: () => Variants | undefined;
}

/**
 * A case as exhaustiveness and later cases see it, and where its pattern is written: what it takes
 * of its subject, walked as `own`, whose row each reader reads against its own split (`casesRead`).
 */
interface CoveringCase extends Omit<TakingCase, 'shape'>, Pick<WalkedPattern, 'take' | 'own'> {
  readonly at: AnchoredSpan;
}

/**
 * `matchCase`, its pattern `walked`, as exhaustiveness reads it: one with a guard, or refused after
 * a report, may not match all it takes.
 */
function coveringCase(walked: WalkedPattern, matchCase: MatchCase): CoveringCase {
  const covers = matchCase.guard === undefined && !walked.refused;
  return {
    take: walked.take,
    own: walked.own,
    guarded: !covers,
    surely: covers ? walked.surely : neverType,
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
  // Rule 6: literal cases cover an open subject only were it declared `in` its bound.
  const bound = openTypeBoundOf(subject, checker.typeRules);
  // Rule 6 leaves a match of literals only to `in`.
  const literals = casesOf(node).every(({ pattern }) => matchesLiteralsOnly(pattern));
  const covered = literals ? subject : (bound ?? subject);
  const read = casesRead(checker.typeRules, covered, cases);
  const { missing, unreachable, ruledOut } = analyzedCases(checker, covered, read, possible);
  if (missing.length > 0 && !refused) {
    const { span } = node.subject;
    const union = literals ? coveredBound(checker, bound, cases) : undefined;
    context.report(
      union === undefined
        ? checkerDiagnostics.nonExhaustiveMatch(
            span,
            missing.map((shape) => witnessText(checker, shape, covered)).join(', '),
          )
        : checkerDiagnostics.withinMatched(span, typeText(subject), typeText(union)),
    );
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

/** `bound` where `cases` cover it, which a `within` subject's literal cases name; else undefined. */
function coveredBound(
  checker: BodyContext['checker'],
  bound: Type | undefined,
  cases: readonly CoveringCase[],
): Type | undefined {
  return bound !== undefined &&
    analyzedCases(checker, bound, casesRead(checker.typeRules, bound, cases)).missing.length === 0
    ? bound
    : undefined;
}

/**
 * `cases` read against `over`, the subject or its bound: each one's row keys values as `over`'s
 * constructors do.
 */
function casesRead(
  rules: AlgebraRules,
  over: Type,
  cases: readonly CoveringCase[],
): readonly TakingCase[] {
  return cases.map(({ take, own, guarded, surely }) => ({
    shape: rowOf(rules, over, take, own),
    guarded,
    surely,
  }));
}
