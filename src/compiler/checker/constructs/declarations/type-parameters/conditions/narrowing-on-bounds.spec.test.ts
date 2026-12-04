/**
 * Proposal 22's narrowing on bounds, read black box (Rule 3, decision 25; Rule 7, decision 33's
 * binding order): what a body reads of a value through its declared bounds and the tests it writes,
 * what an exhaustive `match` over an open subject needs, and which alternative an `or` case binds from.
 */

import { describe, expect, it } from 'vitest';
import { mainGives } from '../../../../../../stdlib/prelude/prelude.test-kit.ts';
import { checkerDiagnostics } from '../../../../diagnostics/index.ts';
import { codesOf } from './conditions.test-kit.ts';
import { reduction } from './nested-conditions.test-kit.ts';

const { boundToOneType, nonExhaustiveMatch, unknownField, withinMatched } = checkerDiagnostics;

/** What `lines` report but the hint that `T: Point` is no narrower than `p: Point` (Rule 3). */
function errorsOf(...lines: readonly string[]): readonly number[] {
  return codesOf(...lines).filter((code) => code !== boundToOneType.code);
}

const points = 'struct Point { x: Int, y: Int }';

describe('a value read through a struct bound (Rule 3)', () => {
  it.each([
    'fn f<T: Point>(t: T) -> Int: t.x',
    'fn f<T: Point>(t: T) -> Int: t.x + t.y',
    'fn f<T: Point?>(t: T) -> Int?: t?.x',
    'fn f<T: Point?>(t: T) -> Int:\n  if t is none: 0 else: t.x',
    'fn f<T: Point?>(t: T) -> Int: t?.x ?? 0',
    'fn f<T: Point?>(t: T) -> Int:\n  match t:\n    case Point: t.x\n    case None: 0',
    'fn f<T: Line>(t: T) -> Int: t.a.x',
    'fn f<T: Array<Int>>(t: T) -> Int: t[0]',
    'fn f<V, S: { value: Array<V> }>(s: S) -> V: s.value[0]',
    'fn f<S: { meta: { id: Int }? }>(s: S) -> Int: s.meta?.id ?? 0',
    'fn f<S: { meta: { id: Int }? }>(s: S) -> Int:\n  match s.meta:\n    case none: 0\n    case m: m.id',
  ])('accepts %s', (declaration) => {
    expect(errorsOf(declaration)).toEqual([]);
  });

  it.each([
    'fn f<T: Point?>(t: T) -> Int: t.x',
    'fn f<T: Point>(t: T) -> Int: t.z',
    'fn f<S: { meta: { id: Int }? }>(s: S) -> Int: s.meta.id',
    'fn f<T: Point?>(t: T) -> Int:\n  if t is none: t.x else: 0',
  ])('refuses a field the bound or the test leaves out: %s', (declaration) => {
    expect(errorsOf(declaration)).toEqual([unknownField.code]);
  });

  it.each([
    'fn f<T: Point>(t: T) -> String: t.x',
    'fn f<S: { meta: { id: Int }? }>(s: S) -> String: s.meta?.id ?? "a"',
  ])('refuses a field read as another type: %s', (declaration) => {
    expect(errorsOf(declaration)).not.toEqual([]);
  });

  it.each([
    [
      '`${f(Point{x: 1, y: 2})} ${f(Point{x: 4, y: 5})}`',
      'fn f<T: Point>(t: T) -> Int: t.x + t.y',
      '3 9',
    ],
    [
      '`${f(Point{x: 1, y: 2})} ${f(none)}`',
      'fn f<T: Point?>(t: T) -> Int:\n  if t is none: 0 else: t.x',
      '1 0',
    ],
    [
      '`${f(Point{x: 1, y: 2})} ${f(none)}`',
      'fn f<T: Point?>(t: T) -> Int:\n  match t:\n    case Point: t.y\n    case None: 7',
      '2 7',
    ],
  ])('runs %s', async (body, declaration, printed) => {
    expect(await mainGives('String', body, `${points}\n${declaration}`)).toEqual(printed);
  });
});

