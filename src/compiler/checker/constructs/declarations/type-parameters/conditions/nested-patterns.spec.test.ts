/**
 * Proposal 22's case patterns at nested positions, read black box (Rule 7; decision 33): what a
 * type `match` reduces to for each pattern, `infer` through a trait's arguments, joined repeats and
 * `infer` in several `or` alternatives.
 */

import { describe, expect, it } from 'vitest';
import { checkerDiagnostics } from '../../../../diagnostics/index.ts';
import { codesOf, spansOf } from './conditions.test-kit.ts';
import { nestedDeclarations as declarations, reduction } from './nested-conditions.test-kit.ts';

const { inferredOnOneSide } = checkerDiagnostics;

describe('a case pattern at nested positions (Rule 7)', () => {
  it.each<[cases: readonly string[], subject: string, accepted: readonly string[]]>([
    [['case Box<within Int?>: Int'], 'Box<Int>', ['1']],
    [['case Box<within Int?>: Int'], 'Box<Int?>', ['1']],
    [['case Box<within Int?>: Int'], 'Box<None>', ['1']],
    [['case Box<within Int?>: Int'], 'Box<Never>', ['1']],
    [['case Box<within Int?>: Int'], 'Box<1>', ['1']],
    [['case Box<within Int?>: Int'], 'Box<String>', ['true']],
    [['case Box<within Int?>: Int'], 'Box<Int | String>', ['true']],
    [['case Box<within Int?>: Int'], 'Int', ['true']],
    [['case Box<within Int?>: Int'], 'Box<Int> | Box<String>', ['1', 'true']],
    [['case Box<Comparable>: Int'], 'Box<Int>', ['1']],
    [['case Box<Comparable>: Int'], 'Box<Label>', ['true']],
    [['case Box<Named>: Int'], 'Box<Label>', ['1']],
    [['case Box<Named>: Int'], 'Box<Int>', ['true']],
    [['case Box<{ x: Int }>: Int'], 'Box<Point3>', ['1']],
    [['case Box<{ x: Int }>: Int'], 'Box<Label>', ['true']],
    [['case Box<_>: Int'], 'Box<Label>', ['1']],
    [['case Box<_>: Int'], 'Label', ['true']],
    [['case Box<Box<_>>: Int'], 'Box<Box<String>>', ['1']],
    [['case Box<Box<_>>: Int'], 'Box<String>', ['true']],
    [['case Cell<_>: Int'], 'Cell<Int>', ['1']],
    [['case Cell<_>: Int'], 'Cell<Int> | Cell<String>', ['1']],
    [['case Cell<_>: Int'], 'Box<Int>', ['true']],
    [['case (within Int, exactly String): Int'], '(Int, String)', ['1']],
    [['case (within Int, exactly String): Int'], '(1, String)', ['1']],
    [['case (within Int, exactly String): Int'], '(Int, "a")', ['true']],
    [['case (within Int, exactly String): Int'], '(String, String)', ['true']],
    [['case (within Int, exactly String): Int'], '(Int, String, Int)', ['true']],
    [['case struct { y: exactly Int? }: Int'], 'struct { y: Int? }', ['1']],
    [['case struct { y: exactly Int? }: Int'], 'struct { y: Int }', ['true']],
    [['case struct { y: exactly Int? }: Int'], 'Yy', ['true']],
    [['case { id: Box<within Int?> }: Int'], 'Carrier', ['1']],
    [['case Box<infer V in Status>: Int'], 'Box<Status>', ['true']],
    [['case Box<infer V within Int?>: V'], 'Box<Int>', ['1']],
    [['case Box<infer V within Int?>: Int'], 'Box<String>', ['true']],
    [['case Box<infer V extends Named>: Int'], 'Box<Label>', ['1']],
    [['case Box<infer V extends Named>: Int'], 'Box<Int>', ['true']],
  ])('%j on %s accepts %j', (cases, subject, accepted) => {
    expect(reduction(cases, subject)).toEqual(accepted);
  });
});

