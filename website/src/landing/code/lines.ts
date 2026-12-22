/** A program's lines, as the landing's components draw and point at them. */

import type { ColoredPiece } from './colored-lines.ts';

export type Lines = readonly (readonly ColoredPiece[])[];

/** What marks a line: what is saved or waits, what runs, or what failed. */
export type Tone = 'ice' | 'amber' | 'error';

/**
 * The index of the one line of `lines` holding `text`: a
 * program edited past an animation's words stops the build.
 */
export function lineWith(lines: Lines, text: string): number {
  const written = lines.map((line) => line.map((piece) => piece.text).join(''));
  const found = written.flatMap((each, at) => (each.includes(text) ? [at] : []));
  const [index] = found;
  if (index === undefined || found.length > 1) {
    throw new Error(`${found.length} lines of the program hold '${text}', where one must.`);
  }
  return index;
}
