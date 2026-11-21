/**
 * Proposal 21's relations rows (phase 4a): unions merge by inclusion through variance (Rule 4), one
 * join taken over all its types at once (Rule 5), widening by variance (Rule 11), and the relations
 * that fitting and inference ask of the algebra.
 */

import { describe, expect, it } from 'vitest';
import { checkerDiagnostics } from '../../src/compiler/checker/diagnostics/index.ts';
import { codesOf, runMain, spelledTypeOf } from '../written-types.test-kit.ts';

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

  it("merges a struct's keys not known yet into String (B129)", () => {
    expect(codesOf('fn f<S is struct {}>(k: String | keyof(S)) -> String: k')).toEqual([]);
  });
});

describe('one join (Rule 5)', () => {
  it('is the least wrapped of types converting into each other, in either order (B125)', () => {
    for (const branches of ['x else: y', 'y else: x']) {
      expect(
        codesOf(
          'fn f(c: Bool, x: Int, y: (Int,)) -> Int:',
          `  const v = if c: ${branches}`,
          '  v + 1',
        ),
      ).toEqual([]);
    }
  });

  it('joins the two sides of ?? (B132)', async () => {
    expect(codesOf('fn f(x: "a"?) -> String: x ?? "b"')).toEqual([]);
    expect(await runMain('String', 'f(none) + f("a")', ['fn f(x: "a"?) -> String: x ?? "b"'])).toBe(
      'ba',
    );
  });
});

describe('an invariant position', () => {
  it('admits no Never in place of another type (B123)', () => {
    expect(
      codesOf(
        'struct Cell<T> { read: fn() -> T, write: fn(T) -> Unit }',
        'fn take(c: Cell<Int>) -> Int: 0',
        'fn f(c: Cell<Never>) -> Int: take(c)',
      ),
    ).toEqual([checkerDiagnostics.noMatchingOverload.code]);
  });

  it('matches union members as a set, in any order (B126)', () => {
    const declarations = [
      'struct Box<T> { v: T }',
      'fn take<A, B>(s: Shared<Box<A> | Array<B>>) -> Int: 0',
    ];
    for (const written of ['Box<String> | Array<Int>', 'Array<Int> | Box<String>']) {
      expect(codesOf(...declarations, `fn f(s: Shared<${written}>) -> Int: take(s)`)).toEqual([]);
    }
  });
});

describe('widening (Rule 11)', () => {
  it("keeps a parameter's sendability (B128)", () => {
    expect(
      codesOf(
        'fn f(k: sendable fn() -> Int) -> Int: k()',
        'fn g(plain: fn() -> Int) -> Int:',
        '  let h = f',
        '  h(plain)',
      ),
    ).not.toEqual([]);
  });
});

describe('a mapped type', () => {
  it('is one type whatever the order of its named fields (B127)', () => {
    expect(
      codesOf(
        'fn f<S is struct {}>(x: { b: Int, a: Int, [K in keyof(S)]: S[K] }) -> { a: Int, b: Int, [K in keyof(S)]: S[K] }: x',
      ),
    ).toEqual([]);
  });
});
