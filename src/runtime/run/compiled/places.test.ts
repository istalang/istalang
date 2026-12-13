/**
 * Lends (proposal 25B, rule 7; K6): a reference to an element holds every container on its path,
 * so a write through it changes the element in place, while a write the checker missed copies a
 * held container and the lend panics where it next looks, never writing into a slot that moved.
 * A missing key panics as indexing does; nested lends and siblings sharing a path write in place;
 * an unwinding termination ends a lend unchecked, letting go of its holds.
 */

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  arrayValue,
  holdersOf,
  structValue,
  tupleValue,
} from '../../../definition/values/builders.ts';
import { type MapValue, valueSemanticsOf } from '../../../definition/values/equality.ts';
import type { CompositeValue, Value } from '../../../definition/values/values.ts';
import { Panic } from '../../natives/panic.ts';
import { lentPlaceChanged } from '../holders/lifetimes/lends.ts';
import type { Reference } from '../objects/reference.ts';
import {
  element,
  field,
  holdersAlong,
  type PlacesOverCell,
  placesOver,
  pushedThrough,
  shiftedThrough,
} from './places.test-kit.ts';

/** `value` as plain data: arrays and a struct's fields as arrays, a map as its entries. */
function plain(value: Value): unknown {
  if (typeof value !== 'object' || value === null) {
    return value;
  }
  const composite = value as CompositeValue;
  switch (composite.kind) {
    case 'array':
    case 'tuple':
      return composite.elements.map(plain);
    case 'struct':
    case 'variant':
      return composite.fields.map(plain);
    case 'map':
      return composite.entries.map(([key, entry]) => [plain(key), plain(entry)]);
    default:
      return composite;
  }
}

/** `[[1], [2], [3]]`. */
function rows(): Value {
  return arrayValue([arrayValue([1n]), arrayValue([2n]), arrayValue([3n])]);
}