describe('`exactly` at a nested position of a pattern (Rule 7)', () => {
  it.each<[cases: readonly string[], subject: string, accepted: readonly string[]]>([
    [['case (exactly (Int | String),): Int'], '(Int | String,)', ['1']],
    [['case (exactly (Int | String),): Int'], '(Int,)', ['true']],
    [['case (exactly Int,): Int'], '(Int,)', ['1']],
    [['case (exactly Int,): Int'], '(1,)', ['true']],
    [['case Box<exactly { id: Int }>: Int'], 'Box<struct { id: Int }>', ['1']],
    [['case Box<exactly { id: Int }>: Int'], 'Box<struct { id: Int, z: Int }>', ['true']],
    [['case Box<exactly { id: Int }>: Int'], 'Box<Yy>', ['true']],
    [['case Box<exactly Int?>: Int'], 'Box<Int?>', ['1']],
    [['case Box<exactly Int?>: Int'], 'Box<Int>', ['true']],
    [['case Box<exactly Int?>: Int'], 'Box<Int> | Box<Int?>', ['1']],
    [['case Box<exactly (Int | String)>: Int'], 'Box<Int | String>', ['1']],
    [['case Box<exactly (Int | String)>: Int'], 'Box<Int>', ['true']],
    [['case Box<exactly Int>: Int'], 'Box<Int | String>', ['true']],
    [['case Box<Box<exactly Int>>: Int'], 'Box<Box<Int>>', ['1']],
    [['case Box<Box<exactly Int>>: Int'], 'Box<Box<1>>', ['true']],
    [['case Pair<exactly Int, _>: Int'], 'Pair<Int, String>', ['1']],
    [['case Pair<exactly Int, _>: Int'], 'Pair<1, String>', ['true']],
    [['case Cell<exactly Int>: Int'], 'Cell<Int>', ['1']],
    [['case Cell<exactly Int>: Int'], 'Cell<Int?>', ['true']],
    [['case struct { a: exactly Int }: Int'], 'struct { a: Int }', ['1']],
    [['case { a: exactly Int }: Int'], 'struct { a: 1 }', ['true']],
  ])('%j on %s accepts %j', (cases, subject, accepted) => {
    expect(reduction(cases, subject)).toEqual(accepted);
  });
});

describe('`infer` through a trait’s arguments (Rule 7)', () => {
  const cases = ['case Iterable<infer T>: T'];

  it.each<[subject: string, accepted: readonly string[]]>([
    ['Array<Int>', ['1']],
    ['Array<String>', ['"s"']],
    ['Array<Int | String>', ['1', '"s"']],
    ['Array<Int> | Array<String>', ['1', '"s"']],
    ['Int', ['true']],
  ])('binds %s to %j', (subject, accepted) => {
    expect(reduction(cases, subject)).toEqual(accepted);
  });

  it('keeps a condition at a trait’s argument', () => {
    expect(reduction(['case Iterable<within Int?>: Int'], 'Array<Int>')).toEqual(['1']);
    expect(reduction(['case Iterable<within Int?>: Int'], 'Array<String>')).toEqual(['true']);
    expect(reduction(['case Iterable<infer T within Int?>: T'], 'Array<String>')).toEqual(['true']);
    expect(reduction(['case Iterable<exactly Int>: Int'], 'Array<Int>')).toEqual(['1']);
    expect(reduction(['case Iterable<Comparable>: Int'], 'Array<Int>')).toEqual(['1']);
  });

  it('binds the closest of several instantiations a subject’s declarations give', () => {
    const emit = [
      'trait Emit<T> { fn emit(self: Self, x: T) -> Int }',
      'struct Dual { a: Int }',
      'fn emit(self: Dual, x: Int) -> Int: 1',
      'fn emit(self: Dual, x: Int?) -> Int: 1',
      'type E<C> = match C:\n  case Emit<infer T>: T\n  case _: Bool',
    ];
    expect(codesOf(declarations, ...emit, 'const a: E<Dual> = none')).toEqual([]);
    expect(codesOf(declarations, ...emit, 'const a: E<Dual> = true')).not.toEqual([]);
  });
});

describe('joined repeats of `infer` (Rule 7)', () => {
  const same = ['case Pair<infer T, T>: T'];

  it.each<[subject: string, accepted: readonly string[]]>([
    ['Pair<Int?, Int>', ['1', 'none']],
    ['Pair<Int, Int?>', ['1', 'none']],
    ['Pair<Int, 1>', ['1']],
    ['Pair<1, Int>', ['1']],
    ['Pair<1, 1>', ['1']],
    ['Pair<None, Int>', ['1', 'none']],
  ])('%s gives %j', (subject, accepted) => {
    expect(reduction(same, subject)).toEqual(accepted);
  });

  it('asks identity of `exactly T` anywhere', () => {
    const exact = ['case Pair<infer T, exactly T>: T'];
    expect(reduction(exact, 'Pair<Int, Int>')).toEqual(['1']);
    expect(reduction(exact, 'Pair<Int?, Int>')).toEqual(['true']);
    expect(reduction(exact, 'Pair<Int, Int?>')).toEqual(['true']);
  });

  it('asks inclusion of `within T`', () => {
    expect(reduction(['case Pair<infer T, within T>: T'], 'Pair<Int, 1>')).toEqual(['1']);
  });

  it('asks identity at an invariant position', () => {
    expect(reduction(['case Conv<infer T, T>: T'], 'Conv<Int, Int>')).toEqual(['1']);
    expect(reduction(['case Conv<infer T, T>: T'], 'Conv<Int?, Int>')).toEqual(['true']);
    expect(reduction(['case Conv<Int?, infer B>: B'], 'Conv<Int, String>')).toEqual(['true']);
    expect(reduction(['case Conv<Int?, infer B>: B'], 'Conv<Int?, String>')).toEqual(['"s"']);
  });

  it('joins three positions', () => {
    const three = [
      'struct Tri<gives A, gives B, gives C> { a: A, b: B, c: C }',
      'type Q<C> = match C:\n  case Tri<infer T, T, T>: T\n  case _: Bool',
    ];
    expect(codesOf(declarations, ...three, 'const a: Q<Tri<1, Int, 2>> = 5')).toEqual([]);
  });

  // §8.1: "types that disagree, which inference never joins into another union", so a repeat over
  // `Int` and `String` has no `T` and the case doesn't match; today `T` is `Int | String`.
  it('does not match parts no join holds', () => {
    expect(reduction(same, 'Pair<Int, String>')).toEqual(['true']);
  });
});

