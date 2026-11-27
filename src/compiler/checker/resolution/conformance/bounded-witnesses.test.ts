/**
 * A witness search chooses between the overloads a call chooses between (§6.3, §8.2): a
 * candidate's bounds are judged within the search, and one bounded by a goal the search is running
 * yields, since its instantiation would never end.
 */

import { describe, expect, it } from 'vitest';
import { stdProgramOf } from '../../../binder/bind.test-kit.ts';
import { diagnosedAt } from '../../../compile.test-kit.ts';
import { reported } from '../../check.test-kit.ts';
import { checkerDiagnostics } from '../../diagnostics/index.ts';

const { endlessConformance, notConforming } = checkerDiagnostics;

// A witness is chosen between the overloads a call chooses between: a candidate whose found
// type arguments miss its bounds yields to one meeting them, judged on the goals the search runs,
// where a trait goal still being chosen counts as unmet (witnesses/witness-outcomes.ts).
describe('a witness among bounded overloads', () => {
  it('explains a wrong witness result using the arguments its matching prefix identified', () => {
    const main = [
      'trait Need { fn read(self: Self) -> (Int, String) }',
      'struct S {}',
      'fn read<T>(self: S) -> (T, Bool): panic("never")',
      'fn take<T is Need>(v: T) -> Int: 0',
      'fn f(s: S) -> Int: take(s)',
    ].join('\n');
    const { diagnostics } = diagnosedAt(stdProgramOf({ main }), 'main');
    expect(diagnostics.map(({ code, message }) => [code, message])).toEqual([
      [
        checkerDiagnostics.notConforming.code,
        "S doesn't satisfy Need: it needs 'read' giving (Int, String), where the one declared gives (Int, Bool).",
      ],
    ]);
  });

  const named = [
    'trait Named { fn name(self: Self) -> String }',
    'fn name<T is Stringable>(self: T) -> String: "bounded"',
    'fn name<U>(self: U) -> String: "any"',
    'fn use<N is Named>(x: N) -> String: x.name()',
  ];
  it.each([
    ['1.name()', 'a call'],
    ['use(1)', 'a witness for a type meeting the bound'],
    ['use(fn () -> Int: 1)', 'a witness for a type missing the bound'],
  ])('%s chooses as %s', (expression) => {
    expect(reported([...named, `fn main() -> String: ${expression}`].join('\n')).codes).toEqual([]);
  });

  // A candidate bounded by the goal its search runs would be a witness cycle never ending, so
  // its bound counts as unmet there and the other candidate is the witness.
  const recursive = [
    'trait Rec { fn act(self: Self) -> Int }',
    'fn act<T is Rec>(self: T) -> Int: 0',
    'fn act<U is Stringable>(self: U) -> Int: 1',
    'fn use<R is Rec>(x: R) -> Int: x.act()',
  ];
  const mutual = [
    'trait A { fn a(self: Self) -> Int }',
    'trait B { fn b(self: Self) -> Int }',
    'fn a<T is B>(self: T) -> Int: 0',
    'fn a(self: Int) -> Int: 1',
    'fn b<T is A>(self: T) -> Int: 0',
    'fn b(self: Int) -> Int: 1',
    'fn use<R is A>(x: R) -> Int: x.a()',
  ];
  it.each([
    ['use(1)', 'a recursive trait', recursive, []],
    ['use(fn () -> Int: 1)', 'a recursive trait', recursive, [notConforming.code]],
    ['use(1)', 'mutually requiring traits', mutual, []],
    ['use("x")', 'mutually requiring traits', mutual, [endlessConformance.code]],
  ])('%s ends on %s', (expression, _name, declarations, codes) => {
    const text = [...declarations, `fn main() -> Int: ${expression}`].join('\n');
    expect(reported(text).codes).toEqual(codes);
  });
});
