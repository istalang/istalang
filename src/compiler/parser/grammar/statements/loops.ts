/**
 * Loops (§11.1): `for x in xs: …`, whose targets destructure as a declaration's do, a field loop
 * `for key, value in ...x: …` or `for K in keyof(S): …`, which what follows `in` tells apart
 * (parts/field-headers.ts), and `while c: …`,
 * each maybe after a label, `outer: for …`, which `break outer` and `continue outer` name. All
 * are statements of type unit, so they are not expressions.
 *
 * A name and `:` before anything else is a misplaced label: nothing else at the start of
 * a statement reads so. It is reported, and the statement after it parsed as if it weren't there.
 */

import type { Statement } from '../../../syntax/statements/index.ts';
import type { FieldLoop, For, While } from '../../../syntax/statements/loops.ts';
import type { Identifier, Invalid } from '../../../syntax/tree/node.ts';
import { endsLine } from '../../cursor/tokens.ts';
import { parserDiagnostics } from '../../diagnostics.ts';
import type { Parser } from '../../parser.ts';
import { parseHeaderBody } from '../parts/bodies/blocks.ts';
import { parseConditionBody } from '../parts/bodies/conditions.ts';
import { atFieldLoopSource, parseFieldLoopHeaderAfter } from '../parts/field-headers.ts';
import { parseTargets } from '../parts/names.ts';

export function parseFor(parser: Parser): For | FieldLoop {
  return parseForAfter(parser, parser.cursor.token.span.start, undefined);
}

export function parseWhile(parser: Parser): While {
  return parseWhileAfter(parser, parser.cursor.token.span.start, undefined);
}

/** Whether a label stands at the cursor: a name and `:`. */
export function atLabel(parser: Parser): boolean {
  return parser.cursor.at('identifier') && parser.cursor.kindAt(1) === ':';
}

/**
 * A labelled loop, starting at the label. A label before
 * anything else is reported, and `statement` parses what follows it.
 */
export function parseLabelled(
  parser: Parser,
  statement: () => Statement | Invalid,
): Statement | Invalid {
  const label = parser.identifier('a label');
  const start = parser.startOf(label);
  const labelled = parser.cursor.kindAt(1);
  if (endsLine(labelled)) {
    parser.report(parserDiagnostics.misplacedLabel(parser.textSpanOf(label.span), label.text));
    parseHeaderBody(parser, start);
    return { kind: 'Invalid', span: parser.spanFrom(start) };
  }
  parser.expect(':');
  if (labelled === 'for') {
    return parseForAfter(parser, start, label);
  }
  if (labelled === 'while') {
    return parseWhileAfter(parser, start, label);
  }
  parser.report(parserDiagnostics.misplacedLabel(parser.textSpanFrom(start)));
  return statement();
}

function parseForAfter(
  parser: Parser,
  start: number,
  label: Identifier | undefined,
): For | FieldLoop {
  parser.cursor.advance();
  const targets = parseTargets(parser);
  if (atFieldLoopSource(parser)) {
    const header = parseFieldLoopHeaderAfter(parser, start, targets);
    const body = parseHeaderBody(parser, start);
    return { kind: 'FieldLoop', span: parser.spanFrom(start), label, header, body };
  }
  parser.expect('in');
  const iterable = parser.expression();
  const body = parseConditionBody(parser, start, iterable);
  return { kind: 'For', span: parser.spanFrom(start), label, targets, iterable, body };
}

function parseWhileAfter(parser: Parser, start: number, label: Identifier | undefined): While {
  parser.cursor.advance();
  const condition = parser.expression();
  const body = parseConditionBody(parser, start, condition);
  return { kind: 'While', span: parser.spanFrom(start), label, condition, body };
}
