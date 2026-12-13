/**
 * The oracle selects actual indices in traversal order using the written endpoint comparison,
 * independent of the half-open coordinates that natives derive. Single reads and forward spans
 * also agree with JavaScript's at and slice, including limits outside the sequence.
 */

import fc from 'fast-check';
import { expect, it } from 'vitest';
import { atPosition, checkedIndex } from '../runtime/natives/indexing.ts';
import { Panic } from '../runtime/natives/panic.ts';
import { selected, selectionOf, sliceBounds, splicesOf } from './positions.ts';
import type { RangeValue } from './ranges.ts';

const sizes = fc.integer({ min: 0, max: 20 });
const bound = fc.oneof(
  fc.bigInt({ min: -30n, max: 30n }),
  fc.constantFrom(2n ** 80n, -(2n ** 80n)),
);
const start = fc.option(bound, { nil: undefined });
const step = fc.constantFrom(1n, -1n, 2n, -2n, 3n, -3n, 2n ** 80n);
const end = fc.oneof(
  fc.constant({ kind: 'Open' } as const),
  fc.record({ kind: fc.constantFrom('Inclusive' as const, 'Exclusive' as const), value: bound }),
);
const ranges = fc.record({ start, end, step });

function indices(size: number): number[] {
  return Array.from({ length: size }, (_, i) => i);
}

/** Walk the legal positions, keeping the first in bounds and every stride thereafter. */
function selectedPositions(size: number, range: RangeValue) {
  const forward = range.step > 0n;
  const position = (v: bigint) => Number(v < 0n ? BigInt(size) + v : v);
  const openStart = forward ? 0 : size - 1;
  const first = range.start === undefined ? openStart : position(range.start);
  const endpoint = range.end;
  const order = forward ? indices(size) : indices(size).reverse();
  const candidates = order.filter((i) => {
    if (forward ? i < first : i > first) {
      return false;
    }
    if (endpoint.kind === 'Open') {
      return true;
    }
    const last = position(endpoint.value);
    if (endpoint.kind === 'Inclusive' && i === last) {
      return true;
    }
    return forward ? i < last : i > last;
  });
  return candidates.filter((_, n) => BigInt(n) % range.step === 0n);
}

function orPanic<T>(run: () => T): T | 'panic' {
  try {
    return run();
  } catch (error) {
    if (error instanceof Panic) {
      return 'panic';
    }
    throw error;
  }
}

it('indexes from either end like at, and panics only when there is no such item', () => {
  fc.assert(
    fc.property(sizes, bound, (size, key) => {
      const expected = indices(size).at(Number(key));
      expect(atPosition(key, size)).toBe(expected);
      expect(orPanic(() => checkedIndex(key, size, 'an array'))).toBe(expected ?? 'panic');
    }),
  );
});

it('spells slice(start, end) as the corresponding exclusive or open forward range', () => {
  fc.assert(
    fc.property(sizes, bound, start, (size, from, to) => {
      const items = indices(size);
      const span = sliceBounds(size, from, to);
      expect(items.slice(span.start, span.end)).toEqual(
        items.slice(Number(from), to === undefined ? undefined : Number(to)),
      );
    }),
  );
});

it('reads the selected positions, resolving negative endpoints before testing inclusivity', () => {
  fc.assert(
    fc.property(sizes, ranges, (size, range) => {
      const selection = selectionOf(range, size);
      expect(selected(indices(size), selection)).toEqual(selectedPositions(size, range));
    }),
  );
});

it('splices at the clamped start or replaces exactly the selected stepped items', () => {
  fc.assert(
    fc.property(sizes, ranges, sizes, (size, range, count) => {
      const items = indices(size);
      const expected = [...items];
      const replacement = indices(count).map((i) => -i - 1);
      const positions = selectedPositions(size, range);
      const selection = selectionOf(range, size);
      if (range.step === 1n) {
        expected.splice(Number(range.start ?? 0), positions.length, ...replacement);
      } else {
        for (const [i, index] of positions.entries()) {
          expected[index] = replacement[i] as number;
        }
      }
      const outcome = orPanic(() => {
        for (const splice of splicesOf(selection, replacement)) {
          items.splice(splice.start, splice.count, ...splice.items);
        }
        return items;
      });
      expect(outcome).toEqual(range.step !== 1n && count !== positions.length ? 'panic' : expected);
    }),
  );
});
