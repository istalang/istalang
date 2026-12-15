/**
 * A bare type parameter takes any value, so a union's member that is one is tried after the members
 * built of one, whatever order the union is written in (§4.2, §8.1): a closure given for
 * `T | Thunk<T>` goes into `Thunk<T>`, so `T` is the closure's result, whatever `T`'s condition
 * (`Encodable`, `within Int | String`, `{ x: Int }`, or none); a constant goes into `T`.
 */

import { describe, expect, it } from 'vitest';
import { reportedErrorCodes } from '../../../check.test-kit.ts';

const declarations = [
  "import Encodable from '/std/json'",
  'type Thunk<T> = inert fn() -> T',
  'fn value<T: Encodable>(e: T | Thunk<T>) -> Array<T>: []',
  'fn pick<T>(e: T | Thunk<T>) -> Array<T>: []',
  'fn pickReversed<T>(e: Thunk<T> | T) -> Array<T>: []',
  'fn both<T: Encodable>(e: T | Thunk<T>, f: T | Thunk<T>) -> Array<T>: []',
  'fn within<T within Int | String>(e: T | Thunk<T>) -> Array<T>: []',
  'struct Point { x: Int }',
  'fn shaped<T: { x: Int }>(e: T | Thunk<T>) -> Array<T>: []',
];

/** The error codes `body`, run in a function after the declarations above, reports. */
function errorsIn(...body: readonly string[]): readonly number[] {
  return reportedErrorCodes(
    [
      ...declarations,
      'fn uses(held: Thunk<Int>, text: Thunk<String>):',
      ...body.map((line) => `  ${line}`),
    ].join('\n'),
  );
}

describe('a value put into a union member written with a type parameter', () => {
  it('goes into the thunk, a closure binding the bounded parameter to its result', () => {
    expect(errorsIn('const a: Array<Int> = value(fn(): 1)')).toEqual([]);
    expect(errorsIn('const inferred = value(fn(): 2)', 'const b: Array<Int> = inferred')).toEqual(
      [],
    );
  });

  it('goes into the thunk whatever the parameter is within or shaped as', () => {
    expect(errorsIn('const k: Array<Int> = within(fn(): 1)')).toEqual([]);
    expect(errorsIn('const l: Array<Point> = shaped(fn(): Point{x: 1})')).toEqual([]);
    expect(errorsIn('const m: Array<Int> = within(2)')).toEqual([]);
  });

  it('goes into the parameter itself as a constant', () => {
    expect(errorsIn('const c: Array<Int> = value(1)')).toEqual([]);
  });

  it('tries a bare type parameter last, so the order the members are written in changes nothing', () => {
    expect(errorsIn('const d: Array<Int> = pick(fn(): 1)')).toEqual([]);
    expect(errorsIn('const e: Array<Int> = pickReversed(fn(): 1)')).toEqual([]);
    expect(
      errorsIn('const f: Array<Int> = pick(1)', 'const g: Array<Int> = pickReversed(1)'),
    ).toEqual([]);
  });

  it('reads T off a held closure, off each of several arguments, and rejects results that disagree', () => {
    expect(errorsIn('const f: Array<Int> = value(held)')).toEqual([]);
    expect(errorsIn('const g: Array<Int> = both(held, fn(): 2)')).toEqual([]);
    expect(errorsIn('const h: Array<Int> = both(1, fn(): 2)')).toEqual([]);
    expect(errorsIn('const i: Array<Int> = value(text)')).toEqual([5001]);
    expect(errorsIn('const j: Array<Int> = both(1, text)')).toEqual([5100]);
  });
});
