/**
 * Programs of the conformance tree holding a mistake, each loaded as a dependency whose functions
 * the root package calls: whatever a build of them refuses, a check reports, though it lowers
 * nothing to learn what the program uses. A day's run takes each chapter's sample, a night's all.
 */

import { describe, expect, it } from 'vitest';
import { sampledByChapter } from '../../../test/conformance/harness/sample.ts';
import { invalidPrograms } from '../../../test/conformance/harness/tree.ts';
import { isNightly } from '../../../test/nightly.ts';
import { reportedWithDependency } from './dependency-checks.test-kit.ts';

/** An import of a module that isn't the std's, which the dependency wouldn't hold. */
const otherModule = /^from '(?!\/std\/)/mu;
/** One in how many of a chapter's programs a day's run takes: each loads a project from disk twice. */
const dailyOneIn = 16;

const whole = invalidPrograms.filter(({ text }) => !otherModule.test(text));
const mistaken = isNightly ? whole : sampledByChapter(whole, dailyOneIn);

/** A function taking nothing, its marks and its name. */
const callable = /^(?<marks>(?:[a-z]+ )*)fn (?<name>[a-zA-Z]\w*)\(\)/gmu;

describe('a build of a program whose dependency holds a mistake', () => {
  it.each(mistaken.map(({ name, text }) => [name, text]))(
    '%s refuses nothing a check accepts',
    (_, api) => {
      const calls = [...api.matchAll(callable)].map(
        ({ groups }, index) =>
          `${groups?.marks ?? ''}fn calling${String(index)}(): api.${groups?.name ?? ''}()\n`,
      );
      const { checked, built } = reportedWithDependency(
        api,
        `from '/lib/d/api' import * as api\nfn calling() -> Int: 1\n${calls.join('')}`,
        ['calling', ...calls.map((_call, index) => `calling${String(index)}`)],
      );
      expect(checked).toEqual(expect.arrayContaining(built));
    },
  );
});