describe('a lend', () => {
  it('writes into its element in place, holding its container only while it lasts', () => {
    const over = placesOver(rows());
    const { places, cell, copied } = over;
    const lent = places.lend('cell', cell, [element(1n)]);
    expect(holdersOf(cell.value as CompositeValue)).toBe(2);
    pushedThrough(over, lent, 9n);
    places.storeReference(lent, [element(0n)], 8n, false);
    places.endLend(lent);
    expect(copied).toEqual([]);
    expect(holdersOf(cell.value as CompositeValue)).toBe(1);
    expect(plain(cell.value)).toEqual([[1n], [8n, 9n], [3n]]);
  });

  it("finds a map's element by key, and panics as indexing does where none stands", () => {
    const values = valueSemanticsOf([]);
    const over = placesOver(values.mapOf([['a', arrayValue([1n])]]) as Value);
    const lent = over.places.lend('cell', over.cell, [element('a')]);
    pushedThrough(over, lent, 2n);
    over.places.endLend(lent);
    expect(plain(over.cell.value)).toEqual([['a', [1n, 2n]]]);
    expect(() => over.places.lend('cell', over.cell, [element('b')])).toThrow(
      new Panic('The map holds no such key.'),
    );
    expect(() =>
      placesOver(rows()).places.lend('cell', placesOver(rows()).cell, [element(5n)]),
    ).toThrow(new Panic('Index 5 is out of range for an array of length 3.'));
  });

  it('counts an element from the end when its key is negative', () => {
    const over = placesOver(rows());
    const lent = over.places.lend('cell', over.cell, [element(-1n)]);
    pushedThrough(over, lent, 4n);
    over.places.endLend(lent);
    expect(plain(over.cell.value)).toEqual([[1n], [2n], [3n, 4n]]);
  });

  it('opens its path, copying a container another holder shares, which then stays as it was', () => {
    const over = placesOver(rows());
    const { places, lifetimes, cell } = over;
    const kept = cell.value;
    lifetimes.hold(kept);
    const lent = places.lend('cell', cell, [element(0n)]);
    pushedThrough(over, lent, 5n);
    places.endLend(lent);
    expect(plain(kept)).toEqual([[1n], [2n], [3n]]);
    expect(plain(cell.value)).toEqual([[1n, 5n], [2n], [3n]]);
  });

  it('follows a container a write through it copies, the holder sharing it made during the lend', () => {
    const over = placesOver(rows());
    const { places, lifetimes, cell } = over;
    const lent = places.lend('cell', cell, [element(2n)]);
    const kept = cell.value;
    lifetimes.hold(kept);
    pushedThrough(over, lent, 6n);
    places.endLend(lent);
    expect(plain(kept)).toEqual([[1n], [2n], [3n]]);
    expect(plain(cell.value)).toEqual([[1n], [2n], [3n, 6n]]);
    expect(holdersAlong(over, cell.value, [element(2n)])).toEqual([1]);
  });

  it.each([
    [
      'a shift through a reference to its container',
      (over: ReturnType<typeof placesOver>) =>
        shiftedThrough(over, over.places.reference('cell', over.cell, [])),
    ],
    [
      "a write to another element through its container's reference",
      (over: ReturnType<typeof placesOver>) =>
        over.places.storeReference(
          over.places.reference('cell', over.cell, []),
          [element(0n)],
          arrayValue([0n]),
          true,
        ),
    ],
    [
      'a reassignment of its root',
      (over: ReturnType<typeof placesOver>) => over.places.storeCell(over.cell, [], rows(), true),
    ],
  ])('panics at its next access after %s, writing nothing into the moved slot', (_, missed) => {
    const over = placesOver(rows());
    const lent = over.places.lend('cell', over.cell, [element(1n)]);
    missed(over);
    const after = plain(over.cell.value);
    expect(() => pushedThrough(over, lent, 7n)).toThrow(new Panic(lentPlaceChanged));
    expect(() => over.places.endLend(lent)).toThrow(new Panic(lentPlaceChanged));
    expect(plain(over.cell.value)).toEqual(after);
  });

  it('panics where a primitive element shifted, and writes one in place otherwise', () => {
    const counts = () => arrayValue([1n, 2n, 3n]);
    const kept = placesOver(counts());
    const lent = kept.places.lend('cell', kept.cell, [element(1n)]);
    kept.places.storeReference(lent, [], 5n, false);
    kept.places.endLend(lent);
    expect(plain(kept.cell.value)).toEqual([1n, 5n, 3n]);
    const shifted = placesOver(counts());
    const moved = shifted.places.lend('cell', shifted.cell, [element(1n)]);
    shiftedThrough(shifted, shifted.places.reference('cell', shifted.cell, []));
    expect(() => shifted.places.storeReference(moved, [], 5n, false)).toThrow(
      new Panic(lentPlaceChanged),
    );
    expect(plain(shifted.cell.value)).toEqual([2n, 3n]);
  });

  it("writes a map's element by an equal key it holds, keeping its stored key and counts", () => {
    const values = valueSemanticsOf([]);
    const stored = tupleValue([arrayValue([1n])]);
    const over = placesOver(values.mapOf([[stored, 1n]]) as Value);
    const probe = over.lifetimes.adopt(tupleValue([arrayValue([1n])])) as CompositeValue;
    over.places.storeCell(over.cell, [element(probe)], 2n, true);
    const [key, value] = (over.cell.value as MapValue).entries[0] ?? [];
    expect({
      same: key === stored,
      value,
      stored: holdersOf(stored),
      probe: holdersOf(probe),
    }).toEqual({ same: true, value: 2n, stored: 1, probe: 1 });
  });

  it("panics where a map's lent entry was removed", () => {
    const values = valueSemanticsOf([]);
    const over = placesOver(
      values.mapOf([
        ['a', 1n],
        ['b', 2n],
      ]) as Value,
    );
    const lent = over.places.lend('cell', over.cell, [element('b')]);
    const { root, node } = over.lifetimes.opened(over.cell.value, [], 0);
    over.cell.value = root;
    values.deleteEntryInPlace(node as never, 'b');
    expect(() => over.places.endLend(lent)).toThrow(new Panic(lentPlaceChanged));
  });

  it('lets a nested lend, and a reference made from it, write in place', () => {
    const order = (line: bigint) => structValue(0, [arrayValue([line]), 0n]);
    const over = placesOver(arrayValue([order(1n), order(2n)]));
    const { places, cell, copied } = over;
    const self = places.lend('cell', cell, [element(1n)]);
    const lines = places.reference('reference', self as never, [field(0)]);
    pushedThrough(over, lines, 3n);
    const first = places.lend('reference', self as never, [field(0), element(0n)]);
    places.storeReference(first, [], 9n, false);
    places.endLend(first);
    places.storeReference(self, [field(1)], 1n, false);
    places.endLend(self);
    expect(copied).toEqual([]);
    expect(plain(cell.value)).toEqual([
      [[1n], 0n],
      [[9n, 3n], 1n],
    ]);
  });

  it('lets a sibling reference sharing its path write in place', () => {
    const over = placesOver(structValue(0, [rows(), arrayValue([0n])]));
    const { places, cell, copied } = over;
    const lent = places.lend('cell', cell, [field(0), element(0n)]);
    const sibling = places.reference('cell', cell, [field(1)]);
    pushedThrough(over, sibling, 1n);
    pushedThrough(over, lent, 2n);
    places.endLend(lent);
    expect(copied).toEqual([]);
    expect(plain(cell.value)).toEqual([
      [[1n, 2n], [2n], [3n]],
      [0n, 1n],
    ]);
  });

  it('nests a thousand deep, each lend made from the one outside it, holding its own containers', () => {
    const depth = 1000;
    let tree: Value = arrayValue([0n]);
    for (let level = 1; level < depth; level += 1) {
      tree = arrayValue([tree]);
    }
    const { places, lifetimes, cell, copied } = placesOver(tree);
    const lends = [places.lend('cell', cell, [element(0n)])];
    for (let level = 1; level < depth; level += 1) {
      lends.push(places.lend('reference', lends.at(-1) as never, [element(0n)]));
    }
    places.storeReference(lends.at(-1) as never, [], 7n, false);
    for (const lent of lends.toReversed()) {
      places.endLend(lent);
    }
    let innermost = cell.value;
    for (let level = 0; level < depth; level += 1) {
      innermost = places.load('register', innermost, [element(0n)]);
    }
    expect({ innermost, copied: copied.length, open: !lifetimes.lends.isEmpty }).toEqual({
      innermost: 7n,
      copied: 0,
      open: false,
    });
  });

  it.each([
    ['two fields of one element', [element(0n), field(0)], [element(0n), field(1)], [[9n, 8n]]],
    ['elements of two fields', [field(0), element(0n)], [field(1), element(0n)], [[9n], [8n]]],
  ])(
    'lets two lends of one call, sharing a path, write in place: %s',
    (_, first, second, gives) => {
      const pair = () => structValue(0, [arrayValue([1n]), arrayValue([2n])]);
      const { places, cell, copied } = placesOver(
        first[0]?.kind === 'element' ? arrayValue([pair()]) : pair(),
      );
      const one = places.lend('cell', cell, first);
      const two = places.lend('cell', cell, second);
      places.storeReference(one, [], 9n, true);
      places.storeReference(two, [], 8n, true);
      places.endLend(two);
      places.endLend(one);
      expect(copied).toEqual([]);
      expect(plain(cell.value)).toEqual(gives);
    },
  );

  it('ends unchecked, innermost first, letting go of its holds, as a termination unwinds past it', () => {
    const over = placesOver(arrayValue([rows()]));
    const { places, lifetimes, cell } = over;
    const outer = places.lend('cell', cell, [element(0n)]);
    const inner = places.lend('reference', outer as never, [element(1n)]);
    lifetimes.unwound(new Panic('elsewhere'), outer as never, inner as never);
    expect(lifetimes.lends.isEmpty).toBe(false);
    lifetimes.disposingPastPanics(() =>
      lifetimes.unwound(new Panic('elsewhere'), outer as never, inner as never),
    );
    expect(lifetimes.lends.isEmpty).toBe(true);
    expect(holdersAlong(over, cell.value, [element(0n), element(1n)])).toEqual([1, 1]);
  });
});

