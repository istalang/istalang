/**
 * What a type is known to meet (known.ts), as checking a program reads it: a known struct's field
 * named by a key not known yet is one of the fields it may name per instantiation, so it has the
 * associated types every one of them has, and meets what they have in common.
 */

import { describe, expect, it } from 'vitest';
import { reported } from '../../../check.test-kit.ts';
import { checkerDiagnostics } from '../../../diagnostics/index.ts';

const wrapped = [
  'trait Node { type Scope, fn scope(self: Self) -> Self.Scope }',
  'struct Cell { value: String?, type Scope = String? }',
  'fn scope(self: Cell) -> String?: self.value',
  'struct Count { value: Int, type Scope = Int }',
  'fn scope(self: Count) -> Int: self.value',
  'trait Wrapper:',
  '  type Inner: Node',
  '  fn inner(self: Self) -> Self.Inner',
  'struct Wrap { field: Cell, type Inner = Cell }',
  'fn inner(self: Wrap) -> Cell: self.field',
  'struct Tally { field: Count, type Inner = Count }',
  'fn inner(self: Tally) -> Count: self.field',
  'struct Pair { a: Wrap, b: Wrap }',
  'struct Mixed { a: Wrap, b: Tally }',
  'struct Plain { a: Wrap, b: Int }',
].join('\n');

describe("a known struct's field by a key not known yet", () => {
  it.each([
    [
      'calls on fields of one type',
      'fn f<K in keyof(Pair)>(h: Pair, k: K) -> Pair[K].Inner.Scope: h[k].inner().scope()',
    ],
    [
      'calls on fields of different types',
      'fn f<K in keyof(Mixed)>(h: Mixed, k: K) -> Mixed[K].Inner.Scope: h[k].inner().scope()',
    ],
    ['its keys', 'fn f<K in keyof(Mixed)>(h: Mixed, k: K) -> keyof(Mixed[K]): "field"'],
    [
      'a field every candidate has',
      'fn f<K in keyof(Mixed)>(h: Mixed, k: K) -> Mixed[K]["field"]: h[k].field',
    ],
  ])('has what every field it may name has: %s', (_case, use) => {
    expect(reported(`${wrapped}\n${use}`).codes).toEqual([]);
  });

  it.each([
    [
      'an associated type',
      'fn f<K in keyof(Plain)>(s: Plain[K].Inner) -> Int: 1',
      checkerDiagnostics.noAssociatedType.code,
    ],
    [
      'keys',
      'fn f<K in keyof(Plain)>(h: Plain, k: K) -> keyof(Plain[K]): "field"',
      checkerDiagnostics.noStructKeys.code,
    ],
  ])('refuses %s some field it may name lacks', (_case, use, code) => {
    expect(reported(`${wrapped}\n${use}`).codes).toEqual([code]);
  });

  // Two struct types alike in form, holding themselves through their fields, are compared only as
  // far as a read asks: the mistake in their declarations is what is reported.
  it('reads fields only as far as asked, of struct types holding themselves', () => {
    const declarations = [
      'struct Box<T> { value: T }',
      'struct A { next: Box<A>, n: Int }',
      'struct B { next: Box<B>, n: Int }',
      'struct Both { a: A, b: B }',
      'fn f<K in keyof(Both)>(h: Both, k: K) -> Int: h[k].n',
    ].join('\n');
    expect(reported(declarations).codes).toEqual([
      checkerDiagnostics.recursiveField.code,
      checkerDiagnostics.recursiveField.code,
    ]);
  });
});
