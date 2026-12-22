/** Where each colour of a line of Istalang code goes, by the compiler's own reading of it. */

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
