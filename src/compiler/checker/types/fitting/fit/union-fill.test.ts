/**
 * A value goes into a union's member written with a type parameter only where its type fills that
 * parameter (§4.2): a closure given for `T | Thunk<T>` with `T: Encodable` goes into `Thunk<T>`, so
 * `T` is the closure's result; a constant goes into `T`. Where `T`'s bound doesn't exclude the
 * closure, the members are tried in the order written, and `T` takes it.
 */

import { describe, expect, it } from 'vitest';
import { reportedErrorCodes } from '../../../check.test-kit.ts';

const declarations = [
  "import Encodable from '/std/json'",
  'type Thunk<T> = inert fn() -> T',
  'fn value<T: Encodable>(e: T | Thunk<T>) -> Array<T>: []',
  'fn pick<T>(e: T | Thunk<T>) -> Array<T>: []',
];

/** The error codes `body`, run in a function after the declarations above, reports. */
function errorsIn(...body: readonly string[]): readonly number[] {
  return reportedErrorCodes(
    [...declarations, 'fn uses():', ...body.map((line) => `  ${line}`)].join('\n'),
  );
}

describe('a value put into a union member written with a type parameter', () => {
  it('goes into the member its type fills, a closure binding the bounded parameter to its result', () => {
    expect(errorsIn('const a: Array<Int> = value(fn(): 1)')).toEqual([]);
    expect(errorsIn('const inferred = value(fn(): 2)', 'const b: Array<Int> = inferred')).toEqual(
      [],
    );
  });

  it('goes into the parameter itself as a constant', () => {
    expect(errorsIn('const c: Array<Int> = value(1)')).toEqual([]);
  });

  it('goes into the parameter itself where its bound does not exclude the closure', () => {
    expect(errorsIn('const d: Array<Int> = pick(fn(): 1)')).not.toEqual([]);
    expect(errorsIn('const e: Array<Int> = pick(1)')).toEqual([]);
  });
});
