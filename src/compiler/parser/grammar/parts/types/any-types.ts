/**
 * `any(…)` (§8.3): the operands its one operand joins by `&`, each as written
 * (grammar/parts/types/conditions.ts): traits, shapes and struct types, which the checker takes as
 * the traits they convert to.
 */

import type { AnyType } from '../../../../syntax/types/any-types.ts';
import type { TypeNode } from '../../../../syntax/types/index.ts';
import { parserDiagnostics } from '../../../diagnostics.ts';
import type { Parser } from '../../../parser.ts';
import { parseJoined, type UnionReport } from './conditions.ts';
import { parseOperands } from './operands.ts';

/** The operands `any(…)` holds, joined by `&`: `A & B` in `any(A & B)`. */
function parseOperandsOfAny(parser: Parser): TypeNode[] {
  const unionOf: UnionReport = (span, members) =>
    parserDiagnostics.unionInsideAny(span, members.map((member) => `any(${member})`).join(' | '));
  return parseJoined(parser, unionOf);
}

/**
 * `any(X)` or `any(A & B)`, at `any`: the operands its one operand joins by `&`. `any(A, B)` is
 * reported, and read as `any(A & B)`.
 */
export function parseCalledAnyType(parser: Parser): AnyType {
  const { start } = parser.cursor.advance().span;
  const operands = parseOperands(
    parser,
    start,
    () => parseOperandsOfAny(parser),
    (given) => {
      const written = given.flat().map((operand) => parser.textOfNode(operand));
      return `any(${written.length === 0 ? 'X' : written.join(' & ')})`;
    },
  );
  const joined = operands.flat();
  return {
    kind: 'AnyType',
    span: parser.spanFrom(start),
    form: 'call',
    operands: joined.length === 0 ? [parser.placeholder()] : joined,
  };
}
