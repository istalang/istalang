/** A program's lines, as the landing's components draw and point at them. */

import type { ColoredPiece } from './colored-lines.ts';

export type Lines = readonly (readonly ColoredPiece[])[];

/** What marks a line: what is saved or waits, what runs, or what failed. */
export type Tone = 'ice' | 'amber' | 'error';

/**
 * The line of `lines` each of `words` stands in, by its words. A component finds all it will ever
 * point at before it draws any state, so drawing it once, as the build does, finds a program edited
 * past an animation's words, whichever moment they are for.
 */
export function marksIn(lines: Lines, words: readonly string[]): ReadonlyMap<string, number> {
  const written = lines.map((line) => line.map(({ text }) => text).join(''));
  return new Map(
    words.map((each) => {
      const [found, ...others] = written.flatMap((line, at) => (line.includes(each) ? [at] : []));
      if (found === undefined || others.length > 0) {
        const count = found === undefined ? 'No line' : `${others.length + 1} lines`;
        throw new Error(`${count} of the program: '${each}', where one must hold it.`);
      }
      return [each, found];
    }),
  );
}
