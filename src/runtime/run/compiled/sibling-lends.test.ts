/**
 * Lends open together (K6: "within one call's arguments"): `swap(&points[0].x, &points[0].y)` and
 * `f(&xs[0], &xs[1])` hold the same containers twice over, which must write in place, end in the
 * reverse of their start, and, as a termination unwinds past them, end in that order whatever the
 * order of the registers that hold them.
 */

import { describe, expect, it } from 'vitest';
import { arrayValue, holdersOf, structValue } from '../../../definition/values/builders.ts';
import type { CompositeValue, Value } from '../../../definition/values/values.ts';
import { Panic } from '../../natives/panic.ts';
import { element, field, placesOver, pushedThrough } from './places.test-kit.ts';

describe('lends open together', () => {
  it('write their elements of one array in place, with no copy', () => {
    const over = placesOver(arrayValue([arrayValue([1n]), arrayValue([2n]), arrayValue([3n])]));
    const { places, cell, copied } = over;
    const first = places.lend('cell', cell, [element(0n)]);
    const second = places.lend('cell', cell, [element(1n)]);
    pushedThrough(over, second, 5n);
    pushedThrough(over, first, 6n);
    places.endLend(second);
    places.endLend(first);
    expect(copied).toEqual([]);
    expect(holdersOf(cell.value as CompositeValue)).toBe(1);
  });

  it("write two fields of one element in place, a swap's lends", () => {
    const over = placesOver(arrayValue([structValue(0, [1n, 2n])]));
    const { places, cell, copied } = over;
    const x = places.lend('cell', cell, [element(0n), field(0)]);
    const y = places.lend('cell', cell, [element(0n), field(1)]);
    places.storeReference(y, [], 1n, false);
    places.storeReference(x, [], 2n, false);
    places.endLend(y);
    places.endLend(x);
    expect(copied).toEqual([]);
    const [point] = (cell.value as unknown as { elements: { fields: Value[] }[] }).elements;
    expect(point?.fields).toEqual([2n, 1n]);
  });

  it('end, as a termination unwinds past them, whichever register is passed first', () => {
    const over = placesOver(arrayValue([arrayValue([1n]), arrayValue([2n])]));
    const { places, lifetimes, cell } = over;
    const root = cell.value;
    const first = places.lend('cell', cell, [element(0n)]);
    const second = places.lend('cell', cell, [element(1n)]);
    lifetimes.disposingPastPanics(() =>
      lifetimes.unwound(new Panic('elsewhere'), first as never, second as never),
    );
    expect(lifetimes.lends.isEmpty).toBe(true);
    expect(holdersOf(root as CompositeValue)).toBe(1);
  });
});