/** What a lent call does: writes through its reference, shares the container, or a missed write. */
type Act =
  | { readonly kind: 'push'; readonly item: bigint }
  | { readonly kind: 'set'; readonly item: bigint }
  | { readonly kind: 'share' }
  | { readonly kind: 'missed'; readonly how: 'shift' | 'other' | 'reassign' };

const act: fc.Arbitrary<Act> = fc.oneof(
  fc.record({ kind: fc.constant('push' as const), item: fc.bigInt({ min: 0n, max: 99n }) }),
  fc.record({ kind: fc.constant('set' as const), item: fc.bigInt({ min: 0n, max: 99n }) }),
  fc.record({ kind: fc.constant('share' as const) }),
  fc.record({
    kind: fc.constant('missed' as const),
    how: fc.constantFrom('shift' as const, 'other' as const, 'reassign' as const),
  }),
);

/** A lent call's run over `[[1], [2], [3]]` lent at `at`: the acts done up to a missed write. */
interface LentRun {
  readonly over: PlacesOverCell;
  readonly lent: Reference;
  /** Another lend of the same call, to the next row, ended first; none where the call lends one. */
  readonly sibling: Reference | undefined;
  readonly at: number;
  /** The rows as writing each act in place gives them. */
  readonly model: bigint[][];
  /** Each value a share took, with what it was then. */
  readonly shared: { readonly value: Value; readonly was: unknown }[];
}

