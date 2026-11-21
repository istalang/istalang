/**
 * A literal written in place (§4.3) read as its literal type, which resolving a written type, a
 * pattern and an `==` operand each ask of an expression.
 */

import type { Expression } from '../../../syntax/expressions/index.ts';
import { signedNumberOf } from '../../../syntax/expressions/literals/numbers.ts';
import type { LiteralType } from '../type/index.ts';
import { literalType } from '../type/primitives.ts';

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