describe('an exhaustive `match` through a bound (B245)', () => {
  it.each([
    ['fn d<S: Int?>(s: S) -> Int:', ['  match s:', '    case Int: 1', '    case None: 0']],
    [
      'fn d<S: Int | String>(s: S) -> Int:',
      ['  match s:', '    case Int: 1', '    case String: 0'],
    ],
    [
      'fn d<S: Point | Label>(s: S) -> Int:',
      ['  match s:', '    case Point: 1', '    case Label: 0'],
    ],
    ['fn d<S: Point?>(s: S) -> Int:', ['  match s:', '    case Point: 1', '    case _: 0']],
    ['fn d<S: Int?>(s: S) -> Int:', ['  match s:', '    case _: 0']],
    ['fn d<S: Int?>(s: S) -> Int:', ['  match s:', '    case Int: 1', '    case none: 0']],
  ])('accepts %s %j', (header, cases) => {
    expect(codesOf(header, ...cases)).toEqual([]);
  });

  it.each([
    ['fn d<S: Int?>(s: S) -> Int:', ['  match s:', '    case Int: 1']],
    ['fn d<S: Int?>(s: S) -> Int:', ['  match s:', '    case None: 1']],
    ['fn d<S: Int | String>(s: S) -> Int:', ['  match s:', '    case Int: 1']],
    ['fn d<S: Point | Label>(s: S) -> Int:', ['  match s:', '    case Point: 1']],
    [
      'fn d<S: Int | String | None>(s: S) -> Int:',
      ['  match s:', '    case Int: 1', '    case None: 0'],
    ],
  ])('reports a missing member of %s %j', (header, cases) => {
    expect(codesOf(header, ...cases)).toEqual([nonExhaustiveMatch.code]);
  });

  it('still tells literal cases over a `within` subject to be declared `in` (Rule 6)', () => {
    const cases = ['  match s:', '    case "draft": 1', '    case "sent": 0'];
    expect(codesOf('fn d<S: Status>(s: S) -> Int:', ...cases)).toEqual([withinMatched.code]);
  });

  it('runs a match through a bound', async () => {
    const declaration =
      'fn d<S: Int | String>(s: S) -> String:\n  match s:\n    case Int: "i"\n    case String: "s"';
    expect(await mainGives('String', '`${d(1)}${d("a")}`', declaration)).toEqual('is');
  });
});

describe('an `or` case binds from the first alternative that matches (Q208, decision 33)', () => {
  it.each<[cases: readonly string[], subject: string, accepted: readonly string[]]>([
    [['case Box<infer V> or Box<Box<infer V>>: V'], 'Box<Box<Int>>', []],
    [['case Box<Box<infer V>> or Box<infer V>: V'], 'Box<Box<Int>>', ['1']],
    [['case Box<infer V> or Box<Box<infer V>>: V'], 'Box<Int>', ['1']],
    [['case Box<Box<infer V>> or Box<infer V>: V'], 'Box<Int>', ['1']],
    [['case Box<infer V> or Array<infer V>: V'], 'Array<Int>', ['1']],
    [['case Box<infer V> or Box<Box<infer V>>: V'], 'Box<Box<Int> | Int>', ['1']],
  ])('%j on %s accepts %j', (cases, subject, accepted) => {
    expect(reduction(cases, subject)).toEqual(accepted);
  });

  it('keeps each alias’s own order though the alternatives are the same set', () => {
    const declarations = [
      'type A<C> = match C:\n  case Box<infer V> or Box<Box<infer V>>: V\n  case _: Bool',
      'type B<C> = match C:\n  case Box<Box<infer V>> or Box<infer V>: V\n  case _: Bool',
      'const a: A<Box<Box<Int>>> = 1',
      'const b: B<Box<Box<Int>>> = 1',
    ];
    expect(codesOf(...declarations)).toHaveLength(1);
    const swapped = [declarations[1], declarations[0], declarations[3], declarations[2]];
    expect(codesOf(...(swapped as string[]))).toHaveLength(1);
  });
});
