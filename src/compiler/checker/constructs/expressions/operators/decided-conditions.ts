/**
 * Decided conditions (§11.1): an `==`, `!=` or `is` whose outcome the types of its operands, or what
 * narrowing knows of them, already fix (constructs/patterns/equality.ts, and for `is` a pattern its
 * subject can't match, §11.3),
 * and an `if`'s condition built of them, whose ruled-out branch never runs, so it is neither
 * checked nor lowered. This is what lets a field loop's pass (§11.2), the body written out for one
 * field, skip the code another field's key selects, and the generic loop, its instantiations and
 * the body written out by hand agree.
 *
 * - Each comparison and `is` decides itself where it is checked, from its types or from the
 *   outcomes narrowing records for it, warning of it there: the one place a route is ruled out. A
 *   condition is decided by its outcomes, which `not`, `and` and `or` compose as they run
 *   (constructs/narrowing/ `decidedBy`), so `x and y` with `x` always false is false whatever `y`
 *   is.
 * - A bare `true` or `false` decides nothing: `if true:` is a block written as a branch, and
 *   nothing it holds is ruled out.
 * - A condition is read as checking checked it (constructs/narrowing/ `checkedCondition`), so
 *   `x is not P` decides as `not (x is P)`.
 * - Each test records the types its routes learn, which an instantiation decides it by
 *   (surface/body/decisions.ts).
 * - `==` and `!=` with a side whose type is a literal's or `None` test the other for that value,
 *   as `is` and `is not` do, and teach it so where they hold and where they fail (proposal 19,
 *   Rule 2; proposal 22 decision 37): `k == "a"` reads `k: "a" | "b"` as `"a"`. A side naming a
 *   variant with no fields of the other's enum tests the other for that variant, so `y == E.C`
 *   decides and teaches as `y is C` does (D16), from the variants `y` may hold.
 */

import type { Expression } from '../../../../syntax/expressions/index.ts';
import { unparenthesized } from '../../../../syntax/expressions/index.ts';
import type { Comparison } from '../../../../syntax/expressions/operators/comparisons.ts';
import type { NamePattern } from '../../../../syntax/patterns/index.ts';
import type { QualifiedName } from '../../../../syntax/tree/node.ts';
import type { BodyContext } from '../../../contexts/body/body-context.ts';
import type { Evidence, NotedTest } from '../../../contexts/narrowing-facts.ts';
import { checkerDiagnostics } from '../../../diagnostics/index.ts';
import type { DecidedWording } from '../../../diagnostics/patterns.ts';
import { variantOfName } from '../../../surface/fields/named-variants.ts';
import { differenceOf, meetOf } from '../../../types/algebra/index.ts';
import { typeText } from '../../../types/text/type-text.ts';
import { keyOwnerOfValue } from '../../../types/traits/fields/struct-keys.ts';
import type { Type } from '../../../types/type/index.ts';
import { isWrittenLiteralOrNone } from '../../../types/written/written-literals.ts';
import { decidedBy } from '../../narrowing/index.ts';
import { patternTestOf } from '../../narrowing/pattern-proofs.ts';
import { type Equality, type EqualitySide, equalityOf } from '../../patterns/equality.ts';
import { walkedAgainst } from '../../patterns/matching.ts';

/**
 * Checks that `==` takes `left` and `right`, `comparison`'s sides
 * (constructs/patterns/equality.ts), reporting sides it doesn't take, and deciding it by their
 * types where they fix it, recording and warning of its value.
 */
export function checkEquality(
  context: BodyContext,
  left: EqualitySide,
  right: EqualitySide,
  comparison: Comparison,
): void {
  // Whether `==` takes its sides is chosen now, what a local's uses still decide of them settled
  // first (proposal 21, Rule 2).
  const settled = (side: EqualitySide) => ({
    ...side,
    type: context.scopes.settledNow(side.type, comparison),
  });
  const [first, second] = [settled(left), settled(right)];
  const { taken, decided, tested } = equalityOf(context, first, second);
  for (const [side, other] of [
    [first, second],
    [second, first],
  ] as const) {
    if (side.node !== undefined && other.node !== undefined) {
      context.recordKey(side.node, keyOwnerOfValue(context, other.node));
    }
  }
  const { span, operator } = comparison;
  if (!taken) {
    const types = [typeText(first.type), typeText(second.type)];
    context.report(checkerDiagnostics.operatorTypes(span, operator, types));
    return;
  }
  const value = decided === undefined ? undefined : decided === (operator === '==');
  // `else:` needs both operands written, so it drops no call.
  const operands = [left.node, right.node].filter((node) => node !== undefined);
  const variantTest =
    tested === undefined ? variantTestOf(context, comparison, first, second) : undefined;
  const proven = valueTestOf(context, comparison, tested) ?? variantTest?.proven;
  noteTest(context, comparison, { proven, decided: value ?? variantTest?.decided }, () =>
    operands.length === 2 ? writesElse(context, comparison, operands) : false,
  );
}

/**
 * What `comparison`, `==` or `!=` testing a side for one value (`Equality['tested']`), proves of
 * it: holding that value where it says equal, its other values where it says unequal, as `is`
 * does; undefined for another.
 */
