/**
 * A type parameter heading a case (§11.3), naming the type each instantiation gives it: on a
 * `T | Int` it selects the `T` member, a case it overlaps at some instantiation staying unwarned
 * (§11.4); on an `any` value it tests the value inside for that type; on another parameter's value
 * or a concrete one, their meet; on a `T?`, whose `none` case stays unwarned though `T` may hold
 * `none`, the union collapsing as it does for `T | Int`. An `any(X)` pattern whose traits name it is
 * tested per instantiation too, covering nothing until then.
 */

import { describe, expect, it } from 'vitest';
import { completionNamesAt, hoverCodeAt } from '../written-types.test-kit.ts';

describe('a type parameter heading a case', () => {
  it('is taken out by a difference as a pattern tests it (§4.2)', () => {
    expect(hoverCodeAt('fn f<T>(‸x: (T | Int) - T) -> Int: 0')).toEqual(['(variable) x: Int - T']);
  });

  it('is offered where a case names a type', () => {
    expect(completionNamesAt('fn f<T>(x: T | Int) -> Int:', '  match x:', '    case ‸')).toContain(
      'T',
    );
  });
});
