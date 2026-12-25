/**
 * A chain of functions each calling the next is as long as a program writes it: the rule sums a
 * function up from its callees' summaries, and no walk of the call graph is one frame of the
 * host's stack per callee, nor walks a callee's whole chain again for each caller.
 */

import { describe, expect, it } from 'vitest';
import { findingsIn } from '../lifetimes.test-kit.ts';

/** `count` functions, each calling the next as `link` writes it, the last one `last`. */
function chainOf(
  count: number,
  link: (name: string, next: string) => string,
  last: (name: string) => string,
): string {
  const names = Array.from({ length: count }, (_, index) => `f${index + 1}`);
  return names
    .map((name, index) => {
      const next = names[index + 1];
      return next === undefined ? last(name) : link(name, next);
    })
    .join('\n');
}

const chains = {
  'taking a value': (count: number) =>
    chainOf(
      count,
      (name, next) => `fn ${name}(x: Int) -> Int: ${next}(x)`,
      (name) => `fn ${name}(x: Int) -> Int: x`,
    ),
  'taking a reference': (count: number) =>
    chainOf(
      count,
      (name, next) => `fn ${name}(xs: &Array<Int>) -> Int: ${next}(&xs)`,
      (name) => `fn ${name}(xs: &Array<Int>) -> Int: xs.length()`,
    ),
};

/** The milliseconds checking `main`, which must check, takes. */
function timeToCheck(main: string): number {
  const before = performance.now();
  findingsIn(main);
  return performance.now() - before;
}

describe.each(Object.entries(chains))('a chain of functions %s', (_, chain) => {
  it('checks at 5,000 functions', () => {
    expect(findingsIn(chain(5000))).toEqual([]);
  });

  it('checks in time linear in its length', () => {
    const short = Math.min(timeToCheck(chain(400)), timeToCheck(chain(400)));
    const long = Math.min(timeToCheck(chain(1600)), timeToCheck(chain(1600)));
    // Four times the functions: four times the work, where a walk per caller makes it sixteen.
    expect(long / short).toBeLessThan(8);
  });
});
