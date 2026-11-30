/**
 * A trait bound's type arguments (§8.1, proposal 21 Rule 14.2): each is judged against its
 * parameter's bounds, as a type's are. A member parameter no requirement of its trait mentions
 * takes a union of members too, meaning any of them, so `DataKind<"live" | "simple">` is a bound;
 * one a requirement mentions takes one member, since a call through the trait would give no one
 * type.
 */

import { describe, expect, it } from 'vitest';
import { reported } from '../../check.test-kit.ts';
import { checkerDiagnostics } from '../../diagnostics/index.ts';

const { notConforming, notMemberArgument } = checkerDiagnostics;

/** The codes reported for `lines`, after a union of statuses and two traits over one. */
function codesOf(...lines: readonly string[]): readonly number[] {
  return reported(
    [
      'type Status = "draft" | "sent"',
      'trait Tagged<S in Status> { fn tag(self: Self) -> S }',
      'trait Named<S in Status> { fn name(self: Self) -> String }',
      ...lines,
    ].join('\n'),
  ).codes;
}

describe('a member parameter in a trait bound', () => {
  it('takes a union of members where no requirement mentions it', () => {
    expect(codesOf('fn f<T is DataKind<"live" | "simple">>(x: T) -> T: x')).toEqual([]);
    expect(codesOf('fn f<T is Named<"draft" | "sent">>(x: T) -> T: x')).toEqual([]);
  });

  it('takes one member where a requirement mentions it, its call having no one type', () => {
    expect(codesOf('fn f<T is Tagged<"draft">>(x: T) -> T: x')).toEqual([]);
    expect(codesOf('fn f<T is Tagged<"draft" | "sent">>(x: T) -> T: x')).toEqual([
      notMemberArgument.code,
    ]);
  });

  it('takes one member where a requirement is of its mark', () => {
    const producer = 'trait Producer<K in Persistence> { K fn produce(self: Self) -> Int }';
    expect(codesOf(producer, 'fn f<T is Producer<"live">>(x: T) -> T: x')).toEqual([]);
    expect(codesOf(producer, 'fn f<T is Producer<"live" | "ista">>(x: T) -> T: x')).toEqual([
      notMemberArgument.code,
    ]);
  });

  it.each([
    ['a field', 'trait M<S in Status> { s: S }'],
    ['a nested type', 'trait M<S in Status> { fn m(self: Self) -> Array<S> }'],
    ['an associated type bound', 'trait M<S in Status> { type K is Tagged<S> }'],
    [
      "a generic requirement's bound",
      'trait M<S in Status> { fn m<X is Tagged<S>>(self: Self, x: X) -> Int }',
    ],
  ])('takes one member where %s mentions it', (_, trait) => {
    expect(codesOf(trait, 'fn f<T is M<"draft" | "sent">>(x: T) -> T: x')).toEqual([
      notMemberArgument.code,
    ]);
  });

  it('is judged alike after any, in a struct bound and through an alias', () => {
    expect(codesOf('fn f(x: any(Named<"draft" | "sent">)) -> Int: 1')).toEqual([]);
    for (const refused of [
      'fn f(x: any(Tagged<"draft" | "sent">)) -> Int: 1',
      'struct Hold<T is Tagged<"draft" | "sent">> { v: T }',
      'fn f<T is Tagged<Status>>(x: T) -> T: x',
    ]) {
      expect(codesOf(refused), refused).toEqual([notMemberArgument.code]);
    }
  });

  it('takes no type outside its union, alone or in a union', () => {
    expect(codesOf('fn f<T is Tagged<Int>>(x: T) -> T: x')).toEqual([notMemberArgument.code]);
    expect(codesOf('fn f<T is Named<"draft" | "lost">>(x: T) -> T: x')).toEqual([
      notMemberArgument.code,
    ]);
  });

  it('takes a member parameter of its union, which each instantiation makes one member', () => {
    expect(codesOf('fn f<S in Status, T is Tagged<S>>(x: T, status: S) -> T: x')).toEqual([]);
  });

  it('is met by a type meeting the trait for one of the members, as DataKind reads its union', () => {
    expect(
      codesOf(
        'struct Doc { n: Int }',
        'fn name(self: Doc) -> String: "doc"',
        'fn f<T is Named<"draft" | "sent">>(x: T) -> T: x',
        'fn g<T is DataKind<"live" | "simple">>(x: T) -> T: x',
        'fn main() -> Int:',
        '  _ = f(Doc{n: 1})',
        '  _ = g(Doc{n: 2})',
        '  1',
      ),
    ).toEqual([]);
  });
});

describe("a trait bound's other arguments", () => {
  it("meet their parameters' constraints", () => {
    const shown = 'trait Shown<T is Stringable> { fn shown(self: Self) -> T }';
    expect(codesOf(shown, 'fn f<X is Shown<Int>>(x: X) -> X: x')).toEqual([]);
    expect(codesOf(shown, 'struct Bar { n: Int }', 'fn f<X is Shown<Bar>>(x: X) -> X: x')).toEqual([
      notConforming.code,
    ]);
  });

  it('meet them after any and in a struct bound too (§8.1: wherever it appears)', () => {
    const shown = 'trait Shown<T is Stringable> { fn shown(self: Self) -> T }';
    for (const use of [
      'fn f(x: any(Shown<Bar>)) -> Int: 1',
      'struct Hold<X is Shown<Bar>> { v: X }',
    ]) {
      expect(codesOf(shown, 'struct Bar { n: Int }', use), use).toEqual([notConforming.code]);
    }
  });
});
