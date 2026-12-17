/**
 * A braced block whose one item is a bracketed value, an array, a map or a comprehension
 * (expressions/branches.ts), hugs it, `{[` and `]}`, broken inside however short; one anywhere else
 * keeps to one line when it fits. A comment or annotation between the brackets keeps the block as
 * any other.
 */

import { describe, expect, it } from 'vitest';
import { lines, roundTripOf } from './format.test-kit.ts';
import { formatText } from './format.ts';

/** `body` as the statements of a function `f`, before one more, so the body keeps its lines. */
const inF = (...body: readonly string[]) =>
  lines('fn f(xs: Array<Int>):', ...body.map((line) => `  ${line}`), '  done()');

describe('a bracketed value a braced block holds alone', () => {
  it.each([
    ['a trailing lambda on one line', ['g() {[1, 2]}'], 'g {['],
    ['a trailing lambda with the array on its own line', ['g {', '  [1, 2]', '}'], 'g {['],
    ['a trailing lambda already hugging', ['g {[', '  1', '  2', ']}'], 'g {['],
    ['a block value', ['const x = {', '  [1, 2]', '}'], 'const x = {['],
  ])('hugs %s, one element per line', (_name, written, opening) => {
    expect(formatText(inF(...written))).toBe(inF(opening, '  1', '  2', ']}'));
  });

  it('keeps its own comments inside the brackets', () => {
    const text = inF('g {[', '  # l1', '  1', '  # l2', ']}');
    expect(formatText(text)).toBe(text);
  });

  it('hugs an array of one element and an empty one', () => {
    expect(formatText(inF('g {[1]}'))).toBe(inF('g {[', '  1', ']}'));
    expect(formatText(inF('g {[]}'))).toBe(inF('g {[]}'));
  });

  it('hugs a map the same way, entry per line, and keeps an empty one', () => {
    expect(formatText(inF('g {["a": 1, "b": 2]}'))).toBe(inF('g {[', '  "a": 1', '  "b": 2', ']}'));
    expect(formatText(inF('g {', '  ["a": 1]', '}'))).toBe(inF('g {[', '  "a": 1', ']}'));
    expect(formatText(inF('g {[:]}'))).toBe(inF('g {[:]}'));
  });

  it('hugs a comprehension, its body breaking only where it does not fit', () => {
    expect(formatText(inF('g {[for x in xs: [x, x]]}'))).toBe(
      inF('g {[', '  for x in xs: [x, x]', ']}'),
    );
    const long = 'a'.repeat(40);
    const text = inF(
      't(["Person", "Days"]) {[',
      '  for x in xs: [',
      `    text(x, ${long})`,
      `    text(\`\${x}\`, ${long})`,
      '  ]',
      ']}',
    );
    expect(formatText(text)).toBe(text);
  });

  it('hugs a nested one, each at its own level', () => {
    expect(formatText(inF('g {[h {[1, 2]}, 3]}'))).toBe(
      inF('g {[', '  h {[', '    1', '    2', '  ]}', '  3', ']}'),
    );
  });

  it.each([
    ['a comment before it', ['g {', '  # c', '  [1, 2]', '}']],
    ['a comment after it', ['g {', '  [1, 2] # c', '}']],
    ['a comment after the brace', ['g { # c', '  [1, 2]', '}']],
  ])('leaves a block with %s as it was', (_name, written) => {
    const text = inF(...written);
    expect(formatText(text)).toBe(text);
  });
});

describe('a bracketed value elsewhere', () => {
  it.each([
    'const a = [1, 2]',
    'g([1, 2])',
    'g { a; [1, 2] }',
    'g { [1, 2] + [3] }',
    'const m = ["a": 1]',
    'const c = [for x in xs: x]',
  ])('keeps %s on one line', (line) => {
    expect(formatText(inF(line))).toBe(inF(line));
  });
});

describe('hugged output', () => {
  it.each([
    inF('g() {[1, 2]}'),
    inF('const x = {', '  [h {[1]}, [2, 3]]', '}'),
    inF('g {["a": [1], "b": h {["c": 2]}]}'),
    inF('g {[for x in xs if x > 1: h {[x]}]}'),
    lines('fn f() -> Array<Int>:', '  if true: {', '    [1, 2]', '  }', '  else: []'),
    lines('fn f() -> Array<Int>:', '  if true:', '    @a', '    [1, 2]', '  else: []'),
    inF('g {', '  @a', '  [1, 2]', '}'),
  ])('round-trips and formats again unchanged: %s', (text) => {
    const { actual, expected, formatted } = roundTripOf(text);
    expect(actual).toEqual(expected);
    expect(formatText(formatted)).toBe(formatted);
  });
});
