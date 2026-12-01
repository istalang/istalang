/**
 * A lambda a call that can't be made was given is expected of the error type, its cause reported,
 * and so is what it gives (constructs/closures/lambdas.ts), so what only the call would have
 * bounded inside it settles to the error type, reporting nothing more (types/inference/system/).
 */

import { expect, it } from 'vitest';
import { reported } from '../../../check.test-kit.ts';

const declarations = [
  'struct Caught<E> { handler: fn(E) -> Int }',
  'fn catching<E>(handler: fn(E) -> Int) -> Caught<E>: Caught{handler}',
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
