/** Istalang code as lines of coloured pieces, for the landing's components to draw. */

import { coloredRanges } from '../../code-blocks/colored-ranges.ts';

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
