/**
 * A lambda a call that can't be made was given is expected of the error type, its cause reported,
 * and so is what it gives (constructs/closures/lambdas.ts), so what only the call would have
 * bounded inside it settles to the error type, reporting nothing more (types/inference/system/);
 * a call an overload takes still reports what nothing infers.
 */

import { expect, it } from 'vitest';
import { reported } from '../../../check.test-kit.ts';

const declarations = [
  'struct Caught<E> { handler: fn(E) -> Int }',
  'fn catching<E>(esc handler: fn(E) -> Int) -> Caught<E>: Caught{handler}',
  'fn go(x: String, c: fn() -> Caught<Int>) -> Int: 0',
  'fn go(x: Bool, c: fn() -> Caught<Int>) -> Int: 0',
];

it('settles what only the call would have bounded in a lambda it was given, reporting nothing more', () => {
  const call = 'go(5, fn(): catching(fn(e): 0))';
  expect(reported([...declarations, `fn f() -> Int: ${call}`].join('\n'))).toEqual({
    codes: [5002],
    spanTexts: [call],
  });
});

/** Two overloads of `go`, neither taking a String, each taking a lambda whose parameter it infers. */
const inferring = [
  'fn go<E>(a: Int, g: fn(E) -> Int): ()',
  'fn go<E>(a: Bool, g: fn(E) -> Int): ()',
];

it.each([
  ['a literal', 'go("x", fn(e): 0)', [5002]],
  ['its parameter used', 'go("x", fn(e): e.foo())', [5002]],
  [
    'a call no overload takes inside',
    'go("x", fn(e): { const x = go("y", fn(z): 0); 0 })',
    [5002, 5002],
  ],
  ['a call an overload takes, which still infers nothing', 'go(1, fn(e): 0)', [5100]],
])('reports what only the call does of a lambda giving %s', (_name, call, codes) => {
  expect(reported([...inferring, `fn f(): ${call}`].join('\n')).codes).toEqual(codes);
});
