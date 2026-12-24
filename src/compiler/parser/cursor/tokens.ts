/** Lookahead over the scanned prefix. Both a completed file and a grammar-directed scan keep a
 * flat token list, with an end token for lookahead past the input. */
import { lastIndexAtMost } from '../../../foundation/structures/collections/sorted.ts';
import type { Span } from '../../../foundation/text/span.ts';
import type { Token, TokenKind } from '../../syntax/tokens/index.ts';

export interface Indentation {
  /** Recovery boundary offsets, keyed by the offset of each unpaired opening bracket. */
  readonly unclosedEnds: ReadonlyMap<number, number>;
  readonly columnOf: (token: Token) => number;
}

/** What stands in for the next token where a line break ends the current construct. */
interface LineBreak {
  readonly kind: 'lineBreak';
  /** Empty, just after the last token consumed. */
  readonly span: Span;
}

/** What the next token reads as where the cursor stands. */
export type CursorToken = Token | LineBreak;

/** Whether `kind` ends the line: a line break, or the end of the text, which ends its last line. */
export function endsLine(kind: TokenKind | 'lineBreak'): boolean {
  return kind === 'lineBreak' || kind === 'end';
}

const endOfNothing: Token = { kind: 'end', span: { start: 0, end: 0 }, firstOnLine: true };

export function tokenAt(tokens: readonly Token[], index: number): Token {
  return tokens[Math.min(index, tokens.length - 1)] ?? endOfNothing;
}

export function lineHeadOf(tokens: readonly Token[], offset: number): Token {
  let head = Math.max(
    lastIndexAtMost(tokens, (token) => token.span.start, offset),
    0,
  );
  while (head > 0 && tokens[head]?.firstOnLine === false) {
    head -= 1;
  }
  return tokens[head] ?? endOfNothing;
}

/** What remains when the first `>` of a glued punctuator closes type arguments. */
export const restAfterAngle: ReadonlyMap<TokenKind, '=' | '>' | '>='> = new Map([
  ['>=', '='],
  ['>>', '>'],
  ['>>=', '>='],
] as const);

/** A line at or left of the angle's own ends a type argument list unless its head closes it. */
export function endsAngleList(
  indentation: Indentation | undefined,
  tokens: readonly Token[],
  opener: number,
  head: Token,
): boolean {
  const angle = tokens[opener];
  if (indentation === undefined || angle === undefined || head.kind === '>') {
    return false;
  }
  const { columnOf } = indentation;
  return columnOf(head) <= columnOf(lineHeadOf(tokens, angle.span.start));
}
