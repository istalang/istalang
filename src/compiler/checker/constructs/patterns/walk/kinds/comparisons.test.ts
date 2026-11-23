/**
 * A field compared by an operator in a pattern (§11.3): one whose value, or whose `op_compare` call,
 * was reported where it was checked refuses its pattern, so its `match` reports nothing more.
 */

import { describe, expect, it } from 'vitest';
import { reported } from '../../../../check.test-kit.ts';
import { checkerDiagnostics } from '../../../../diagnostics/index.ts';

const { noFunctionNamed, operatorTypes } = checkerDiagnostics;

/** A `match` on a `Point` whose one case is `pattern`. */
function matching(pattern: string): string {
  return [
    'struct Point { x: Int, y: Int }',
    'fn f(p: Point) -> Int:',
    '  match p:',
    `    case ${pattern}: 1`,
  ].join('\n');
}

describe('a field compared by an operator', () => {
  it.each([
    ['an ordering no compare takes', 'Point{x < "s"}', operatorTypes.code],
    ['a value in error', 'Point{x == missing()}', noFunctionNamed.code],
    ['an ordering with a value in error', 'Point{x < missing()}', noFunctionNamed.code],
  ])('is refused by %s, its match reporting no case left', (_, pattern, code) => {
    expect(reported(matching(pattern)).codes).toEqual([code]);
  });
});
