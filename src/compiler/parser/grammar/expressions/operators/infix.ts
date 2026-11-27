/**
 * Infix operator parselets, at the levels of syntax/expressions/operators/index.ts: binary
 * operators, `is`, `as` and `not in`. An operand an operator's entry refuses without parentheses,
 * such as `and` under `??`, is parsed but reported: the reader can't tell how far it reaches (§10.3).
 */

import type { Expression } from '../../../../syntax/expressions/index.ts';
import { isChainingOperator } from '../../../../syntax/expressions/operators/comparisons.ts';
import {
  type BinaryOperator,
  type BinaryOperatorEntry,
  binaryOperators,
} from '../../../../syntax/expressions/operators/index.ts';
import type { ChainedComparison } from '../../../../syntax/expressions/operators/nodes.ts';
import {
  operatorLevels,
  rightOperandLevel,
  tighterLevel,
} from '../../../../syntax/expressions/operators/precedence.ts';
import { parserDiagnostics } from '../../../diagnostics.ts';
import type { Parser } from '../../../parser.ts';
import type { InfixParselet } from '../parselet.ts';

export const isParselet: InfixParselet = {
  level: operatorLevels.is,
  parse(parser, left) {
    parser.cursor.advance();
    const kind = parser.cursor.eat('not') === undefined ? 'Is' : 'IsNot';
    const pattern = parser.pattern();
    return { kind, span: parser.spanFrom(parser.startOf(left)), subject: left, pattern };
  },
};

/**
 * `x as T` (§10.2). The type reads as far as the type grammar goes, `x as A | B` a union, but for a
 * `??` after it, which is the expression's (`x as Int? ?? 0`), never a doubled optional.
 */
export const upcastParselet: InfixParselet = {
  level: operatorLevels.upcast,
  parse(parser, left) {
    parser.cursor.advance();
    const type = parser.cursor.beforeClause('??', () => parser.type());
    return { kind: 'Upcast', span: parser.spanFrom(parser.startOf(left)), expression: left, type };
  },
};

export const removedFloorDivision: InfixParselet = {
  level: 'multiplicative',
  parse(parser, left) {
    const operator = parser.cursor.advance();
    parser.report(parserDiagnostics.removedFloorDivision(operator.span, operator.kind));
    parser.expression(tighterLevel('multiplicative'));
    return { kind: 'Invalid', span: parser.spanFrom(parser.startOf(left)) };
  },
};

export function binaryParselet(operator: BinaryOperator): InfixParselet {
  return {
    level: binaryOperators[operator].level,
    parse(parser, left) {
      parser.cursor.advance();
      return parseBinaryRest(parser, left, operator);
    },
  };
}

/** `not in`, starting at the `not` that follows an operand. */
export const notInParselet: InfixParselet = {
  level: binaryOperators['not in'].level,
  parse(parser, left) {
    parser.cursor.advance();
    parser.expect('in');
    return parseBinaryRest(parser, left, 'not in');
  },
};

/**
 * The right operand of `operator`, its operator just consumed, and the node they make: a `Binary`,
 * or a link added to a chain of comparisons.
 */
function parseBinaryRest(parser: Parser, left: Expression, operator: BinaryOperator): Expression {
  const entry: BinaryOperatorEntry = binaryOperators[operator];
  const right = parser.expression(rightOperandLevel(operator));
  reportMixed(parser, operator, entry.refusesUnparenthesized ?? [], [left, right]);
  const span = parser.spanFrom(parser.startOf(left));
  const chain = isChainingOperator(operator) ? comparisonsOf(left) : undefined;
  if (chain !== undefined && isChainingOperator(operator)) {
    return {
      kind: 'ChainedComparison',
      span,
      operands: [...chain.operands, right],
      operators: [...chain.operators, operator],
    };
  }
  return { kind: 'Binary', span, left, operator, right };
}

/**
 * The comparisons `node` makes, unparenthesized, which a further comparison extends into a chain.
 */
function comparisonsOf(
  node: Expression,
): Pick<ChainedComparison, 'operands' | 'operators'> | undefined {
  if (node.kind === 'ChainedComparison') {
    return node;
  }
  return node.kind === 'Binary' && isChainingOperator(node.operator)
    ? { operands: [node.left, node.right], operators: [node.operator] }
    : undefined;
}

/** Reports each operand of `operator` that uses one of `refused` without parentheses (§10.3). */
function reportMixed(
  parser: Parser,
  operator: BinaryOperator,
  refused: readonly string[],
  operands: readonly Expression[],
): void {
  for (const operand of operands) {
    if (operand.kind === 'Binary' && refused.includes(operand.operator)) {
      parser.report(
        parserDiagnostics.mixedOperators(
          parser.textSpanOf(operand.span),
          operator,
          operand.operator,
        ),
      );
    }
  }
}