describe('`infer` in several `or` alternatives (decision 33)', () => {
  const either = ['case Box<infer V> or Array<infer V>: V'];

  it.each<[cases: readonly string[], subject: string, accepted: readonly string[]]>([
    [either, 'Array<Int>', ['1']],
    [either, 'Box<String>', ['"s"']],
    [either, 'Box<Int> | Array<String>', ['1', '"s"']],
    [either, 'Label', ['true']],
    [['case Box<infer V> or Array<infer V> or Pair<infer V, infer V>: V'], 'Array<Int>', ['1']],
    [['case Box<infer V within Int> or Array<infer V within String>: V'], 'Box<Int>', ['1']],
    [['case Box<infer V within Int> or Array<infer V within String>: V'], 'Array<String>', ['"s"']],
    [['case Box<infer V within Int> or Array<infer V within String>: V'], 'Array<Int>', ['true']],
    [['case Box<infer V within Int> or Array<infer V within String>: V'], 'Box<String>', ['true']],
    [['case { id: infer K } or { key: infer K }: K'], 'struct { key: Int }', ['1']],
    [['case Pair<infer A, infer B> or Pair<infer B, infer A>: A'], 'Pair<Int, Int>', ['1']],
  ])('%j on %s accepts %j', (cases, subject, accepted) => {
    expect(reduction(cases, subject)).toEqual(accepted);
  });

  it.each<[cases: readonly string[], names: readonly string[]]>([
    [['case Box<infer V> or Array<infer W>: V'], ['V', 'W']],
    [['case Int or Box<infer V>: V'], ['V']],
    [['case Box<infer V> or Array<infer V> or Int: V'], ['V', 'V']],
    [['case Pair<infer A, infer B> or Pair<infer A, Int>: A'], ['B']],
    [['case Box<infer V> or Array<infer W>: Int'], ['V', 'W']],
  ])('names what one alternative does not infer: %j', (cases, names) => {
    const lines = ['type P<C> = match C:', ...cases.map((each) => `  ${each}`), '  case _: Bool'];
    expect(codesOf(declarations, ...lines)).toEqual([inferredOnOneSide.code]);
    expect(spansOf(declarations, ...lines)).toEqual(names);
  });

  it.each([
    ['case Box<Int> or Array<Int>: Int'],
    ['case (extends Named and Box<infer V>) or Array<infer V>: V'],
    ['case Box<Box<infer V>> or Array<infer V>: V'],
    ['case infer V or Box<infer V>: Int'],
  ])('reports nothing for %j', (line) => {
    expect(codesOf(declarations, 'type P<C> = match C:', `  ${line}`, '  case _: Bool')).toEqual(
      [],
    );
  });
});

describe('`or` at a nested position of a pattern (Rule 7, decision 33)', () => {
  it('matches a part meeting either alternative', () => {
    const cases = ['case Box<None or extends Point>: Int'];
    expect(reduction(cases, 'Box<Point?>')).toEqual(['1']);
    expect(reduction(cases, 'Box<String>')).toEqual(['true']);
  });

  it('binds an `infer` name standing in every alternative', () => {
    const cases = ['case Box<Array<infer V> or Box<infer V>>: V'];
    expect(reduction(cases, 'Box<Array<Int>>')).toEqual(['1']);
    expect(reduction(cases, 'Box<Box<String>>')).toEqual(['"s"']);
    expect(reduction(cases, 'Box<Int>')).toEqual(['true']);
  });

  it('binds from the first alternative written that matches, as an or-pattern does (Q208)', () => {
    expect(reduction(['case Box<infer V or Box<infer V>>: V'], 'Box<Box<Int>>')).toEqual([]);
    expect(reduction(['case Box<Box<infer V> or infer V>: V'], 'Box<Box<Int>>')).toEqual(['1']);
    const binding = (alternatives: string) =>
      codesOf(
        declarations,
        `type P<C> = match C:\n  case Box<${alternatives}>: V\n  case _: Bool`,
        'const a: P<Box<Box<Int>>> = Box{v: 1}',
      );
    expect(binding('infer V or Box<infer V>')).toEqual([]);
    expect(binding('Box<infer V> or infer V')).not.toEqual([]);
  });

  it('refuses an `infer` name standing in one alternative only', () => {
    expect(
      codesOf(declarations, 'type P<C> = match C:\n  case Box<infer V or Int>: V\n  case _: Bool'),
    ).toEqual([inferredOnOneSide.code]);
  });
});

describe('a tuple position of a pattern takes a whole condition (Rule 7)', () => {
  it('takes `or`, as a type argument does', () => {
    expect(
      codesOf(
        declarations,
        'type P<C> = match C:\n  case (Int or None, String): Int\n  case _: Bool',
      ),
    ).toEqual([]);
  });
});
