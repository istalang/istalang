/**
 * An assignment found is one: each item in a slot it fits, a slot taking one item taken once; and
 * one is found wherever trying every choice finds one.
 */

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { assignedApart } from './assignment.ts';

/** Whether some choice of a fitting slot per item takes no single slot twice, by trying them all. */
function existsByTrying(fitting: readonly (readonly number[])[], single: ReadonlySet<number>) {
  const from = (index: number, taken: readonly number[]): boolean => {
    const options = fitting[index];
    return (
      options === undefined ||
      options.some(
        (slot) =>
          !taken.includes(slot) && from(index + 1, single.has(slot) ? [...taken, slot] : taken),
      )
    );
  };
  return from(0, []);
}

describe('assignedApart', () => {
  it('finds an assignment exactly where one exists, each item in a slot it fits', () => {
    const slot$ = fc.integer({ min: 0, max: 4 });
    fc.assert(
      fc.property(
        fc.array(fc.uniqueArray(slot$), { maxLength: 6 }),
        fc.uniqueArray(slot$),
        (fitting, singles) => {
          const single = new Set(singles);
          const found = assignedApart(fitting, {
            slots: [0, 1, 2, 3, 4],
            gives: (options, slot) => (options.includes(slot) ? slot : undefined),
            takesOne: (slot) => single.has(slot),
          });
          expect(found !== undefined).toBe(existsByTrying(fitting, single));
          const taken = (found ?? []).map(([slot]) => slot);
          expect(taken.every((slot, index) => fitting[index]?.includes(slot))).toBe(true);
          const once = taken.filter((slot) => single.has(slot));
          expect(new Set(once).size).toBe(once.length);
        },
      ),
    );
  });

  it('gives a later item the slot an earlier one fits too', () => {
    const found = assignedApart(['both', 'first'], {
      slots: ['first', 'second'],
      gives: (item, slot) => (item === 'both' || item === slot ? slot : undefined),
      takesOne: () => true,
    });
    expect(found?.map(([slot]) => slot)).toEqual(['second', 'first']);
  });
});
