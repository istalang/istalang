/** A program's lines, numbered, with the one the page is talking about marked. */

import type { Lines, Tone } from './lines.ts';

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
    <pre class="program" tabIndex={0}>
      <code>
        {lines.map((pieces, index) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: a program's lines never move.
          <span key={index} class="program-line" data-tone={index === marked ? tone : undefined}>
            <span class="program-number" aria-hidden="true">
              {index + 1}
            </span>
            <span class="program-text">
              {pieces.map(({ text, color }, column) => (
                // biome-ignore lint/suspicious/noArrayIndexKey: nor do a line's pieces.
                <span key={column} style={color === undefined ? undefined : { color }}>
                  {text}
                </span>
              ))}
            </span>
          </span>
        ))}
      </code>
    </pre>
  );
}
