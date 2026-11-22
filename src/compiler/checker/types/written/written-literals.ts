/**
 * A literal written in place (§4.3) read as its literal type, which resolving a written type, a
 * pattern and an `==` operand each ask of an expression.
 */

import type { Expression, Tuple } from '../../../syntax/expressions/index.ts';
import { signedNumberOf } from '../../../syntax/expressions/literals/numbers.ts';
import { unparenthesized } from '../../../syntax/expressions/readings.ts';
import type { LiteralType, Type } from '../type/index.ts';
import { literalType, tupleType } from '../type/primitives.ts';

/** Whether `node` is written as a literal or `none`, a value computing nothing. */
export function isWrittenLiteralOrNone(node: Expression): boolean {
  return node.kind === 'NoneLiteral' || writtenLiteral(node) !== undefined;
}

/**
 * The literal type of a literal written in place (§4.3): a string, a Bool, or an integer, maybe
 * negated; undefined for any other expression.
 */
export function writtenLiteral(node: Expression): LiteralType | undefined {
  if (node.kind === 'StringLiteral' || node.kind === 'BooleanLiteral') {
    return literalType(node.value);
  }
  const number = signedNumberOf(node);
  return number?.kind === 'IntegerLiteral' ? literalType(number.value) : undefined;
}

/**
 * Whether `node` is written of literals alone: a literal, or a tuple of such, which a type
 * expected of it types (§4.3), each literal keeping its literal type where that type holds one.
 */
export function isWrittenOfLiterals(node: Expression): boolean {
  return literalsWrittenAs(node) !== undefined;
}

/**
 * The type of `node` written of literals alone, each its literal type: `(1, "a")` is a
 * `(1, "a")`; undefined for anything else. A receiver is looked up as it (§6.2), as a literal
 * argument is chosen by its literal (§6.3).
 */
export function literalsWrittenAs(node: Expression): Type | undefined {
  const bare = unparenthesized(node);
  if (bare.kind !== 'Tuple') {
    return writtenLiteral(bare);
  }
  const elements = elementLiteralsOf(bare);
  return elements === undefined ? undefined : tupleType(elements);
}

/** The types of `tuple`'s elements, each written of literals alone (`literalsWrittenAs`). */
export function elementLiteralsOf(tuple: Tuple): readonly Type[] | undefined {
  const elements = tuple.elements.map(literalsWrittenAs);
  return elements.length > 0 && elements.every((element) => element !== undefined)
    ? (elements as readonly Type[])
    : undefined;
}
