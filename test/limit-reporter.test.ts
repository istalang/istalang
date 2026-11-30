/**
 * What the limit reporter warns of: a test, or the hooks of a suite, past a third of its limit,
 * whatever the tree's shape around it.
 */

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { nearLimits, type TimedTask } from './limit-reporter.ts';
import { nearLimitShare } from './timeouts.ts';

function test(name: string, duration: number | undefined, timeout = 300): TimedTask {
  return { type: 'test', name, timeout, result: duration === undefined ? undefined : { duration } };
}

function suite(name: string, duration: number, tasks: readonly TimedTask[]): TimedTask {
  return { type: 'suite', name, tasks, result: { duration } };
}

describe('nearLimits', () => {
  it('warns of a test past a third of its own limit, and only of it', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 600 }),
        fc.integer({ min: 1, max: 600 }),
        (duration, limit) => {
          const warned = nearLimits(suite('file', duration, [test('t', duration, limit)]));
          const tests = warned.filter(({ name }) => name === 'file > t');
          expect(tests).toEqual(
            duration > limit * nearLimitShare ? [{ name: 'file > t', duration, limit }] : [],
          );
        },
      ),
    );
  });

  it("warns of a suite's hooks, its time less its children's, against its tests' largest limit", () => {
    const tree = suite('file', 260, [
      suite('slow setup', 250, [test('a', 10, 300), test('b', 10, 600)]),
      test('c', 5),
    ]);
    expect(nearLimits(tree)).toEqual([
      { name: 'file > slow setup (hooks)', duration: 230, limit: 600 },
    ]);
  });

  it('skips a test that never ran, and a suite with no test that ran', () => {
    expect(nearLimits(suite('file', 900, [test('skipped', undefined)]))).toEqual([]);
  });
});
