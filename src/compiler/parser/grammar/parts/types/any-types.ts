/**
 * `any(…)` (§8.3): the traits its one operand joins by `&`, read as a condition's bounds after `is`
 * are (grammar/parts/types/conditions.ts). `any` takes traits alone, so shape braces there are read
 * whole, so recovery goes on past them, then reported (`traitOnly`).
 */

import type { AnyType } from '../../../../syntax/types/any-types.ts';
import type { TypeNode } from '../../../../syntax/types/index.ts';
import { parserDiagnostics } from '../../../diagnostics.ts';
import type { Parser } from '../../../parser.ts';
import { parseJoined, type UnionReport } from './conditions.ts';
import { parseOperands } from './operands.ts';

/** The traits `any(…)` holds, joined by `&` as after `is`: `A & B` in `any(A & B)`. */
function parseTraitsOfAny(parser: Parser): TypeNode[] {
  const unionOf: UnionReport = (span, members) =>
    parserDiagnostics.unionInsideAny(span, members.map((member) => `any(${member})`).join(' | '));
  return parseJoined(parser, unionOf).map((operand) => traitOnly(parser, operand));
}

/**
 * `operand` where `any` takes it, which takes traits alone: shape braces are reported once, and a
 * placeholder, which nothing reports again, stands for them.
 */
export function traitOnly(parser: Parser, operand: TypeNode): TypeNode {
  if (operand.kind !== 'Fields' || !operand.isStruct) {
    return operand;
  }
  parser.report(parserDiagnostics.structConstraintAfterAny(parser.textSpanOf(operand.span)));
  return parser.placeholder();
}

/**
 * `any(X)` or `any(A & B)`, at `any`: the traits its one operand joins by `&`. `any(A, B)` is
 * reported, and read as `any(A & B)`.
 */
export function parseCalledAnyType(parser: Parser): AnyType {
  const { start } = parser.cursor.advance().span;
  const operands = parseOperands(
    parser,
    start,
    () => parseTraitsOfAny(parser),
    (given) => {
      const written = given.flat().map((trait) => parser.textOfNode(trait));
      return `any(${written.length === 0 ? 'X' : written.join(' & ')})`;
    },
  );
  const traits = operands.flat();
  return {
    kind: 'AnyType',
    span: parser.spanFrom(start),
    form: 'call',
    traits: traits.length === 0 ? [parser.placeholder()] : traits,
  };
}
