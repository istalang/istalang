/**
 * Sequence positions (§10.2, §19.3) count from the end when negative. Indexing requires an
 * item there. Slices clamp after resolving their bounds, using the direction's open limits;
 * an omitted backward stop lies before index 0, distinct from an explicit -1.
 */

import { rangeEndLayout } from '../foundation/language/well-known/variants.ts';
import { Panic } from '../runtime/natives/panic.ts';
import { countOf, exclusiveStop, type RangeValue } from './ranges.ts';

/** The absolute position of a written index or bound. */
function absolute(key: bigint, size: bigint): bigint {
  return key < 0n ? size + key : key;
}

/** The position of a single item, or undefined outside either end. */
export function atPosition(key: bigint, length: number): number | undefined {
  const size = BigInt(length);
  const position = absolute(key, size);
  return position >= 0n && position < size ? Number(position) : undefined;
}

/** The position the index names, panicking with the original key if no item is there. */
export function checkedIndex(key: bigint, length: number, what: string): number {
  const position = atPosition(key, length);
  if (position === undefined) {
    throw new Panic(`Index ${key} is out of range for ${what} of length ${length}.`);
  }
  return position;
}

/** Bounded sequence coordinates, with an exclusive stop in the direction of travel. */
function sliceLimits(range: RangeValue, length: number) {
  const size = BigInt(length);
  const forward = range.step > 0n;
  const low = forward ? 0n : -1n;
  const high = size + low;
  const clamp = (value: bigint) => {
    if (value < low) {
      return low;
    }
    return value > high ? high : value;
  };
  const resolve = (written: bigint) => absolute(written, size);
  const openStart = forward ? low : high;
  const openEnd = forward ? high : low;
  const start = range.start === undefined ? openStart : clamp(resolve(range.start));
  const stop = exclusiveStop(range, resolve);
  const end = stop === undefined ? openEnd : clamp(stop);
  return { start, end, step: range.step };
}

/** An empty forward slice inserts at its clamped start. */
function spanOf({ start, end }: { readonly start: bigint; readonly end: bigint }) {
  return { kind: 'span' as const, start: Number(start), end: Number(end < start ? start : end) };
}

/** `slice(start, end)` uses a forward range with an exclusive or open end. */
export function sliceBounds(length: number, start: bigint, end: bigint | undefined) {
  const stop =
    end === undefined
      ? { kind: rangeEndLayout.open }
      : { kind: rangeEndLayout.exclusive, value: end };
  return spanOf(sliceLimits({ start, end: stop, step: 1n }, length));
}

/** The items `slice(start, end)` selects. */
export function sliced<T>(items: readonly T[], start: bigint, end: bigint | undefined): T[] {
  const bounds = sliceBounds(items.length, start, end);
  return items.slice(bounds.start, bounds.end);
}

type Selection =
  | ReturnType<typeof spanOf>
  | { readonly kind: 'stepped'; readonly positions: readonly number[] };

/** A contiguous slice can resize the sequence; a strided selection replaces individual items. */
export function selectionOf(range: RangeValue, length: number): Selection {
  const limits = sliceLimits(range, length);
  if (limits.step === 1n) {
    return spanOf(limits);
  }
  const count = Number(countOf(limits));
  const positions = Array.from({ length: count }, (_, i) =>
    Number(limits.start + BigInt(i) * limits.step),
  );
  return { kind: 'stepped', positions };
}

/** The items of `items` that `selection` selects, in its order. */
export function selected<T>(items: readonly T[], selection: Selection): T[] {
  if (selection.kind === 'span') {
    return items.slice(selection.start, selection.end);
  }
  return selection.positions.map((position) => items[position] as T);
}

/** Replacing `count` items from `start` with `items`. */
interface Splice<T> {
  readonly start: number;
  readonly count: number;
  readonly items: readonly T[];
}

/**
 * The splices, in order, replacing what `selection` selects by `replacement`: a span by any number
 * of items, every step-th position by exactly as many as it selects, one each.
 */
export function splicesOf<T>(
  selection: Selection,
  replacement: readonly T[],
): readonly Splice<T>[] {
  if (selection.kind === 'span') {
    return [{ start: selection.start, count: selection.end - selection.start, items: replacement }];
  }
  const { positions } = selection;
  if (replacement.length !== positions.length) {
    throw new Panic(
      `A stepped slice of ${positions.length} items can't be replaced by ${replacement.length}.`,
    );
  }
  return positions.map((position, index) => ({
    start: position,
    count: 1,
    items: [replacement[index] as T],
  }));
}
