/**
 * Type operators as written (§4.2, §5.2, §8.3): the call-like `any(…)` and `keyof(…)` denote what
 * their bare forms do, messages spell them call-like, a meet of traits after `is` is each
 * constraint, and a bare `any`'s grouping splits it at its first name that isn't a trait.
 */

import { describe, expect, it } from 'vitest';
import {
  codesOf,
  compareWrittenTypes,
  spelledTypeOf,
} from '../../../../../test/written-types.test-kit.ts';
import { stdProgramOf } from '../../../binder/bind.test-kit.ts';
import { anyGroupingsOf } from '../../../compile.ts';
import { idOf } from '../../../program/program.test-kit.ts';

const traits = [
  'trait Shows { fn show(self: Self) -> String }',
  'trait Sized { fn size(self: Self) -> Int }',
  'struct Point { x: Int, y: Int }',
];

describe('the call-like forms', () => {
  it.each([
    ['any(Shows)', 'any Shows'],
    ['any(Shows & Sized)', 'any Shows & Sized'],
    ['any(Shows)?', 'any Shows?'],
    ['keyof(Point)', 'keyof Point'],
    ['keyof(Point) | Int', 'keyof Point | Int'],
  ])('%s is the type %s is', (called, bare) => {
    expect(compareWrittenTypes(called, bare, traits)).toEqual({
      syntaxErrors: [],
      same: true,
      sameKey: true,
      assignCodes: [],
    });
  });

  it.each([
    ['any Shows & Sized', 'any(Shows & Sized)'],
    ['any(Sized & Shows)?', 'any(Sized & Shows)?'],
    ['keyof Point', 'keyof(Point)'],
  ])('%s reads call-like, as %s', (written, spelled) => {
    expect(spelledTypeOf(written, traits)).toBe(spelled);
  });

  it('constrains by every trait a meet after `is` joins (§8.1)', () => {
    expect(codesOf(...traits, 'fn both<T is Shows & Sized>(x: T) -> Int: x.size()')).toEqual([]);
  });

  it.each([
    'fn f<T is (Shows & Sized)>(x: T): ()',
    'fn f(x: any((Shows & Sized))): ()',
    'fn f<T is (Shows)>(x: T): ()',
    'fn f(x: any((Shows))): ()',
  ])(
    'refuses a trait or a meet in parentheses where a trait stands, after `is` and in `any(…)` alike: %s',
    (text) => {
      expect(codesOf(...traits, text)).toEqual([5102]);
    },
  );
});

describe('written meets and differences (§4.2)', () => {
  it.each([
    ['Int - 0', 'Int - 0'],
    ['any(Stringable) - Int', 'any(Stringable) - Int'],
    ['any(Shows) - Int', 'any(Shows)'],
    ['Int? - None', 'Int'],
    ['(Int | String) - Int', 'String'],
    ['Bool - true', 'false'],
    ['Int - 0 - 1', 'Int - (0 | 1)'],
    ['Int & Point', 'Never'],
    ['any Shows & T', 'any(Shows) & T'],
    ['any(Shows) & any(Sized)', 'any(Shows & Sized)'],
    ['(fn(Int) -> Int?) & (fn(String) -> Int)', 'fn(Int | String) -> Int'],
  ])('%s is %s', (written, spelled) => {
    expect(codesOf(...traits, `fn f<T>(x: ${written}): ()`)).toEqual([]);
    expect(spelledTypeOf(written, traits, ['T'])).toBe(spelled);
  });

  it.each([
    'Int? - Array<Int>',
    'Int - T',
    'Int - Never',
    'Int - (fn() -> Int)',
    'Int - Point["x"]',
  ])('refuses %s, whose right side no test tells apart (5140)', (written) => {
    expect(codesOf(...traits, `fn f<T>(x: ${written}): ()`)).toEqual([5140]);
  });

  const box = ['struct Box<V> { v: V }', 'type Pair<V> = (V, V)'];

  it.each([
    ['(Box<Int> | Int) - Box', 'Int'],
    ['(Box<Int> | Box<String> | Int) - Box', 'Int'],
    ['(Box<Int> | Box<String>) - Box<Int>', 'Box<String>'],
    ['((Box<Int>, Int) | (Int, Int)) - (Box, Int)', '(Int, Int)'],
    ['(Box<Int>? | Int) - Box?', 'Int'],
    ['(Pair<Int> | Int) - Pair<Int>', 'Int'],
    ['(Box<Int> | any(Stringable)) - Box', 'any(Stringable)'],
  ])('takes out of %s what a type pattern written alike selects: %s (B150)', (written, left) => {
    expect(codesOf(...box, `fn f(x: ${written}): ()`)).toEqual([]);
    expect(spelledTypeOf(written, box)).toBe(left);
  });

  it("takes a bare generic name's instances out of a recursive alias's union, as `case Box` selects them (B150)", () => {
    const declarations = [...box, 'type J = Box<J> | Int'];
    expect(codesOf(...declarations, 'fn f(x: J - Box) -> Int: x')).toEqual([]);
  });

  it("never lets a bare generic name right of `-` take nothing out of a type parameter's values (B150)", () => {
    const declarations = [...box, 'fn f<T>(x: T - Box): ()'];
    expect(codesOf(...declarations, 'fn g(): f<Box<Int> | Int>(Box{v: 5})')).not.toEqual([]);
  });

  it('refuses type arguments off a union, as a pattern gives them only there (§11.3)', () => {
    expect(codesOf(...box, 'fn f(x: Box<Int> - Box<String>): ()')).toEqual([5419]);
    expect(codesOf(...box, 'fn f(x: (Box<Int> | Int) - Box<Int, Int>): ()')).toEqual([5020]);
    expect(codesOf(...box, 'fn f(x: (Int | String) - Box<Int>): ()')).toEqual([5140]);
  });

  it('refuses a bare generic name beside a type parameter once, as the pattern written alike', () => {
    for (const left of ['T', 'T?', 'T | Box<Int>']) {
      expect(codesOf(...box, `fn f<T>(x: (${left}) - Box): ()`)).toEqual([5154]);
    }
    expect(codesOf(...box, 'fn f<T>(x: T | Box<Int>) -> Bool: x is Box')).toEqual([5154]);
    expect(codesOf(...box, 'fn f<T>(x: T) -> Bool: x is Box')).toEqual([5154]);
  });

  it('refuses a generic type by its bare name against an `any`, where it names no type', () => {
    expect(codesOf(...box, 'fn f(x: any(Stringable) - Box): ()')).toEqual([5154]);
  });

  it('reports an unknown name inside one once, as the binder does', () => {
    expect(codesOf('fn f(x: Int - Missing): ()')).toEqual([4000]);
  });
});

describe("a bare `any`'s grouping", () => {
  /** How many names each bare `any` of `fn f<T>(x: <written>)` takes, in written order. */
  function groupingsOf(written: string): readonly number[] {
    const program = stdProgramOf({
      'main.ista': [...traits, `fn f<T>(x: ${written}): ()`].join('\n'),
    });
    return [...anyGroupingsOf(program, idOf('main.ista')).values()];
  }

  it.each([
    ['any Shows & Sized', [2]],
    ['any Shows & T', [1]],
    ['any Shows & Sized & T & Shows', [2]],
    ['any Shows & Point', [1]],
    ['any Shows & Sized & Point["x"]', [2]],
    ['any Shows & Missing & T', []],
    ['any Shows & T & Missing', [1]],
    ['any(Shows) & T', []],
  ])('of %s takes %j', (written, taken) => {
    expect(groupingsOf(written)).toEqual(taken);
  });
});
