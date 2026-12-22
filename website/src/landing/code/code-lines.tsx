/** A program's lines, numbered, with the one the page is talking about marked. */

import type { ColoredPiece } from '../../code-blocks/colored-lines.ts';

export type Lines = readonly (readonly ColoredPiece[])[];

/** What marks a line: what is saved or waits, what runs, or what failed. */
export type Tone = 'ice' | 'amber' | 'error';

interface CodeLinesProps {
  readonly lines: Lines;
  /** The index of the marked line. */
  readonly marked?: number | undefined;
  readonly tone?: Tone | undefined;
}

export function CodeLines({ lines, marked, tone = 'ice' }: CodeLinesProps) {
  return (
    // Code wider than its box scrolls, so the keyboard must reach it.
    // biome-ignore lint/a11y/noNoninteractiveTabindex: a scrolling region needs focus.
    <pre class="code" tabIndex={0}>
      <code>
        {lines.map((pieces, index) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: a program's lines never move.
          <span key={index} class="code-line" data-tone={index === marked ? tone : undefined}>
            <span class="code-number" aria-hidden="true">
              {index + 1}
            </span>
            <span class="code-text">
              {pieces.map(({ text, color }, column) => (
                // biome-ignore lint/suspicious/noArrayIndexKey: nor do a line's pieces.
                <span key={column} style={color === undefined ? undefined : { color }}>
                  {text}
                </span>
              ))}
              {'\n'}
            </span>
          </span>
        ))}
      </code>
    </pre>
  );
}

/** The index of the one line of `lines` holding `text`: a program edited past an animation's words stops the build. */
export function lineWith(lines: Lines, text: string): number {
  const written = lines.map((pieces) => pieces.map((piece) => piece.text).join(''));
  const found = written.flatMap((line, index) => (line.includes(text) ? [index] : []));
  const [index] = found;
  if (index === undefined || found.length > 1) {
    throw new Error(`${found.length} lines of the program hold '${text}', where one must.`);
  }
  return index;
}
