/** Every test's `fast-check` draws the run's share of a property's cases (random-runs.ts). */

import fc from 'fast-check';
import { expect, it } from 'vitest';
import { runsOf } from './random-runs.ts';

it('draws one in five by day, one at least, and all by night', () => {
  expect([1, 5, 7, 300].map((whole) => runsOf(whole, false))).toEqual([1, 1, 2, 60]);
  expect(runsOf(300, true)).toBe(300);
});

it('gives a test its share, of a number stated or not', () => {
  expect([drawn({ numRuns: 30 }), drawn()]).toEqual([runsOf(30), runsOf(100)]);
});

it('gives a test of a fixed seed all its cases, and every example beside a random one', () => {
  expect(drawn({ numRuns: 30, seed: 7 })).toBe(30);
  expect(drawn({ numRuns: 10, examples: [[1], [2], [3], [4]] })).toBe(Math.max(5, runsOf(10)));
});

/** How many cases `fc.assert` draws given `parameters`. */
function drawn(
  parameters: Pick<fc.Parameters<[number]>, 'numRuns' | 'seed' | 'examples'> = {},
): number {
  let count = 0;
  fc.assert(
    fc.property(fc.integer(), () => {
      count += 1;
    }),
    parameters,
  );
  return count;
}
