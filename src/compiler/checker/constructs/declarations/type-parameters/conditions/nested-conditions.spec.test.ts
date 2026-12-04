/**
 * Proposal 22's nested positions, read black box (Rules 2, 3, 5, 7; decisions 32, 33): the programs
 * a developer writes with `_` and conditions inside a condition or a case pattern, and the outcome
 * the proposal gives each.
 */

import { describe, expect, it } from 'vitest';
import { checkerDiagnostics } from '../../../../diagnostics/index.ts';
import { codesOf, spansOf } from './conditions.test-kit.ts';
import { nestedDeclarations as declarations, takes } from './nested-conditions.test-kit.ts';

const { conditionOutsideCondition } = checkerDiagnostics;

describe('a condition at a nested position of a condition', () => {
  it.each<[condition: string, argument: string, meets: boolean]>([
    ['Box<Named>', 'Box<Label>', true],
    ['Box<Named>', 'Box<Int>', false],
    ['Box<Box<Named>>', 'Box<Box<Label>>', true],
    ['Box<Box<Named>>', 'Box<Box<Int>>', false],
    ['Box<{ x: Int }>', 'Box<Point3>', true],
    ['Box<{ x: Int }>', 'Box<Label>', false],
    ['Box<struct { x: Int }>', 'Box<struct { x: Int }>', true],
    ['Box<struct { x: Int }>', 'Box<Point3>', false],
    ['Box<within Int?>', 'Box<Int>', true],
    ['Box<within Int?>', 'Box<Int?>', true],
    ['Box<within Int?>', 'Box<String>', false],
    ['Box<within Int?>', 'Box<Int | String>', false],
    ['Box<Box<within Int?>>', 'Box<Box<Int>>', true],
    ['Box<Box<within Int?>>', 'Box<Box<String>>', false],
    ['Box<exactly Int?>', 'Box<Int?>', true],
    ['Box<exactly Int?>', 'Box<Int>', false],
    ['Cell<within Int?>', 'Cell<Int>', true],
    ['Cell<exactly Int?>', 'Cell<Int?>', true],
    ['Cell<exactly Int?>', 'Cell<Int>', false],
    ['Cell<_>', 'Cell<Int>', true],
    ['Cell<_>', 'Box<Int>', false],
    ['Box<_>', 'Box<Int>', true],
    ['Box<_>', 'Label', false],
    ['(_, Int)', '(String, Int)', true],
    ['(_, Int)', '(String, String)', false],
    ['(within Int, exactly String)', '(Int, String)', true],
    ['(within Int, exactly String)', '(String, String)', false],
    ['(within Int, exactly String)', '(Int, String, Int)', false],
    ['Pair<Named, _>', 'Pair<Label, Int>', true],
    ['Pair<Named, exactly Int>', 'Pair<Label, Int>', true],
    ['Pair<Named, exactly Int>', 'Pair<Int, Int>', false],
    ['Array<Named>', 'Array<Label>', true],
    ['Array<Named>', 'Array<Int>', false],
    ['fn(_) -> Int', 'fn(String) -> Int', true],
  ])('%s takes %s: %s', (condition, argument, meets) => {
    expect(takes(condition, argument)).toBe(meets);
  });

  it.each<[condition: string, argument: string, meets: boolean]>([
    ['struct { y: exactly Int? }', 'struct { y: Int? }', true],
    ['struct { y: exactly Int? }', 'struct { y: Int }', false],
    ['struct { y: exactly Int }', 'Yy', false],
    ['struct { id: Named }', 'struct { id: Label }', true],
    ['struct { id: Named }', 'struct { id: Int }', false],
    ['struct { id: within Int? }', 'struct { id: Int }', true],
    ['struct { id: within Int? }', 'struct { id: String }', false],
    ['struct { id: extends Point }', 'struct { id: Point3 }', true],
    ['struct { id: Box<_> }', 'struct { id: Box<Int> }', true],
    ['struct { id: Box<_> }', 'struct { id: Int }', false],
  ])('a struct type field: %s takes %s: %s', (condition, argument, meets) => {
    expect(takes(condition, argument)).toBe(meets);
  });

  // P22 Rule 2: "`_` ... T: struct { x: Int, y: _ } takes some struct { x: Int, y: Y }"; Rule 5:
  // "an entry's `x: _` requires the field". Today a `_` in a field or an entry is never settled
  // ("isn't within ?"), so nothing meets it.
  describe('`_` as a field of a struct type or as an entry', () => {
    it.each<[condition: string, argument: string]>([
      ['struct { x: Int, y: _ }', 'struct { x: Int, y: String }'],
      ['struct { id: struct { a: _ } }', 'struct { id: struct { a: Int } }'],
      ['{ x: _ }', 'Point'],
      ['{ x: Int, [_]: _ }', 'Point'],
      ['extends struct { x: _ }', 'Point'],
    ])('%s takes %s', (condition, argument) => {
      expect(takes(condition, argument)).toBe(true);
    });

    it.each<[condition: string, argument: string]>([
      ['struct { x: Int, y: _ }', 'struct { x: Int }'],
      ['struct { x: Int, y: _ }', 'struct { x: Int, y: String, z: Int }'],
      ['struct { x: Int, y: _ }', 'Point'],
      ['struct { x: Int, y: _ }', 'struct { x: String, y: Int }'],
      ['{ x: _ }', 'Label'],
    ])('%s refuses %s', (condition, argument) => {
      expect(takes(condition, argument)).toBe(false);
    });

    it('is the same variable in a declared struct’s own condition', () => {
      expect(codesOf(declarations, 'fn g(w: Wide<struct { x: Int }>) -> Int: 0')).not.toEqual([]);
    });

    it('takes a struct type with the field in a declared struct’s condition', () => {
      expect(
        codesOf(declarations, 'fn g(w: Wide<struct { x: Int, y: String }>) -> Int: 0'),
      ).toEqual([]);
    });
  });

  it('checks a written type argument against a nested condition of its parameter', () => {
    expect(codesOf(declarations, 'fn g(w: Wrap<Box<Label>>) -> Int: 0')).toEqual([]);
    expect(codesOf(declarations, 'fn g(w: Wrap<Box<Int>>) -> Int: 0')).not.toEqual([]);
  });
});

