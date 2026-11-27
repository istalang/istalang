/**
 * Range parselets (§10.3): `a..b` and `a..=b`, ranges open at the start (`..b`), and a step after
 * `by`. `..` without an end is the open range `a..`; `..=` always needs one.
 */

import type { Expression } from '../../../../syntax/expressions/index.ts';
import type { Range } from '../../../../syntax/expressions/operators/nodes.ts';
import {
  operatorLevels,
  tighterLevel,
} from '../../../../syntax/expressions/operators/precedence.ts';
import type { Parser } from '../../../parser.ts';
import { continues } from '../../layout/item-breaks.ts';
import type { InfixParselet, PrefixParselet } from '../parselet.ts';
import { advancePrefix } from './prefix.ts';

/** `..b` and `..=b`, ranges open at the start. */
export const parseOpenRange: PrefixParselet = (parser, minLevel) => {
  const isInclusive = parser.cursor.at('..=');
  const { start } = advancePrefix(parser, operatorLevels.range, minLevel);
  return parseRangeRest(parser, start, undefined, isInclusive);
};

/** A range's end and `by` step, after its `..` or `..=`. */
function parseRangeRest(
  parser: Parser,
  start: number,
  first: Expression | undefined,
  isInclusive: boolean,
): Range {
  const end = parseRangeEnd(parser, isInclusive);
  const step = parser.atWord('by') ? parseRangeStep(parser) : undefined;
  return { kind: 'Range', span: parser.spanFrom(start), start: first, isInclusive, end, step };
}

/**
 * A range's end, unless `by` follows the `..` at once (`by` is a word only a range reads), or an
 * item of the enclosing list starts on the next line.
 */
function parseRangeEnd(parser: Parser, isInclusive: boolean): Expression | undefined {
  if (continues(parser) && parser.startsExpression() && !parser.atWord('by')) {
    return parser.expression(tighterLevel(operatorLevels.range));
  }
  return isInclusive ? parser.missing('the end of an inclusive range') : undefined;
}

/** `by step`, binding as a range's end does. */
function parseRangeStep(parser: Parser): Expression {
  parser.cursor.advance();
  return parser.expression(tighterLevel(operatorLevels.range));
}

export function rangeParselet(isInclusive: boolean): InfixParselet {
  return {
    level: operatorLevels.range,
    parse(parser, left) {
      parser.cursor.advance();
      return parseRangeRest(parser, parser.startOf(left), left, isInclusive);
    },
  };
}
