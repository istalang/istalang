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
 *   map key. A side with no expression of its own, such as the field a pattern compares (§11.3),
 *   is never converted.
 * - A member parameter (§8.1) on either side compares as each member would.
 * - Unrelated sides are taken where one is a literal or `none` (proposal 21 Rule 14.3): what the
 *   types say of the literals decides it where they can (types/fitting/equality.ts), so `u == true`
 *   is always false on an `Int | String`; elsewhere, as `t == 5` on a type parameter, each
 *   instantiation runs it.
 * - The error type compares with anything, so one mistake is reported once, and so does `Never`,
 *   which a side that doesn't produce a value has.
 */

import type { Expression } from '../../../syntax/expressions/index.ts';
import type { CheckerContext } from '../../contexts/context.ts';
import { equivalent } from '../../types/algebra/questions.ts';
import { decidedEquality } from '../../types/fitting/equality.ts';
import { isYes } from '../../types/type/answers.ts';
import type { Type } from '../../types/type/index.ts';
import { membersOf } from '../../types/type/index.ts';
import { baseOf, hasOneValue, isPrimitive } from '../../types/type/primitives.ts';
import type { TypeRules } from '../../types/type/type-rules.ts';
import { writtenLiteral } from '../../types/written/written-literals.ts';

/** A side of `==`: its type, and the expression giving it, if one does. */
export interface EqualitySide {
  readonly type: Type;
  readonly node: Expression | undefined;
}

/** What fitting the sides of `==` reads where a body is checked, and how it records a fit. */
interface SidesFitting {
  readonly checker: CheckerContext;
  readonly fit: (found: Type, expected: Type, site: Expression) => void;
}

/** Whether `==` takes two sides, and the value their types fix, undefined when only running tells. */
export interface Equality {
  readonly taken: boolean;
  readonly decided: boolean | undefined;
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
  const fits = fitEqualSides(context, left, right);
  const decided = decidedEquality(left, right, fits, context.checker.fitting.memberUnionOf);
  return { taken: fits || isLiteralSide(left) || isLiteralSide(right), decided };
}

/**
 * Whether `==` compares values of these types as they are: one type on both sides, or two literal
 * types of one base, a constant comparison, as a field loop's key, each pass the literal of its
 * field, is compared with another field's name (§11.2).
 */
export function comparable(first: Type, second: Type, rules: TypeRules): boolean {
  const same = (one: Type, other: Type) => isYes(equivalent(one, other, rules));
  const literals =
    isLiteralLike(first) && isLiteralLike(second) && same(baseOf(first), baseOf(second));
  return unchecked(first) || unchecked(second) || literals || same(first, second);
}

/** Whether `type` compares with anything, a mistake reported once or a side giving no value. */
function unchecked(type: Type): boolean {
  return type.kind === 'error' || isPrimitive(type, 'Never');
}

/**
 * A literal type, or the keys of a struct not known yet, each instantiation a String literal
 * (§5.2).
 */
function isLiteralLike(type: Type): boolean {
  return type.kind === 'literal' || type.kind === 'keys';
}

/** Whether `side` is a literal or `none`: of a type with one value, or written as a literal (§4.3). */
function isLiteralSide({ type, node }: EqualitySide): boolean {
  return hasOneValue(type) || (node !== undefined && writtenLiteral(node) !== undefined);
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
  const { fitting, typeRules } = context.checker;
  const [firstUnion, secondUnion] = [fitting.memberUnionOf(first), fitting.memberUnionOf(second)];
  if (firstUnion === undefined && secondUnion === undefined) {
    return false;
  }
  const firsts = membersOf(firstUnion ?? first);
  const seconds = membersOf(secondUnion ?? second);
  return firsts.every((one) => seconds.every((other) => comparable(one, other, typeRules)));
}

/**
 * Whether `left` and `right` compare as they are or by one fitting the other's type; a side that
 * goes into the other's type has its conversion recorded.
 */
function fitEqualSides(context: SidesFitting, left: EqualitySide, right: EqualitySide): boolean {
  const rules = context.checker.typeRules;
  if (
    comparable(left.type, right.type, rules) ||
    comparableAsMembers(context, left.type, right.type)
  ) {
    return true;
  }
  for (const [side, other] of [
    [right, left],
    [left, right],
  ] as const) {
    if (side.node !== undefined && context.checker.fitOf(side.type, other.type) !== undefined) {
      context.fit(side.type, other.type, side.node);
      return true;
    }
  }
  return false;
}
