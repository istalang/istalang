/**
 * The built-in `==` and `!=` (§10.2): which two sides they take, and the conversion a side takes.
 * Built in for every type, they can't be overloaded, so this is their one rule, for the operator
 * and for a pattern comparing a part (§11.3) alike.
 *
 * - They take two values when either fits the other's type (§4.1), or two literals of one base,
 *   comparing them as values of that type. So a side may go into a union the other is, as in
 *   `x == none` or `maybe == 5`, or a literal's value be taken as its base, as in
 *   `status == name`; the conversion is recorded on that side's expression. A union's values
 *   compare their members' types, then the values, as an enum's variants do, so a union may be a
 *   map key. An implicit pattern part has no expression on which to record its fit; lowering
 *   applies the same choice to its register at the concrete operand types.
 * - A member parameter (§8.1) on either side compares as each member would.
 * - Unrelated sides are taken where one is a literal or `none` (proposal 21 Rule 14.3).
 * - The types decide it where no value of one side is a value of the other, always false, as
 *   `u == true` on an `Int | String`, and where both are one and the same value, always true
 *   (Rule 9, `decidedEquality`); elsewhere, as `t == 5` on a type parameter, each instantiation runs
 *   it. A side goes into the other's type by a fit that keeps its values, never by the conversion
 *   to or from a one-element tuple, which no test sees through: a `(None,)` is never `none`.
 * - A side compared as its values with a literal or `none` is tested for that one value, which
 *   narrows it as `is` does (proposal 22 decision 37): `k == "draft"` reads `k: Status` as
 *   `"draft"`. A conversion keeps the values of a type inside the other's (`"draft" == k`, `k` taken
 *   as a `String`), never across types (`n == 1` on a `Float` compares a `1.0`).
 * - A recording type's values aren't compared: `==` on one calls its function (§10.2,
 *   constructs/expressions/operators/operators.ts), and a pattern can't. A union holding one is
 *   compared with `none` alone.
 * - The error type compares with anything, so one mistake is reported once, and so does `Never`,
 *   which a side that doesn't produce a value has.
 */

import type { Diagnostic } from '../../../../foundation/diagnostics/diagnostic.ts';
import type { ModuleId } from '../../../program/module-ids.ts';
import type { Expression } from '../../../syntax/expressions/index.ts';
import { unparenthesized } from '../../../syntax/expressions/index.ts';
import type { AnchoredSpan } from '../../../syntax/tree/positions.ts';
import type { CheckerContext } from '../../contexts/context.ts';
import { isRecording } from '../../resolution/choosing/members/recording-types.ts';
import { comparisonOf } from '../../surface/body/equality-fit.ts';
import { areDisjoint, equivalent, holdsOneValue, isBelow } from '../../types/algebra/questions.ts';
import { unionStoodFor } from '../../types/conditions/reading/open-bounds.ts';
import { numericDiagnostic } from '../../types/fitting/fit/numeric/diagnostics.ts';
import { sameNormalForm } from '../../types/identity/identity.ts';
import { mustHold } from '../../types/type/answers.ts';
import type { Type } from '../../types/type/index.ts';
import { membersOf } from '../../types/type/index.ts';
import { baseOf, isLiteralLike, isLiteralOrNone } from '../../types/type/literals.ts';
import { isPrimitive } from '../../types/type/primitives.ts';
import type { TypeRules } from '../../types/type/type-rules.ts';
import { isWrittenLiteralOrNone, writtenLiteral } from '../../types/written/written-literals.ts';

/** A side of `==`: its type, and the expression giving it, if one does. */
export interface EqualitySide {
  readonly type: Type;
  readonly node: Expression | undefined;
}

/** What fitting the sides of `==` reads where a body is checked, and how it records a fit. */
interface SidesFitting {
  readonly report: (diagnostic: Diagnostic<AnchoredSpan>) => void;
  readonly module: ModuleId;
  readonly checker: CheckerContext;
  readonly fit: (found: Type, expected: Type, site: Expression) => void;
}

/**
 * Whether `==` takes two sides, the value their types fix, undefined when only running tells, and
 * the side tested for one value the other stands for (`valueTested`).
 */
export interface Equality {
  readonly taken: boolean;
  readonly decided: boolean | undefined;
  readonly tested: { readonly side: EqualitySide; readonly value: Type } | undefined;
}

/**
 * How `==` takes `left` and `right` (the module's banner); a side going into the other's type has
 * its conversion recorded.
 */
export function equalityOf(
  context: SidesFitting,
  left: EqualitySide,
  right: EqualitySide,
): Equality {
  if (
    refusesRecorded(context.checker, left, right) ||
    refusesRecorded(context.checker, right, left)
  ) {
    return { taken: false, decided: undefined, tested: undefined };
  }
  const fits = fitEqualSides(context, left, right);
  const taken = fits !== undefined || isLiteralSide(left) || isLiteralSide(right);
  // A side converted compares as the other's type, which its own type's values don't decide.
  const decides = taken && fits !== 'converted';
  const rules = context.checker.typeRules;
  // One that keeps its values, a type inside the other's (`Status` into `String`), compares them.
  const keepsValues = decides || (fits === 'converted' && nested(left.type, right.type, rules));
  return {
    taken,
    decided: decides ? decidedEquality(rules, left, right) : undefined,
    tested: keepsValues ? valueTested(left, right) : undefined,
  };
}

/** Whether a value of `type` may be of a recording type: it is one, or a union holding one. */
function mayRecord(checker: CheckerContext, type: Type): boolean {
  return membersOf(type).some((member) => isRecording(checker, member));
}

