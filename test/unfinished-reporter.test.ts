/** Which of a run's files count as unfinished: every one given that no result says ended. */

import fc from 'fast-check';
import { expect, it } from 'vitest';
import { unfinishedAmong } from './unfinished-reporter.ts';

const states = ['passed', 'failed', 'skipped', 'pending', 'queued', undefined] as const;

it('names the files left pending, queued or in no result, and no other', () => {
  fc.assert(
    fc.property(fc.array(fc.constantFrom(...states)), (ends) => {
      const given = ends.map((_, at) => `file-${at}`);
      const ended = new Map(
        ends.flatMap((state, at) => (state === undefined ? [] : [[`file-${at}`, state] as const])),
      );
      const ran = (state: (typeof states)[number]) =>
        state === 'passed' || state === 'failed' || state === 'skipped';
      expect(unfinishedAmong(given, ended)).toEqual(given.filter((_, at) => !ran(ends[at])));
    }),
  );
});