describe('a union subject meets a union condition member by member (Rule 3)', () => {
  it.each<[condition: string, argument: string, meets: boolean]>([
    ['None or extends Point', 'Point3 | None', true],
    ['None or extends Point', 'Point3', true],
    ['None or extends Point', 'None', true],
    ['None or extends Point', 'Never', true],
    ['None or extends Point', 'Label | None', false],
    ['None or extends Point', 'Point | Int', false],
    ['{ x: Int } | None', 'Point3 | None', true],
    ['{ x: Int } | None', 'Point3 | Pixel | None', false],
    ['{ x: Int }', 'Point | Pixel', false],
    ['{ x: Int } | { y: Int }', 'Point | Yy', true],
    ['{ y: Int } | { x: Int }', 'Point | Yy', true],
    ['{ y: Int } | { x: Int }', 'Yy | Point', true],
    ['{ y: Int } or { x: Int }', 'Point | Yy', true],
    ['{ x: Int } | { y: Int }', 'Point | Yy | Pixel', false],
    ['{ x: Int } | { z: Int }', 'Point | Pixel', false],
    ['Named | { x: Int }', 'Label | Point', true],
    ['Named or extends Point', 'Label | Point3', true],
  ])('%s takes %s: %s', (condition, argument, meets) => {
    expect(takes(condition, argument)).toBe(meets);
  });

  it('meets a union given as the type argument', () => {
    const f = 'fn f<T: None or extends Point>(t: T) -> Int: 0';
    expect(codesOf(declarations, f, 'fn g() -> Int: f<Point3 | None>(none)')).toEqual([]);
    expect(codesOf(declarations, f, 'fn g() -> Int: f<Label | None>(none)')).not.toEqual([]);
  });

  // P22 Rule 3 ("`Item | None` meets `{ id: Int } | None`") and Rule 5 (an entry `x: { … }?`: "each
  // member by its kind"): a union subject at a nested position or an entry is met member by member
  // too.
  it.each<[condition: string, argument: string]>([
    ['Box<Named | None>', 'Box<Label?>'],
    ['Box<{ x: Int } | None>', 'Box<Point3?>'],
    ['struct { a: { x: Int } | None }', 'struct { a: Point3? }'],
    ['struct { a: Named | None }', 'struct { a: Label? }'],
  ])('%s takes %s', (condition, argument) => {
    expect(takes(condition, argument)).toBe(true);
  });

  it('meets an entry of a union subject member by member', () => {
    expect(
      codesOf(
        declarations,
        'struct Holder2 { a: Point3? }',
        'fn f<T: { a: { x: Int } | None }>(t: T) -> Int: 0',
        'fn g(h: Holder2) -> Int: f(h)',
      ),
    ).toEqual([]);
  });

  // P22 Rule 2: "`T: Cell<_>` takes every `Cell`, and a union of `Cell`s member by member".
  it('takes a union of invariant instantiations at `_`', () => {
    expect(takes('Cell<_>', 'Cell<Int> | Cell<String>')).toBe(true);
  });
});

