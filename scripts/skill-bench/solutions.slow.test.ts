/**
 * Every task's reference solution still checks and passes, so a language change can't break a task in
 * silence. What the wrong solutions and starting packages do is checked by hand
 * (`npm run skill-bench -- verify`): it takes several times as long.
 */

import { afterAll, describe, expect, it } from 'vitest';
import { longTestTimeout } from '../../test/timeouts.ts';
import { graderOf } from './grading/grader.ts';
import { type Base, taskNamed, taskNames } from './tasks.ts';
import { solutionProblems } from './verify-tasks.ts';

const bases: readonly Base[] = ['plain', 'app'];
/** Checking the app base's whole kit takes most of a minute on a machine at rest. */
const kitTimeout = 4 * longTestTimeout;

describe.each(bases)('the %s tasks', (base) => {
  const grader = graderOf(base);
  afterAll(() => grader.close());

  it.each(taskNames.filter((name) => taskNamed(name).base === base))(
    '%s has a solution that passes',
    { timeout: kitTimeout },
    async (name) => {
      expect(await solutionProblems(taskNamed(name), grader)).toEqual([]);
    },
  );
});
