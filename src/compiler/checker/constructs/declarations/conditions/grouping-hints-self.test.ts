/**
 * Phase 5c's rows from the other side (proposal 22, Rules 1–3, 5): where a group stands (an entry,
 * a case, beside `in`), what it distributes to, which binders the `within` hint reads, and what
 * `Self` stands for in a generic shape. `spellings.test.ts` holds the plain cases.
 */

import { describe, expect, it } from 'vitest';
import { checkerDiagnostics } from '../../../diagnostics/index.ts';
import { codesOf } from './conditions.test-kit.ts';

const { alternativeOfOneType, boundToOneType, openEntryGiven, unmetCondition, typeMismatch } =
  checkerDiagnostics;

describe('a group stands wherever a condition does (Rule 2)', () => {
  const entry = 'fn f<S: { x: (within Int or within String) }>(s: S) -> Int: 0';

  it('in a shape entry, met by either alternative', () => {
    expect(
      codesOf('struct OfText { x: String }', entry, 'fn g() -> Int: f(OfText{x: "a"})'),
    ).toEqual([]);
    expect(
      codesOf('struct OfFlag { x: Bool }', entry, 'fn g() -> Int: f(OfFlag{x: true})'),
    ).toEqual([unmetCondition.code]);
  });

  it('as a case’s whole condition', () => {
    const body =
      'fn main() -> Int:\n  const a: M<Point3> = 1\n  const b: M<Int> = 1\n  const c: M<String> = 2\n  0';
    expect(
      codesOf('type M<T> = match T:\n  case (extends Point or within Int): 1\n  case _: 2', body),
    ).toEqual([]);
  });

  it('as a case still keeps a tuple pattern a tuple', () => {
    expect(
      codesOf(
        'type M<T> = match T:\n  case (Int, String): 1\n  case _: 2',
        'fn main() -> Int:\n  const a: M<(Int, String)> = 1\n  const b: M<Int> = 2\n  0',
      ),
    ).toEqual([]);
  });

  it('nested to any depth, distributing to the same meaning as written flat', () => {
    const nested =
      'fn f<T: Named and (Priced or (within Int and (extends Point or within String)))>(t: T) -> Int: 0';
    expect(codesOf('shape Priced { price: Int }', nested)).toEqual([]);
    const flat = codesOf(
      'fn f<T: (within Int or within String) and (within Int or within Bool)>(t: T) -> Int: 0',
      'fn g() -> Int: f("a")',
    );
    expect(flat).toEqual([unmetCondition.code]);
  });

  // P22 decision 34: an `or` every distributed alternative of which keeps the `in` is valid.
  it('takes `in` beside a group holding an `or`, every alternative keeping it', () => {
    expect(
      codesOf('fn f<S in Status and (extends Named or extends Point)>(s: S) -> Int: 0'),
    ).toEqual([]);
    expect(codesOf('fn f<S: (in Status and Named) or extends Point>(s: S) -> Int: 0')).toEqual([
      alternativeOfOneType.code,
    ]);
  });

  it('leaves a type-level `|`, `&` and `?` to the types, never to a group', () => {
    expect(codesOf('fn f<T: (Named | Point)>(t: T) -> Int: 0')).toEqual([]);
    expect(codesOf('fn f<T: (Int | None)?>(t: T) -> Int: 0')).toEqual([]);
  });
});

describe('the `within` hint reads a bound only its own type meets (Rule 3)', () => {
  it.each([
    'struct W<T: Point> { t: T }',
    'type Al<T: Point> = Array<T>',
    'enum E<T within Point>:\n  A',
    'fn f<T: (Point)>(t: T) -> Int: 0',
    'fn f<T: Link>(t: T) -> Int: 0',
    'fn f<T: Point3>(t: T) -> Int: 0',
  ])('warns at %j', (declaration) => {
    expect(codesOf(declaration)).toEqual([boundToOneType.code]);
  });

  it.each([
    'fn f<T: Box<Int>>(t: T) -> Int: 0',
    'fn f<T: Point | Label>(t: T) -> Int: 0',
    'fn f<T: Point & Named>(t: T) -> Int: 0',
    'fn f<T: struct { x: Int }>(t: T) -> Int: 0',
    'fn f<T extends Named>(t: T) -> Int: 0',
  ])('says nothing at %j', (declaration) => {
    expect(codesOf(declaration)).toEqual([]);
  });
});

describe('a write under a bare entry suggests `exactly` (Rule 5)', () => {
  it('names the entry it is written under, beside another that is already exact', () => {
    expect(codesOf('fn f<S: { x: exactly Int, y: Int }>(s: &S): s.y = 0')).toEqual([
      openEntryGiven.code,
    ]);
    expect(codesOf('fn f<S: { x: exactly Int, y: Int }>(s: &S): s.x = 0')).toEqual([]);
  });

  it('suggests it for a value another subject’s entry gives, and not for the entry’s own value', () => {
    expect(codesOf('fn f<S: { x: Int }, U: { x: Int }>(s: &S, esc u: U): s.x = u.x')).toEqual([
      openEntryGiven.code,
    ]);
    expect(codesOf('fn f<S: { x: Int }>(s: &S, esc t: S): s.x = t.x')).toEqual([]);
  });

  it('does not suggest it for a value no `exactly` entry would take', () => {
    expect(codesOf('fn f<S: { x: Int }>(s: &S): s.x = "a"')).toEqual([typeMismatch.code]);
  });
});

describe('`Self` in a generic shape is the struct type meeting it (Rule 1)', () => {
  const rest = [
    'shape Chained<T> { v: T, rest: Self? }',
    'struct Tail<T> { v: T, rest: Tail<T>? }',
    'fn f<S extends Chained<Int>>(s: S) -> Int: s.v',
  ];

  it('takes the shape’s arguments, and the subject for `Self`', () => {
    expect(codesOf(...rest, 'fn g(r: Tail<Int>) -> Int: f(r)')).toEqual([]);
    expect(codesOf(...rest, 'fn g(r: Tail<String>) -> Int: f(r)')).toEqual([unmetCondition.code]);
  });

  it('refuses a struct whose field is another struct, not itself', () => {
    expect(
      codesOf(
        'shape W { w: Self? }',
        'struct Rec { w: Link? }',
        'fn f<T extends W>(t: T) -> Int: 0',
        'fn g() -> Int: f(Rec{w: none})',
      ),
    ).toEqual([unmetCondition.code]);
  });

  it('is unknown in a bound that is no shape', () => {
    expect(codesOf('fn f<T: { next: Self? }>(t: T) -> Int: 0')).not.toEqual([]);
  });
});
