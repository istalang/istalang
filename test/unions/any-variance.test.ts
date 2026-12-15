/**
 * A union holding an `any` member that another member meets, through the trait's variance too, is
 * spelled as that `any` type (§4.2, §8.3). Conversions, dispatch and downcasts through `any` are
 * conformance tests (test/conformance/08-generics-and-traits/03-trait-objects/).
 */

import { describe, expect, it } from 'vitest';
import { spelledTypeOf } from '../written-types.test-kit.ts';

const baseTraits = [
  'trait Source<T>:',
  '  fn next(self: Self) -> T',
  'trait Sink<T>:',
  '  fn put(self: Self, x: T) -> Int',
  'trait Cell<T>:',
  '  fn get(self: Self) -> T',
  '  fn set(self: Self, x: T) -> Int',
  'trait Sized<T>:',
  '  size: T',
];

describe('a union with an `any` member another member meets', () => {
  it('absorbs a union member into an `any` member it meets, through the trait variance too (§4.2, §8.3)', () => {
    const decls = [
      ...baseTraits,
      'struct IntSource { n: Int }',
      'fn next(self: IntSource) -> Int: self.n',
    ];
    expect(spelledTypeOf('IntSource | any(Source<Int>)', decls)).toBe('any(Source<Int>)');
    expect(spelledTypeOf('IntSource | any(Source<Int?>)', decls)).toBe('any(Source<Int?>)');
  });
});