function valueTestOf(
  context: BodyContext,
  comparison: Comparison,
  tested: Equality['tested'],
): NotedTest['proven'] {
  const subject = tested?.side.node;
  if (tested === undefined || subject === undefined) {
    return undefined;
  }
  const { side, value } = tested;
  const rules = context.checker.typeRules;
  const held = meetOf(side.type, value, rules);
  const others = differenceOf(side.type, value, rules);
  const equal = comparison.operator === '==';
  return {
    subject,
    proof: {
      whenTrue: { known: { type: equal ? held : others } },
      whenFalse: { type: equal ? others : held },
    },
  };
}

/**
 * What `comparison`, `==` or `!=` with one side naming a variant with no fields, tests of the other
 * and whether that decides it: the test `is` makes of that variant's pattern (D16), so
 * `y == E.C` decides and narrows as `y is C` does, and `!=` as `is not`; undefined for any other
 * sides.
 */
function variantTestOf(
  context: BodyContext,
  comparison: Comparison,
  ...sides: readonly [EqualitySide, EqualitySide]
): Pick<NotedTest, 'proven' | 'decided'> | undefined {
  for (const [side, other] of [sides, [sides[1], sides[0]]] as const) {
    const pattern = unitVariantPattern(context, other.node);
    const subject = side.node;
    if (subject !== undefined && pattern !== undefined) {
      const declared = context.narrowing.narrowedFrom(subject);
      const walked = walkedAgainst(context, pattern, { subject: side.type, declared });
      if (walked.refused) {
        return undefined;
      }
      const { decided, proof } = patternTestOf(context, subject, { subject: side.type, walked });
      return comparison.operator === '=='
        ? { proven: { subject, proof }, decided }
        : {
            proven: {
              subject,
              proof: { whenTrue: { known: proof.whenFalse }, whenFalse: proof.whenTrue.known },
            },
            decided: decided === undefined ? undefined : !decided,
          };
    }
  }
  return undefined;
}

/**
 * The pattern naming the variant with no fields `node` names alone, not called, its path the
 * names written; undefined for any other node.
 */
function unitVariantPattern(
  context: BodyContext,
  node: Expression | undefined,
): NamePattern | undefined {
  const named = node === undefined ? undefined : unparenthesized(node);
  const path = named === undefined ? undefined : namePath(named);
  if (named === undefined || path === undefined) {
    return undefined;
  }
  const scope = { checker: context.checker, module: context.module, body: context };
  const entity = variantOfName(scope, named);
  return entity?.variant.fields.length === 0
    ? { kind: 'NamePattern', span: named.span, path, typeArguments: [] }
    : undefined;
}

/** The names `node` is written as, a name or names joined by `.`; undefined for any other node. */
function namePath(node: Expression): QualifiedName | undefined {
  if (node.kind === 'Identifier') {
    return [node];
  }
  if (node.kind !== 'MemberAccess' || node.isOptional) {
    return undefined;
  }
  const target = namePath(node.target);
  return target === undefined ? undefined : [...target, node.member];
}

/**
 * Notes `noted` of `node`, a comparison or `is`, just checked (narrowing's `recordTest`); where it
 * always has one value, by its operands' types or by what narrowing proved of them, records that
 * and warns of it there, always true suggesting `else:` where `elseInstead` says that drops nothing
 * (`writesElse`). What a test leaves never running is decided here alone, and warned of.
 */
export function noteTest(
  context: BodyContext,
  node: Expression,
  noted: NotedTest,
  elseInstead: () => boolean,
): void {
  const outcomes = context.narrowing.recordTest(node, noted);
  const proof = noted.proven?.proof;
  if (proof !== undefined) {
    context.decisions.test(node, {
      holding: typesLearned(proof.whenTrue),
      failing: [proof.whenFalse.type],
    });
  }
  // Its types decide it wherever it stands, an unreachable route too; else what narrowing proved.
  const decided = noted.decided ?? decidedBy(outcomes);
  if (decided === undefined) {
    return;
  }
  context.decisions.decide(node, decided);
  context.report(
    checkerDiagnostics.decidedCondition(node.span, decidedWording(decided, elseInstead)),
  );
}

/** The types `evidence` teaches of a value and of the parts of it a test tested. */
export function typesLearned(evidence: Evidence): readonly Type[] {
  return [evidence.known.type, ...(evidence.parts ?? []).map(({ type }) => type)];
}

/** How a test decided to `value` is warned of, suggesting `else:` where `elseInstead` says. */
export function decidedWording(value: boolean, elseInstead: () => boolean): DecidedWording {
  if (!value) {
    return 'alwaysFalse';
  }
  return elseInstead() ? 'elseInstead' : 'alwaysTrue';
}

/**
 * Whether `test`, as written, of `operands`, always true, may be written `else:` instead (proposal
 * 19, Rule 4): it is the whole condition of the last `elif` of a chain with no `else`, and its
 * operands are stable values and literals, so dropping it drops no call.
 */
export function writesElse(
  context: BodyContext,
  test: Expression,
  operands: readonly Expression[],
): boolean {
  const stable = (operand: Expression) =>
    isWrittenLiteralOrNone(unparenthesized(operand)) || context.narrowing.isStable(operand);
  if (!operands.every(stable)) {
    return false;
  }
  const holders = context.checker.inputs
    .holdersOf(context.module, test)
    .filter((holder) => holder !== test && holder.kind !== 'Parenthesized');
  const [branch, chain] = holders;
  return (
    branch?.kind === 'ConditionalBranch' &&
    chain?.kind === 'If' &&
    chain.elseClause === undefined &&
    chain.branches.length > 1 &&
    chain.branches.at(-1) === branch
  );
}