/** Does `each` in `run`; whether it was a missed write, after which the call does nothing more. */
function done(run: LentRun, each: Act): boolean {
  const { over, lent, at, model } = run;
  const { places, lifetimes, cell } = over;
  const row = model[at] ?? [];
  switch (each.kind) {
    case 'push':
      pushedThrough(over, lent, each.item);
      row.push(each.item);
      return false;
    case 'set':
      places.storeReference(lent, [element(0n)], each.item, false);
      row[0] = each.item;
      return false;
    case 'share':
      lifetimes.hold(cell.value);
      run.shared.push({ value: cell.value, was: plain(cell.value) });
      return false;
    case 'missed':
      missedWrite(over, at, each.how);
      return true;
    default: {
      const unhandled: never = each;
      return unhandled;
    }
  }
}

/** A write the checker missed to the lent element's container, through no lend. */
function missedWrite(over: PlacesOverCell, at: number, how: 'shift' | 'other' | 'reassign'): void {
  const { places, cell } = over;
  const container = places.reference('cell', cell, []);
  if (how === 'shift') {
    shiftedThrough(over, container);
  } else if (how === 'other') {
    places.storeReference(container, [element(BigInt((at + 1) % 3))], 0n, false);
  } else {
    places.storeCell(cell, [], rows(), true);
  }
}

/** How a lent call ends: its end's panic, or the rows and what each share kept. */
function ended(run: LentRun): unknown {
  try {
    if (run.sibling !== undefined) {
      run.over.places.endLend(run.sibling);
    }
    run.over.places.endLend(run.lent);
  } catch (error) {
    return error;
  }
  return {
    rows: plain(run.over.cell.value),
    shared: run.shared.map(({ value }) => plain(value)),
    open: !run.over.lifetimes.lends.isEmpty,
  };
}

describe('a write through a lend', () => {
  it('equals the write in place, beside a sibling lend or not, a missed write panicking and never lost silently', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 2 }),
        fc.array(act, { maxLength: 8 }),
        fc.boolean(),
        fc.boolean(),
        (at, acts, copiesEveryWrite, lendsTwo) => {
          const over = placesOver(rows(), copiesEveryWrite);
          const lent = over.places.lend('cell', over.cell, [element(BigInt(at))]);
          const sibling = lendsTwo
            ? over.places.lend('cell', over.cell, [element(BigInt((at + 1) % 3))])
            : undefined;
          const run: LentRun = { over, lent, sibling, at, model: [[1n], [2n], [3n]], shared: [] };
          const missed = acts.some((each) => done(run, each));
          expect(ended(run)).toEqual(
            missed
              ? new Panic(lentPlaceChanged)
              : { rows: run.model, shared: run.shared.map(({ was }) => was), open: false },
          );
        },
      ),
    );
  });
});