/** Whether `side` may hold a recorded value, which `other`, no `none`, can't be compared with. */
function refusesRecorded(checker: CheckerContext, side: EqualitySide, other: EqualitySide) {
  return (
    mayRecord(checker, side.type) && !unchecked(other.type) && !isPrimitive(other.type, 'None')
  );
}

/** Whether every value of one of `one` and `other` is a value of the other. */
function nested(one: Type, other: Type, rules: TypeRules): boolean {
  const below = (low: Type, high: Type) => mustHold(isBelow(low, high, rules), 'fails');
  return below(one, other) || below(other, one);
}

/**
 * The side of `==` tested for the one value the other stands for, a literal's or `none` (§11.3,
 * proposal 22 decision 37), which narrows it as `is` does; undefined where neither stands for one.
 * Only sides compared as their values test one: `n == 1` on a `Float` compares a `1.0`.
 */
function valueTested(left: EqualitySide, right: EqualitySide): Equality['tested'] {
  const [one, other] = [sideType(left), sideType(right)];
  if (isLiteralOrNone(other)) {
    return { side: left, value: other };
  }
  return isLiteralOrNone(one) ? { side: right, value: one } : undefined;
}

/**
 * The value `==` of `left` and `right` always has by their types (the banner): false where they
 * share no value, true where each is one and the same value; undefined where only running tells, and
 * for a side that compares with anything (`unchecked`). A side written as a literal is its literal's
 * type.
 */
function decidedEquality(
  rules: TypeRules,
  left: EqualitySide,
  right: EqualitySide,
): boolean | undefined {
  const [one, other] = [sideType(left), sideType(right)];
  if (unchecked(one) || unchecked(other)) {
    return undefined;
  }
  if (mustHold(areDisjoint(one, other, rules), 'fails')) {
    return false;
  }
  return holdsOneValue(one, rules) &&
    holdsOneValue(other, rules) &&
    mustHold(equivalent(one, other, rules), 'fails')
    ? true
    : undefined;
}

/** The type a side's value has: a literal's own where it is written as one, else its type's. */
function sideType({ type, node }: EqualitySide): Type {
  return (node === undefined ? undefined : writtenLiteral(unparenthesized(node))) ?? type;
}

/**
 * Whether `==` compares values of these types as they are: one type on both sides, or two literal
 * types of one base, a constant comparison, as a field loop's key, each pass the literal of its
 * field, is compared with another field's name (§11.2). One type is one normal form, not two sets
 * alike: a yes records no conversion, and two types alike may be laid out apart.
 */
function comparable(first: Type, second: Type): boolean {
  const literals =
    isLiteralLike(first) && isLiteralLike(second) && sameNormalForm(baseOf(first), baseOf(second));
  return unchecked(first) || unchecked(second) || literals || sameNormalForm(first, second);
}

/** Whether `type` compares with anything, a mistake reported once or a side giving no value. */
function unchecked(type: Type): boolean {
  return type.kind === 'error' || isPrimitive(type, 'Never');
}

/**
 * Whether `side` is a literal or `none`: of a type with one value, or written as a literal, in
 * parentheses or not (§4.3).
 */
function isLiteralSide({ type, node }: EqualitySide): boolean {
  return (
    isLiteralOrNone(type) || (node !== undefined && isWrittenLiteralOrNone(unparenthesized(node)))
  );
}

/**
 * Whether two sides compare as they are where a member parameter stands on either (§8.1): each
 * instantiation makes it one member of its union, so every member must compare with every member of
 * the other side as it is, with nothing to convert. Each instantiation is then a comparison of two
 * values of one type, or of two literals, a constant one, so a literal no member equals compares
 * too, always unequal, a condition decided by types
 * (constructs/expressions/operators/decided-conditions.ts).
 */
function comparableAsMembers(context: SidesFitting, first: Type, second: Type): boolean {
  const { fitting } = context.checker;
  const [firstUnion, secondUnion] = [unionStoodFor(first, fitting), unionStoodFor(second, fitting)];
  if (firstUnion === undefined && secondUnion === undefined) {
    return false;
  }
  const firsts = membersOf(firstUnion ?? first);
  const seconds = membersOf(secondUnion ?? second);
  return firsts.every((one) => seconds.every((other) => comparable(one, other)));
}

/**
 * How `left` and `right` compare: as they are, or by one fitting the other's type keeping its
 * values (`kept`, into a union of it), or `converted` into it; undefined when neither fits. A side
 * that goes into the other's type has its conversion recorded.
 */
function fitEqualSides(
  context: SidesFitting,
  left: EqualitySide,
  right: EqualitySide,
): 'kept' | 'converted' | undefined {
  if (comparable(left.type, right.type) || comparableAsMembers(context, left.type, right.type)) {
    return 'kept';
  }
  const given = (operand: EqualitySide) =>
    context.checker.producerOf(context.module, operand.node, operand.type);
  const match = comparisonOf(context.checker, given(left), given(right));
  if (match === undefined) {
    return undefined;
  }
  if ('problem' in match) {
    const site = (match.side === 'right' ? right.node : left.node) ?? right.node ?? left.node;
    if (site !== undefined) {
      context.report(
        numericDiagnostic(match.problem, site.span, match.producer.type, match.target),
      );
    }
    return 'converted';
  }
  const [side, other] = match.side === 'left' ? [left, right] : [right, left];
  if (side.node !== undefined) {
    context.fit(side.type, other.type, side.node);
  }
  return match.fit.conversion.kind === 'none' ? 'kept' : 'converted';
}
