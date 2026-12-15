/**
 * Proposal 21's `any(X)` pattern (phase 6b, §11.3): `x is any(X)` and `case any(X)` match a value
 * whose type meets `X`, binding it as its own type met with `any(X)`. On a union it selects the
 * members meeting `X`, on an `any` value it tests the type inside when the program runs, on a type
 * parameter's value each instantiation decides it, and on any other value its type decides it. A
 * bare `any` is still a name, which binds.
 */

import { describe, expect, it } from 'vitest';
import { stdProgramOf } from '../../src/compiler/binder/bind.test-kit.ts';
import { decidedValuesOf } from '../../src/compiler/checker/check.test-kit.ts';
import { diagnosedAt } from '../../src/compiler/compile.test-kit.ts';

/** Two traits, and a struct meeting both (`A`), only `Shows` (`B`) and only `Sized` (`C`). */
const shapes = [
  'trait Shows:',
  '  fn show(self: Self) -> String',
  'trait Sized:',
  '  fn size(self: Self) -> Int',
  'struct A { n: Int }',
  'fn show(self: A) -> String: "A"',
  'fn size(self: A) -> Int: 1',
  'struct B { n: Int }',
  'fn show(self: B) -> String: "B"',
  'struct C { n: Int }',
  'fn size(self: C) -> Int: 3',
];

describe('an any(X) pattern (§11.3)', () => {
  it("is decided by any other value's type, as always true or always false", () => {
    const decided = (type: string, traits: string) =>
      decidedValuesOf(
        diagnosedAt(
          stdProgramOf({
            'main.ista': [...shapes, `fn f(x: ${type}) -> Bool: x is any(${traits})`].join('\n'),
          }),
          'main.ista',
        ).diagnostics,
      );
    expect(decided('A', 'Shows & Sized')).toEqual([true]);
    expect(decided('B', 'Sized')).toEqual([false]);
  });
});
