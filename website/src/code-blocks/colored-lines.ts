/** Istalang code as lines of coloured pieces, from the compiler's own reading of it. */

import { highlight } from 'istalang/documentation';
import { tokenColors } from './token-colors.ts';

/** A piece of a line: its columns, and its colour. */
export interface ColoredRange {
  readonly start: number;
  readonly end: number;
  readonly color: string;
}

/** The coloured ranges of each line of `code`; a token over several lines gives one in each. */
export function coloredRanges(code: string): readonly (readonly ColoredRange[])[] {
  const spans = highlight(code);
  let lineStart = 0;
  return code.split('\n').map((line) => {
    const start = lineStart;
    const end = start + line.length;
    lineStart = end + 1;
    return spans
      .filter(({ span }) => span.start < end && span.end > start)
      .map(({ span, type }) => ({
        start: Math.max(span.start, start) - start,
        end: Math.min(span.end, end) - start,
        color: tokenColors[type],
      }));
  });
}

/** A piece of a line of code, and its colour; undefined for space and punctuation. */
export interface ColoredPiece {
  readonly text: string;
  readonly color?: string;
}

/** `code` as lines of pieces that together hold all its text, for a component to draw. */
export function coloredLines(code: string): readonly (readonly ColoredPiece[])[] {
  const ranges = coloredRanges(code);
  return code.split('\n').map((line, index) => {
    const pieces: ColoredPiece[] = [];
    let drawn = 0;
    for (const { start, end, color } of ranges[index] ?? []) {
      if (start > drawn) {
        pieces.push({ text: line.slice(drawn, start) });
      }
      pieces.push({ text: line.slice(start, end), color });
      drawn = end;
    }
    return drawn < line.length ? [...pieces, { text: line.slice(drawn) }] : pieces;
  });
}
