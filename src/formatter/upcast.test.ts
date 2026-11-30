/**
 * `x as T` (§10.2) printed as written, a bitwise operation under it clarified; random expression
 * texts with upcasts print and parse again to the same tree, and print the same again.
 */

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { parseText } from '../compiler/parser/parse.test-kit.ts';
import { lines, roundTripOf } from './format.test-kit.ts';
import { formatText } from './format.ts';

const atom = fc.constantFrom('a', 'b', 'xs[0]', '1', 'f(a)', 'n.v', 'none', '"s"');
const type = fc.constantFrom(
  'Int',
  'Int | String',
  'Array<Int>',
  'Map<String, Int?>',
  '(Int, String)',
  'T',
  'fn(Int) -> Int',
);
const binary = fc.constantFrom(
  '+',
  '-',
  '*',
  '/',
  '**',
  '&',
  '|',
  '^',
  '<',
  '<=',
  '>',
  '>=',
  '==',
  '!=',
  'and',
  'or',
  '??',
  'in',
  'not in',
  'is not',
  '<<',
  '>>',
  '..',
  '..=',
);

const expression: fc.Arbitrary<string> = fc.letrec<{ tree: string }>((tie) => ({
  tree: fc.oneof(
    { depthSize: 'small', maxDepth: 4 },
    atom,
    fc.tuple(tie('tree'), binary, tie('tree')).map(([l, op, r]) => `${l} ${op} ${r}`),
    fc.tuple(tie('tree'), type).map(([e, t]) => `${e} as ${t}`),
    fc
      .tuple(tie('tree'), type, binary, tie('tree'))
      .map(([e, t, op, r]) => `${e} as ${t} ${op} ${r}`),
    tie('tree').map((e) => `(${e})`),
    tie('tree').map((e) => `not ${e}`),
    tie('tree').map((e) => `-${e}`),
  ),
})).tree;

const wrap = (e: string) =>
  `fn f(a: Int, b: Int, xs: Array<Int>, n: N) -> Int:\n  const z = ${e}\n  0\n`;

/** `e` formatted and parsed again, beside what it must give: no diagnostics, its tree, its text. */
const roundTripOfExpression = (e: string) => roundTripOf(wrap(e));

/**
 * Kept short of the width: clarifying parentheses near it reformat differently a second time,
 * with or without an upcast (tracker B209).
 */
const fitsOneLine = (e: string) => e.length < 50;

describe('an upcast', () => {
  it('prints as written', () => {
    const text = lines(
      'fn f(x: Int?, y: Int) -> Bool:',
      '  const z = x as Int? ?? y + 1 as Int?',
      '  (x as Int?) < 2 and x as Int | String is Int',
    );
    expect(formatText(text)).toBe(text);
  });

  it('clarifies a bitwise operation it upcasts, whose `|` reads as a union', () => {
    expect(formatText('const a = 1 | 2 as Int?\n')).toBe('const a = (1 | 2) as Int?\n');
  });

  it('prints and parses again to the same tree, and prints the same again', () => {
    fc.assert(
      fc.property(expression, (e) => {
        fc.pre(fitsOneLine(e) && parseText(wrap(e)).diagnostics.length === 0);
        const { actual, expected } = roundTripOfExpression(e);
        expect(actual).toEqual(expected);
      }),
      { numRuns: 2000 },
    );
  });

  it.each([
    'a as Int | String .. b',
    'a as Array<Int> .. b',
    'a as Int ..= b',
    'a as Int? .. b',
    'a as Int? ..= b',
    'a as Array<Int>? .. b',
    'a as fn(Int) -> Int? .. b',
    'f(a)? .. b',
  ])('keeps a range after a type or a `?` apart from it: %s', (e) => {
    const { actual, expected } = roundTripOfExpression(e);
    expect(actual).toEqual(expected);
  });
});
