/**
 * The checker is total on broken programs: valid texts broken at random (test/broken.ts) check
 * with the error type given only to what is reported. It runs in slices, the
 * `broken-programs-<n>.sweep.test.ts` beside it (test/slices.ts): one property over every text took
 * 50 s alone, past the long limit under a full suite's load. Each slice breaks its share of the
 * texts in its share of the runs, so slicing finer keeps the sweep's work.
 */

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { brokenText } from '../../../test/broken.ts';
import { runPrograms } from '../../../test/conformance/harness/tree.ts';
import { sliceOf } from '../../../test/slices.ts';
import { specExamples } from '../../../test/spec-examples.ts';
import { subsetSource } from '../../../test/subset.ts';
import { longTestTimeout } from '../../../test/timeouts.ts';
import { unexplainedErrorTypes } from './check.test-kit.ts';

const texts = [
  subsetSource,
  ...runPrograms.map((program) => program.text),
  ...specExamples.filter((example) => example.form === 'module').map((example) => example.code),
];

/** How many broken programs the slices check together. */
const runs = 300;

/** Registers the tests of the slice `file` (its `import.meta.url`) runs. */
export function brokenProgramsSweepSlice(file: string): void {
  const sliced = sliceOf(file).of(texts);
  describe('checking is total', () => {
    it('never throws on broken programs', { timeout: longTestTimeout }, () => {
      // Each run checks a program whole, static lifetimes' summaries included.
      fc.assert(
        fc.property(brokenText(sliced), (text) => {
          expect(unexplainedErrorTypes(text)).toEqual([]);
        }),
        { numRuns: Math.ceil((runs * sliced.length) / texts.length) },
      );
    });
  });
}
