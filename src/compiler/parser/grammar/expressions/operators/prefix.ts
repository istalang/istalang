/**
 * Prefix operator parselets, at the levels of syntax/expressions/operators/index.ts: unary
 * operators, dereferences, `await` and references. Infix ones are in infix.ts, ranges in ranges.ts.
 *
 * A prefix operator's operand parses at the operator's own level, so `not not a` and `- -a` nest. A
 * prefix operator that binds more loosely than the operand position it stands in (`a == not b`, `a
 * + ..b`) is still parsed, so the tree shows what was written, but it is reported: the reader can't
 * tell how far it reaches.
 */

import type { Reference } from '../../../../syntax/expressions/calls/index.ts';
import type { Expression } from '../../../../syntax/expressions/index.ts';
import {
  type BinaryOperatorEntry,
  binaryOperators,
  type UnaryOperator,
  unaryOperators,
} from '../../../../syntax/expressions/operators/index.ts';
import {
  bindingPower,
  operatorLevels,
  type PrecedenceLevel,
} from '../../../../syntax/expressions/operators/precedence.ts';
import { parserDiagnostics } from '../../../diagnostics.ts';
import type { Parser } from '../../../parser.ts';
import { parseSelectFrom } from '../branches.ts';
import type { PrefixParselet } from '../parselet.ts';

/** A prefix operator just consumed: where it starts, and how it is spelled. */
interface Prefix {
  readonly start: number;
  readonly spelling: string;
}

/** Consumes a prefix operator, reporting it if it binds looser than its position allows. */
export function advancePrefix(
  parser: Parser,
  level: PrecedenceLevel,
  minLevel: PrecedenceLevel,
): Prefix {
  const token = parser.cursor.advance();
  if (bindingPower(level) < bindingPower(minLevel)) {
    parser.report(parserDiagnostics.operatorNeedsParentheses(token.span, token.kind));
  }
  return { start: token.span.start, spelling: token.kind };
}

/**
 * The operand of `prefix`, at the operator's own level, so `- -a` nests; reported when it is an
 * operator a prefix may not stand directly before (§10.3). Only the tight prefixes can be read
 * either way: `not a ** b` can only be `not (a ** b)`.
 */
function prefixOperand(parser: Parser, prefix: Prefix, level: PrecedenceLevel): Expression {
  const operand = parser.expression(level);
  if (operand.kind === 'Binary' && level === 'prefix') {
    const entry: BinaryOperatorEntry = binaryOperators[operand.operator];
    if (entry.refusesPrefixedLeft === true) {
      parser.report(
        parserDiagnostics.prefixBeforePower(parser.textSpanFrom(prefix.start), prefix.spelling),
      );
    }
  }
  return operand;
}

/** A prefix operator building a `Unary` node. */
export function unaryParselet(operator: UnaryOperator): PrefixParselet {
  const { level } = unaryOperators[operator];
  return (parser, minLevel) => {
    const prefix = advancePrefix(parser, level, minLevel);
    const operand = prefixOperand(parser, prefix, level);
    return { kind: 'Unary', span: parser.spanFrom(prefix.start), operator, operand };
  };
}

export const parseDereference: PrefixParselet = (parser, minLevel) => {
  const prefix = advancePrefix(parser, operatorLevels.dereference, minLevel);
  const operand = prefixOperand(parser, prefix, operatorLevels.dereference);
  return {
    kind: 'Dereference',
    span: parser.spanFrom(prefix.start),
    operator: '*',
    operand,
    isOptional: false,
  };
};

/**
 * `**x` before an operand: the value behind the value behind `x`, two dereferences in one token.
 */
export const parseDoubleDereference: PrefixParselet = (parser, minLevel) => {
  const { start } = advancePrefix(parser, operatorLevels.dereference, minLevel);
  const operand = prefixOperand(parser, { start, spelling: '*' }, operatorLevels.dereference);
  const inner: Expression = {
    kind: 'Dereference',
    span: parser.anchor({ start: start + 1, end: parser.textSpanOf(operand.span).end }),
    operator: '*',
    operand,
    isOptional: false,
  };
  return {
    kind: 'Dereference',
    span: parser.spanFrom(start),
    operator: '*',
    operand: inner,
    isOptional: false,
  };
};

export const parseAwait: PrefixParselet = (parser, minLevel) => {
  const prefix = advancePrefix(parser, operatorLevels.await, minLevel);
  if (parser.cursor.at('select')) {
    return parseSelectFrom(parser, prefix.start, true);
  }
  const operand = prefixOperand(parser, prefix, operatorLevels.await);
  return { kind: 'Await', span: parser.spanFrom(prefix.start), operand };
};

/** `&x`, starting at the `&`. Only a call argument may be one; the caller decides. */
export function parseReference(parser: Parser): Reference {
  const { start } = parser.cursor.advance().span;
  const expression = parser.expression(operatorLevels.reference);
  return { kind: 'Reference', span: parser.spanFrom(start), expression };
}

/** `&x` anywhere a call argument doesn't start (§7.3). */
export const parseMisplacedReference: PrefixParselet = (parser) => {
  const reference = parseReference(parser);
  parser.report(parserDiagnostics.misplacedReference(parser.textSpanOf(reference.span)));
  return reference;
};
