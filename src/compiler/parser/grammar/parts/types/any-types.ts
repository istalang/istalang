/**
 * `any(…)` (§8.3): the operands its one operand joins by `&`, each kept as written so the formatter
 * prints them back: traits, shapes and struct types, which the checker takes as the traits they
 * convert to. A union of them is reported once, suggesting a union of `any`s.
 */

import type { AnyType } from '../../../../syntax/types/any-types.ts';
import type { TypeNode } from '../../../../syntax/types/index.ts';
import { parserDiagnostics } from '../../../diagnostics.ts';
import type { Parser } from '../../../parser.ts';
import { continues, eatContinuing } from '../../layout/item-breaks.ts';
import { parseOperands } from './operands.ts';

/**
 * The operands `any(…)` holds, joined by `&`: `A & B` in `any(A & B)`; a placeholder stands for a
 * union of them.
 */
function parseOperandsOfAny(parser: Parser): TypeNode[] {
  const { start } = parser.cursor.token.span;
  const operands = parseMeet(parser);
  if (!(continues(parser) && parser.cursor.at('|'))) {
    return operands;
  }
  const members = [parser.textOf({ span: parser.textSpanFrom(start) })];
  while (eatContinuing(parser, '|') !== undefined) {
    const member = parser.cursor.token.span.start;
    parseMeet(parser);
    members.push(parser.textOf({ span: parser.textSpanFrom(member) }));
  }
  const suggested = members.map((member) => `any(${member})`).join(' | ');
  parser.report(parserDiagnostics.unionInsideAny(parser.textSpanFrom(start), suggested));
  return [parser.placeholder()];
}

/** Operands `&` joins, each as written, below the meet's level. */
function parseMeet(parser: Parser): TypeNode[] {
  const operands = [parser.type('difference')];
  while (eatContinuing(parser, '&') !== undefined) {
    operands.push(parser.type('difference'));
  }
  return operands;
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
