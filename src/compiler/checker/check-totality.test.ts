/**
 * The checker is total: on every spec example, on broken programs and on the programs that once
 * crashed or hung it, it reports and returns, never throws.
 */

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { brokenText } from '../../../test/broken.ts';
import { runPrograms } from '../../../test/corpus/programs.ts';
import { specExamples } from '../../../test/corpus/spec-examples.ts';
import { subsetSource } from '../../../test/subset.ts';
import { slowTestTimeout } from '../../../test/timeouts.ts';
import { reported } from './check.test-kit.ts';

describe('checking is total', () => {
  const modules = specExamples.filter((example) => example.form === 'module').map((e) => e.code);

  it('never throws on any spec example, whatever it reports', () => {
    for (const text of modules) {
      expect(() => reported(text)).not.toThrow();
    }
  });

  it('never throws on a declaration the parser found no name for, whose fields make no value', () => {
    const nameless = [
      'enum<T>:\n  Some(value: T)\n  Empty\nfn f() -> Int: 1',
      'struct<T>:\n  b: Int = 1\nfn f() -> Int: 1',
    ];
    for (const text of nameless) {
      expect(() => reported(text)).not.toThrow();
    }
  });

  const named = 'trait Named:\n  fn name(self: Self) -> String\n';
  const fanout = [
    "import * as futures from '/std/futures'",
    '',
    'ista async fn later(slot: Slot<Int>, value: Int):',
    '  const first = await firstOfTwo()',
    '  const (a, b) = (Slot.create<Int>(), Slot.create<Int>())',
    '  const raced = futures.first([a.read(), b.read()])',
    '  await later(b, 2)',
    '  const (_, value) = await raced',
    '',
    'ista async fn firstOfTwo() -> Int:',
  ].join('\n');

  it.each([
    [`${named}fn f(e: any(Named)) -> any(Named): (1, e)`, [5101]],
    [`${named}fn f(e: any(Named)) -> any(Named): ([], e)`, [5101, 5300]],
    [`${named}fn f(e: any(Named)) -> Array<any(Named)>: [({number: "1"}, e)]`, [5101, 2012, 2130]],
    ['const one: (Int,) = "s"\nconst back: Int = one', [5001]],
    ['const (a, b): ((Int,), Int) = ("s", 1)\nconst c: Int = a', [5001]],
    ['struct P { x: Int }\nconst p: P = 5\nconst q: { x: Int } = p', [5001]],
    [fanout, [5007, 2010, 5001]],
    [
      'struct Box<T { value: T }\nfn f(x: Box<String>) -> Bool: x == Box{value: "s"}',
      [2002, 2001, 5206],
    ],
  ])('reports what it once crashed or hung on: %s', (text, codes) => {
    expect(reported(text).codes).toEqual(codes);
  });

  it('reports only the parser on a constant whose value is left out, read or not', () => {
    expect(reported('const one: (Int,) =\n').codes).toEqual([2010]);
    expect(reported('const one: (Int,) =\nconst back: Int = one').codes).toEqual([2010]);
  });

  it('never throws on broken programs', { timeout: slowTestTimeout }, () => {
    fc.assert(
      fc.property(
        brokenText([subsetSource, ...runPrograms.map(({ text }) => text), ...modules]),
        (text) => {
          expect(() => reported(text)).not.toThrow();
        },
      ),
      { numRuns: 300 },
    );
    // Each run checks a program whole, static lifetimes' summaries included.
  });
});
