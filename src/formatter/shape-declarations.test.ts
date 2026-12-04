/**
 * A `shape` declaration prints as a struct declaration does (proposal 22, Rule 1; phases.md §5:
 * the declaration joins every hand list of declaration kinds): its comments stay in it, and a
 * blank line follows it once it takes several lines. Each case holds a struct beside it, so what
 * differs is the declaration kind alone.
 */

import { describe, expect, it } from 'vitest';
import { formatText } from './format.ts';

/** `text` formatted with its declaration `kind`, `struct` or `shape`. */
function formatted(kind: 'struct' | 'shape', text: string): string | undefined {
  return formatText(text.replaceAll('KIND', kind));
}

const long = ['abcdefghijklmnopqr'.split('').map((name) => `  ${name}: Int`)].flat().join('\n');

describe.each([['struct'], ['shape']] as const)('a %s declaration', (kind) => {
  it('keeps a comment before its first entry', () => {
    const text = 'KIND A:\n  # lead\n  a: Int\n';
    expect(formatted(kind, text)).toBe(text.replaceAll('KIND', kind));
  });

  it('keeps a comment after its last entry inside it', () => {
    const text = 'KIND A:\n  a: Int\n  # last\n';
    expect(formatted(kind, text)).toBe(text.replaceAll('KIND', kind));
  });

  it('is followed by a blank line once it takes several lines', () => {
    const text = `KIND A:\n${long}\nfn f() -> Int: 0\n`;
    expect(formatted(kind, text)).toBe(
      `KIND A:\n${long}\n\nfn f() -> Int: 0\n`.replaceAll('KIND', kind),
    );
  });

  it('prints a short one on a line', () => {
    expect(formatted(kind, 'KIND A:\n  a: Int\n  b: Int\n')).toBe(`${kind} A { a: Int, b: Int }\n`);
  });
});
