/**
 * Checking is total: whatever a program holds, broken or reading itself, checking returns
 * diagnostics, never throws or runs on, gives the error type only to what it reports, and reports
 * alike in whatever order its entries are asked.
 */

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { brokenText } from '../../../test/broken.ts';
import { runPrograms } from '../../../test/corpus/programs.ts';
import { specExamples } from '../../../test/corpus/spec-examples.ts';
import { subsetSource } from '../../../test/subset.ts';
import { slowTestTimeout } from '../../../test/timeouts.ts';
import {
  reported,
  reportedAskedBackwards,
  reportedCodes,
  unexplainedErrorTypes,
} from './check.test-kit.ts';

const corpusTexts = runPrograms.map((program) => program.text);

describe('checking is total', () => {
  const modules = specExamples.filter((example) => example.form === 'module').map((e) => e.code);

  it('never throws on any spec example, and checks as the error type only what it reports', () => {
    for (const text of modules) {
      expect(unexplainedErrorTypes(text)).toEqual([]);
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

  it.each(['type A = B\ntype B = A\n'])(
    'reports alike in whatever order its types are asked: %#',
    (text) => {
      expect(reportedAskedBackwards(text)).toEqual(reported(text));
    },
  );

  it.each([
    {
      name: 'a trait-object case inferring one trait among two',
      text: 'trait Source<T> { fn read(self: Self) -> T }\ntrait Flag { fn flag(self: Self) -> Bool }\ntype Element<D> = match D:\n  case any(Source<infer T> & Flag): T\n  case _: String\nfn f(x: Element<any(Source<Int> & Flag)>) -> Int: x\n',
      codes: [],
    },
    {
      name: "an associated type's bound naming it through Self",
      text: 'trait Link { type Child is Link & struct { next: Self.Child } }\n',
      codes: [],
    },
    {
      name: "two associated types' bounds naming each other through Self",
      text: 'trait Pair:\n  type X is struct { y: Self.Y }\n  type Y is struct { x: Self.X }\n',
      codes: [],
    },
    {
      // The read that needs the bound is told too: `Self.Child` has no `Child` while it is unknown.
      name: "an associated type's bound reading its own bound",
      text: 'trait Link { type Child is Link & struct { next: Self.Child.Child } }\n',
      codes: [5132, 5137],
    },
  ])('checks a declaration reading itself: $name', ({ text, codes }) => {
    expect(reportedCodes(text)).toEqual(codes);
  });

  it.each([
    'struct Box<T> { value: T }\nstruct Tree { value: Box<Int> }\ntype TreeData<D> = match D:\n  case Box<infer T[: T\n  case struct: { [F in keyof(D)]: TreeData<D[F]> }\nfn sum(t: TreeData<Tree>) -> Int: 1\n',
  ])('explains a broken declaration reading itself: %#', (text) => {
    expect(unexplainedErrorTypes(text)).toEqual([]);
  });

  it('never throws on broken programs', { timeout: slowTestTimeout }, () => {
    fc.assert(
      fc.property(brokenText([subsetSource, ...corpusTexts, ...modules]), (text) => {
        expect(unexplainedErrorTypes(text)).toEqual([]);
      }),
      { numRuns: 300 },
    );
    // Each run checks a program whole, static lifetimes' summaries included.
  });
});
