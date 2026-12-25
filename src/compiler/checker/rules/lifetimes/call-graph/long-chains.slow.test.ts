/**
 * A chain of functions each calling the next is as long as a program writes it: the rule sums a
 * function up from its callees' summaries, and no walk of the call graph is one frame of the
 * host's stack per callee. That a chain is walked once in all, not once per caller, is counted
 * where the walks are (foundation/structures/graphs/components.test.ts, memo/entries/
 * asked-first.test.ts).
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

describe.each(Object.entries(chains))('a chain of functions %s', (_, chain) => {
  it('checks at 5,000 functions', () => {
    expect(findingsIn(chain(5000))).toEqual([]);
  });
});