describe('a keyword condition where a type is expected (5870)', () => {
  it.each([
    'fn f(x: within Int) -> Int: 0',
    'fn f(x: exactly Int) -> Int: 0',
    'fn f(x: in Status) -> Int: 0',
    'fn f(x: extends Named) -> Int: 0',
    'fn f() -> within Int: 1',
    'fn f(x: Box<within Int>) -> Int: 0',
    'fn f(x: Box<extends Named>) -> Int: 0',
    'fn f(x: (within Int, String)) -> Int: 0',
    'fn f(x: fn(within Int) -> Int) -> Int: 0',
    'fn f(x: Array<within Int>) -> Int: 0',
    'fn f(x: Map<String, within Int>) -> Int: 0',
    'fn f(x: (within Int)?) -> Int: 0',
    'fn f(x: any(within Int)) -> Int: 0',
    'fn f<T = within Int>(t: T) -> Int: 0',
    'fn f<T = Box<within Int>>(t: T) -> Int: 0',
    'fn f() -> Box<within Int>: Box{v: 1}',
    'type A = within Int',
    'type K = keyof(within Int)',
    'struct S { a: within Int }',
    'struct S { a: Box<within Int> }',
    'const a: Box<within Int> = Box{v: 1}',
    'trait Tr { fn m(self: Self, x: within Int) -> Int }',
    'trait Tr { fn m(self: Self, x: Box<within Int>) -> Int }',
    'trait Tr { fn m(self: Self) -> within Int }',
    'type P<C> = match C:\n  case Int: within Int\n  case _: Bool',
    'type P<C> = match C:\n  case Int: Box<within Int>\n  case _: Bool',
    'type P<C> = match C:\n  case Int: Int\nconst a: P<within Int> = 1',
    'fn f<T>(t: T) -> Int: 0\nfn g() -> Int: f<Box<within Int>>(Box{v: 1})',
    'fn f(x: Box<Int> | Int) -> Int:\n  if x is Box<within Int>: 1 else: 0',
  ])('is reported in %j', (program) => {
    expect(codesOf(declarations, program)).toContain(conditionOutsideCondition.code);
  });

  it('is reported once at the keyword condition', () => {
    expect(spansOf('fn f(x: Box<within Int>) -> Int: 0')).toEqual(['within Int']);
  });

  it.each([
    'fn f<T: Box<within Int?>>(t: T) -> Int: 0',
    'fn f<T within Box<within Int?>>(t: T) -> Int: 0',
    'shape S { a: Box<within Int> }',
    'type P<C> = match C:\n  case Box<within Int?>: Int\n  case _: Bool',
    'type P<C> = match C:\n  case struct { id: within Int? }: Int\n  case _: Bool',
  ])('is no error inside a condition or a pattern: %j', (program) => {
    expect(codesOf(declarations, program)).toEqual([]);
  });

  // Rule 5: a struct type's field holds a condition only in a condition's operand or a pattern;
  // elsewhere it is an error, and today it is 5837 rather than 5870.
  it('is an error at a struct type’s field of a type position', () => {
    expect(codesOf(declarations, 'fn f(x: struct { a: within Int }) -> Int: 0')).not.toEqual([]);
  });
});

describe('a nested position takes a whole condition, `and` and `or` included', () => {
  it.each<[condition: string, argument: string, meets: boolean]>([
    ['Box<None or extends Point>', 'Box<Point3>', true],
    ['Box<None or extends Point>', 'Box<None>', true],
    ['Box<None or extends Point>', 'Box<Point3?>', true],
    ['Box<None or extends Point>', 'Box<Label>', false],
    ['Box<within Int? and Comparable>', 'Box<Int>', true],
    ['Box<within Int and Named>', 'Box<Int>', false],
    ['Box<Named and Comparable>', 'Box<Label>', false],
    ['Box<(None or extends Point)>', 'Box<Point?>', true],
  ])('%s against %s gives %s', (condition, argument, meets) => {
    expect(takes(condition, argument)).toBe(meets);
  });

  it('meets member by member where a condition outside the argument doesn’t', () => {
    expect(takes('Box<None> or Box<extends Point>', 'Box<Point?>')).toBe(false);
  });

  it('keeps a type argument a type where it is one bare type', () => {
    expect(codesOf(declarations, 'fn f(x: Box<Int?>) -> Int: 0')).toEqual([]);
  });

  it.each([
    'fn f(x: Box<Int or None>) -> Int: 0',
    'fn f(x: (Int or None, String)) -> Int: 0',
    'fn f(x: fn(Int or None) -> Int) -> Int: 0',
    'fn f(x: Int or None) -> Int: 0',
  ])('is an error at a position of a type: %s', (declaration) => {
    expect(codesOf(declarations, declaration)).toEqual([conditionOutsideCondition.code]);
  });
});
