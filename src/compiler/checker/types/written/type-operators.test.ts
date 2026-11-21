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
    // An `any` type's traits are a set, listed in one order however they were written (§8.3).
    ['any(Sized & Shows)?', 'any(Shows & Sized)?'],
    ['keyof Point', 'keyof(Point)'],
  ])('%s reads call-like, as %s', (written, spelled) => {
    expect(spelledTypeOf(written, traits)).toBe(spelled);
  });

  it('constrains by every trait a meet after `is` joins (§8.1)', () => {
    expect(codesOf(...traits, 'fn both<T is Shows & Sized>(x: T) -> Int: x.size()')).toEqual([]);
  });

  it.each(['fn f<T is (Shows & Sized)>(x: T): ()', 'fn f(x: any((Shows & Sized))): ()'])(
    'refuses a parenthesized meet where a trait stands, after `is` and in `any(…)` alike: %s',
    (text) => {
      expect(codesOf(...traits, text)).toEqual([5102]);
    },
  );
});

describe('meets and differences written before the algebra checks them', () => {
  it.each(['Int - 0', 'Int & Point', 'any(Shows) - Int'])('reports %s once', (written) => {
    expect(codesOf(...traits, `fn f(x: ${written}): ()`)).toEqual([5108]);
  });

  it('reports an unknown name inside one, as the binder does', () => {
    expect(codesOf('fn f(x: Int - Missing): ()')).toEqual([5108, 4000]);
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
