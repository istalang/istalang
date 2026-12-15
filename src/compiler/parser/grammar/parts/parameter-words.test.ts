/**
 * Parameter words (§6.1, §6.4) and `confined` (§9): `mut` and `esc` before a parameter's name or a
 * function type's item, in any order, `confined` on a function's or a requirement's head; each
 * stays a name anywhere else. What a misplaced or repeated one reports is a conformance test
 * (test/conformance/06-functions/01-function-declarations/).
 */

import { describe, expect, it } from 'vitest';
import { reportedNothing } from '../../../../foundation/diagnostics/diagnostic.test-kit.ts';
import type { FunctionDeclaration } from '../../../syntax/declarations/functions.ts';
import type { Parameter } from '../../../syntax/expressions/closures/parameters.ts';
import { nodesUnder } from '../../../syntax/tree/traversal.ts';
import { lines, parseText, reported } from '../../parse.test-kit.ts';

/** Each parameter `text` declares, with the words it writes. */
function wordsOf(text: string): readonly string[] {
  const tree = parseText(text);
  return nodesUnder(tree, tree.root)
    .filter((node): node is Parameter => node.kind === 'Parameter')
    .map(({ words }) => `${words?.mut === true ? 'mut ' : ''}${words?.esc === true ? 'esc' : ''}`);
}

describe('parameter words (§6.1)', () => {
  it('stand before a name or a pattern, in any order', () => {
    const text = lines(
      'fn f(mut xs: Array<Int>, esc o: Order, mut esc p: P, esc mut q: Q, r: R): ()',
      'fn g(mut esc Point{x, y}): ()',
      'fn h(xs: Array<Int>) -> Int: xs.reduce(0, fn(mut acc, x): acc + x)',
    );
    expect(reported('module', text)).toEqual(reportedNothing);
    expect(wordsOf(text)).toEqual([
      'mut ',
      'esc',
      'mut esc',
      'mut esc',
      '',
      'mut esc',
      '',
      'mut ',
      '',
    ]);
  });

  it("stand before a function type's items, and an Fn's tuple items", () => {
    expect(reported('type', 'fn(mut A, esc T, mut esc fn(Int)) -> A')).toEqual(reportedNothing);
    expect(reported('type', 'Fn<(mut A, esc T), A>')).toEqual(reportedNothing);
  });

  it('stay names wherever nothing follows them that they could modify', () => {
    const text = lines(
      'fn mut() -> Int: 1',
      'fn f(mut: Int, esc) -> Int: mut',
      'fn g(mut = 1): ()',
      'fn h(x: fn(mut) -> esc): ()',
      'fn main():',
      '  let esc = 1',
      '  let confined = esc + 1',
      '  _ = mut(confined)',
    );
    expect(reported('module', text)).toEqual(reportedNothing);
    expect(wordsOf(text).every((words) => words === '')).toBe(true);
  });

  it('stand before an array pattern set apart', () => {
    expect(wordsOf('fn f(mut [a, b]: Array<Int>): ()')).toEqual(['mut ']);
  });
});

describe('confined (§9)', () => {
  it("stands on a function's, an extern's and a requirement's head", () => {
    const text = lines(
      'confined fn f(x: Int) -> Int: x',
      'confined extern fn push<T>(self: &Array<T>, esc item: T)',
      'trait Sized:',
      '  confined fn size(self: Self) -> Int',
      'fn main():',
      '  confined fn local() -> Int: 1',
      '  _ = local()',
    );
    expect(reported('module', text)).toEqual(reportedNothing);
    const tree = parseText(text);
    const confined = nodesUnder(tree, tree.root)
      .filter((node): node is FunctionDeclaration => node.kind === 'FunctionDeclaration')
      .map((declaration) => declaration.isConfined);
    expect(confined).toEqual([true, true, true, false, true]);
  });
});
