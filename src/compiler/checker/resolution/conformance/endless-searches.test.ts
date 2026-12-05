/**
 * A witness search reaching its depth bound (5114) is reported as endless wherever the bound is
 * carried up: through a union's member meeting a trait, and through a derived codec's part. A
 * candidate whose bound is endless, passed over for another, reports nothing.
 */

import { describe, expect, it } from 'vitest';
import { reported } from '../../check.test-kit.ts';
import { checkerDiagnostics } from '../../diagnostics/index.ts';

const { endlessConformance } = checkerDiagnostics;

/** `Bad` met by a blanket function requiring `Bad`: every search for it is endless. */
const endlessBad = [
  'trait Bad { fn act(self: Self) -> Int }',
  'fn act<T: Bad>(self: T) -> Int: self.act()',
  'struct Box<T> { value: T }',
];

describe('an endless search carried up', () => {
  it('is reported once through a union member meeting the trait', () => {
    const source = [
      ...endlessBad,
      'trait Show { fn show(self: Self) -> String }',
      'fn show(self: String) -> String: self',
      'fn show<T: Bad>(self: Box<T>) -> String: "b"',
      'fn shows<T: Show>(of: T) -> Int: 1',
      'fn main(u: Box<Int> | String) -> Int: shows(u)',
    ].join('\n');
    expect(reported(source).codes).toEqual([endlessConformance.code]);
  });

  it("is reported once through a derived codec's part", () => {
    const source = [
      "import Encodable, Json from '/std/json'",
      ...endlessBad,
      'fn toJson<T: Bad>(self: Box<T>) -> Json: 1',
      'struct Wrap { b: Box<Int> }',
      'fn writes<T: Encodable>(of: T? = none) -> Int: 1',
      'fn main() -> Int: writes<Wrap>()',
    ].join('\n');
    expect(reported(source).codes).toEqual([endlessConformance.code]);
  });

  it('is not reported for a candidate passed over, whose bound is endless', () => {
    const source = [
      ...endlessBad,
      'trait Show { fn show(self: Self) -> String }',
      'struct P { x: Int }',
      'fn show<V: { x: Bad }>(self: Box<V>) -> String: "b"',
      'fn show<T>(self: T) -> String: "t"',
      'fn shows<T: Show>(of: T) -> Int: 1',
      'fn main() -> Int: shows(Box{value: P{x: 1}})',
    ].join('\n');
    expect(reported(source).codes).toEqual([]);
  });
});
