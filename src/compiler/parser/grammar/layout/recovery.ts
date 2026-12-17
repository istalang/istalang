/**
 * Error recovery inside bracketed constructs, lists (lists.ts) and blocks (index.ts), and what
 * separates a block's items on one line.
 *
 * Recovery:
 * - It skips to the next separator, a line break separating a list's items, the construct's
 *   closer, or a line break ending its region.
 * - It never consumes a closer that belongs to an enclosing bracket, so one bad list can't swallow
 *   the code after it.
 * - Nested bracket groups inside skipped tokens are skipped whole.
 * - Skipped tokens become an Invalid node in the list, after one diagnostic. When the item itself
 *   already reported the problem, no second diagnostic is added.
 * Each loop iteration consumes a token or stops, so parsing always terminates.
 */

import { type Closer, isBracketOpener } from '../../../syntax/tokens/lexical/brackets.ts';
import type { Invalid } from '../../../syntax/tree/node.ts';
import type { CursorKind } from '../../cursor/index.ts';
import type { Parser } from '../../parser.ts';

/**
 * What separates two items of a block on one line (grammar/layout/index.ts): `;` between
 * statements, `,` between a list's items, and only a line break between cases (§2.1).
 */
export type ItemSeparator = ';' | ',' | 'lineBreak';

/**
 * After an item of a block (grammar/layout/index.ts): reports and skips whatever stands before the
 * next separator or the end of the region, unless an error since `reported` already explains it.
 * Where `separator` separates items, the other kind stops the skip too: layout reports it as
 * misplaced, so one wrong separator costs one diagnostic.
 */
export function skipToSeparator(
  parser: Parser,
  reported: number,
  separator: ItemSeparator,
): Invalid[] {
  const stops: readonly CursorKind[] = separator === 'lineBreak' ? [] : [';', ','];
  if (stops.includes(parser.cursor.kind) || atRegionEnd(parser)) {
    return [];
  }
  const closer = describeCloser(parser.cursor.closer);
  const expected =
    separator === 'lineBreak'
      ? `a line break or ${closer}`
      : `'${separator}', a line break or ${closer}`;
  return skipUnexpected(parser, reported, expected, () => stops.includes(parser.cursor.kind));
}

/**
 * Whether the next token ends the current region: its closer, an enclosing closer, a line break, or
 * the end.
 */
export function atRegionEnd(parser: Parser): boolean {
  const { cursor } = parser;
  const { kind } = cursor;
  return (
    kind === cursor.closer || kind === 'end' || kind === 'lineBreak' || cursor.closesEnclosing(kind)
  );
}

export function describeCloser(closer: Closer | undefined): string {
  return closer === undefined ? 'the end' : `'${closer}'`;
}

/**
 * Reports what stands where `expected` should (unless an error since `reported` already explains
 * it) and skips it, up to where `isStop` holds or the end of the region. Returns the skipped
 * tokens as an Invalid node.
 */
export function skipUnexpected(
  parser: Parser,
  reported: number,
  expected: string,
  isStop: () => boolean,
): Invalid[] {
  if (parser.diagnostics.length === reported) {
    parser.reportExpected(expected);
  }
  return skipTo(parser, isStop);
}

/**
 * Skips tokens, a bracket group at a time, up to one of `stops` or the end of the region; returns
 * them as an Invalid node. While speculating, nothing is skipped: the attempt breaks.
 */
export function skipUntil(parser: Parser, stops: readonly CursorKind[]): Invalid[] {
  return skipTo(parser, () => stops.includes(parser.cursor.kind));
}

/** `skipUntil`, up to where `isStop` holds; tokens to skip break what is being parsed. */
function skipTo(parser: Parser, isStop: () => boolean): Invalid[] {
  if (isStop() || atRegionEnd(parser)) {
    return [];
  }
  parser.noteBroken();
  if (parser.isSpeculating) {
    return [];
  }
  const { cursor } = parser;
  const { start } = cursor.token.span;
  do {
    if (isBracketOpener(cursor.kind)) {
      cursor.skipGroup();
    } else {
      cursor.advance();
    }
  } while (!(isStop() || atRegionEnd(parser)));
  return [{ kind: 'Invalid', span: parser.spanFrom(start) }];
}
