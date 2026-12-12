/**
 * Parameter words (§6.1, §6.4) and `confined` (§9): `mut` and `esc` before a parameter's name or a
 * function type's item, in any order, `confined` on a function's or a requirement's head; each
 * stays a name anywhere else, and a misplaced or repeated one costs one diagnostic naming it.
 */

import { describe, expect, it } from 'vitest';
import {
  reportedNothing,
  reportedOnce,
} from '../../../../foundation/diagnostics/diagnostic.test-kit.ts';
import type { FunctionDeclaration } from '../../../syntax/declarations/functions.ts';
import type { Parameter } from '../../../syntax/expressions/closures/parameters.ts';
import { nodesUnder } from '../../../syntax/tree/traversal.ts';
import { parserDiagnostics } from '../../diagnostics.ts';
import { lines, parseText, reported } from '../../parse.test-kit.ts';

const { misplacedModifier, misplacedParameterWords, referenceWords, repeatedParameterWord } =
  parserDiagnostics;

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

  it('report a repeated word once', () => {
    expect(reported('module', 'fn f(mut esc mut x: T): ()')).toEqual(
      reportedOnce(repeatedParameterWord.code, 'mut'),
    );
  });

  it("report words on a parameter's type, or a grouped type", () => {
    expect(reported('module', 'fn f(x: mut T): ()')).toEqual(
      reportedOnce(misplacedParameterWords.code, 'mut'),
    );
    expect(reported('type', 'fn((esc T)) -> T')).toEqual(
      reportedOnce(misplacedParameterWords.code, 'esc'),
    );
  });

  it('report words on a rest parameter, which collects its arguments', () => {
    expect(reported('module', 'fn f(mut ...xs: Array<Int>): ()')).toEqual(
      reportedOnce(misplacedParameterWords.code, 'mut'),
    );
  });

  it('stand before an array pattern set apart', () => {
    expect(wordsOf('fn f(mut [a, b]: Array<Int>): ()')).toEqual(['mut ']);
  });

  it('report words on a reference', () => {
    expect(reported('module', 'fn f(mut x: &T): ()')).toEqual(
      reportedOnce(referenceWords.code, 'mut'),
    );
    expect(reported('type', 'fn(esc &T)')).toEqual(reportedOnce(referenceWords.code, 'esc'));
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

  it("doesn't modify a lambda", () => {
    expect(reported('expression', 'confined fn(x): x')).toEqual(
      reportedOnce(misplacedModifier.code, 'confined'),
    );
  });
});
