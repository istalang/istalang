/**
 * What the formatter lays out, comments and line breaks within brackets included, leaves a
 * function's normalized code alone (design §2: a reformat changes no fingerprint, site or key
 * spelled from it): the same function formatted wide and narrow, its calls, collections and
 * conditions wrapped or kept on a line.
 */

import fc from 'fast-check';
import { expect, it } from 'vitest';
import { parseText } from '../compiler/parser/parse.test-kit.ts';
import { normalizedCode } from '../compiler/syntax/tree/normalized-code.ts';
import { formatTextWithin } from './format.ts';

const source = [
  'fn total(first: Int, second: Int, third: Int) -> Int:',
  '  const parts = [first, second, third, first + second, second + third, first + third]',
  '  const doubled = parts.map(fn(each: Int) -> Int: each * 2 + first * second + third)',
  '  if first > second and second > third and parts.length() > 3 or doubled.length() == 0:',
  '    return combine(first, second, third, first + second, second + third, third + first)',
  '  else:',
  '    return 0',
  '',
  'fn combine(a: Int, b: Int, c: Int, d: Int, e: Int, f: Int) -> Int: a + b + c + d + e + f',
  '',
].join('\n');

const codesOf = (text: string) => {
  const tree = parseText(text);
  return tree.root.items.map((item) => normalizedCode(tree, item).text);
};

it('is the same however the formatter wraps the code', () => {
  const plain = codesOf(source);
  fc.assert(
    fc.property(fc.integer({ min: 12, max: 120 }), (width) => {
      const formatted = formatTextWithin(source, width);
      expect(formatted).toBeTypeOf('string');
      expect(codesOf(formatted ?? '')).toEqual(plain);
    }),
  );
});
