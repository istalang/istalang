/**
 * Proposal 21's relations rows (phase 4a) as types spell and hovers show them: unions merge by
 * inclusion through variance (Rule 4), one join taken over all its types at once (Rule 5), and
 * widening by variance (Rule 11). How they check and run is a conformance test
 * (test/conformance/04-types/02-unions/).
 */

import { describe, expect, it } from 'vitest';
import { hoverCodeAt, spelledTypeOf } from '../written-types.test-kit.ts';

describe('a union merges members below another (Rule 4)', () => {
  it('through a covariant argument, a function order and trait implication', () => {
    const declarations = [
      'struct Box<T> { v: T }',
      'trait A:\n  fn a(self: Self) -> Int',
      'trait B:\n  fn b(self: Self) -> Int',
    ];
    expect(spelledTypeOf('Box<"s"> | Box<String>', declarations)).toBe('Box<String>');
    expect(spelledTypeOf('(sendable fn() -> Int) | (fn() -> Int)', declarations)).toBe(
      'fn() -> Int',
    );
    expect(spelledTypeOf('any(A & B) | any(A)', declarations)).toBe('any(A)');
  });
});

describe('an invariant position', () => {
  it('infers one result for one union type, whatever order its members are written in (Rule 4)', () => {
    const declarations = [
      'struct Box<T> { v: T }',
      'fn first<A, B>(s: Shared<Box<A> | Box<B>>) -> Array<A>: []',
    ];
    const inferred = ['Box<Int> | Box<String>', 'Box<String> | Box<Int>'].map((written) =>
      hoverCodeAt(
        ...declarations,
        `fn f(s: Shared<${written}>):`,
        '  const ‸a = first(s)',
        '  _ = a',
      ),
    );
    expect(inferred[0]).toEqual(inferred[1]);
  });
});

describe('widening (Rule 11)', () => {
  it('widens a literal type in a covariant part under let', () => {
    const declarations = [
      'struct Box<T> { v: T }',
      'fn f(c: Bool, xs0: Array<"a">, ys0: Array<"b">, b0: Box<"a">, t0: ("a", Int)):',
    ];
    for (const [initializer, widened] of [
      ['xs0', 'Array<String>'],
      ['b0', 'Box<String>'],
      ['t0', '(String, Int)'],
    ]) {
      expect(
        hoverCodeAt(...declarations, `  let ‸w = ${initializer}`, `  w = ${initializer}`),
      ).toEqual([`(variable) w: ${widened}`]);
    }
  });
});

describe('the one join (Rule 5), its type', () => {
  // The branches give `a: Int`, `b: (Int,)` and `c: ((Int,),)` in the order written; each run
  // picks every branch once, so the digits name the branches in that order.
  it.each([
    ['a', 'b', 'c'],
    ['c', 'a', 'b'],
    ['b', 'c', 'a'],
  ])('is the least wrapped type the others convert into: %s, %s, %s', (first, second, third) => {
    const declarations = [
      'fn pick(i: Int, a: Int, b: (Int,), c: ((Int,),)) -> Int:',
      `  const v = match i:\n    case 0: ${first}\n    case 1: ${second}\n    case _: ${third}`,
      '  v.0',
    ];
    expect(hoverCodeAt(...declarations.map((line) => line.replace('const v', 'const ‸v')))).toEqual(
      ['(variable) v: (Int,)'],
    );
  });

  it('joins ordered positions by their order: simple and ista to ista, live and ista to none', () => {
    const functions = ['fn s() -> Int: 1', 'ista fn i() -> Int: 2', 'live fn l() -> Int: 3'];
    for (const branches of ['s else: i', 'i else: s']) {
      expect(
        hoverCodeAt(
          ...functions,
          'ista fn pick(c: Bool) -> Int:',
          `  const ‸f = if c: ${branches}`,
          '  f()',
        ),
      ).toEqual(['(variable) f: sendable ista fn() -> Int']);
    }
  });
});

// A tuple of a union where the union of its tuples is expected needs a conversion of its own,
// which phase 6 adds with its row (docs/work/done/type-algebra/plan.md).
describe('Future<Never> (Rule 14.6) and invariance (B123)', () => {
  it('lets a future of Never stand for any future of its kind', () => {
    expect(spelledTypeOf('Future<Never, Live> | Future<Int, Live>')).toBe('Future<Int, Live>');
  });
});
