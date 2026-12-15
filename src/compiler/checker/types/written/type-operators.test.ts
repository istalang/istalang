/**
 * Type operators as written (§4.2, §5.2, §8.3): the call-like `any(…)` and `keyof(…)` denote what
 * their bare forms do, messages spell them and the meets and differences written call-like and
 * reduced, and a bare `any`'s grouping splits it at its first name that isn't a trait. Which
 * written operators check is a conformance test (test/conformance/04-types/02-unions/).
 */

import { describe, expect, it } from 'vitest';
import { compareWrittenTypes, spelledTypeOf } from '../../../../../test/written-types.test-kit.ts';
import { stdProgramOf } from '../../../binder/bind.test-kit.ts';
import { formattingOf } from '../../../compile.ts';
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
    expect(spelledTypeOf(written, traits, ['T'])).toBe(spelled);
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
    expect(spelledTypeOf(written, box)).toBe(left);
  });
});

describe("a bare `any`'s grouping", () => {
  /** How many names each bare `any` of `fn f<T>(x: <written>)` takes, in written order. */
  function groupingsOf(written: string): readonly number[] {
    const program = stdProgramOf({
      'main.ista': [...traits, `fn f<T>(x: ${written}): ()`].join('\n'),
    });
    return [...formattingOf(program, idOf('main.ista')).anyGroupings.values()];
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
