/**
 * Where an index or a key lands (§10.2, §19.3), and the panics when none does. A sequence
 * position counts from the end when negative, and an item must stand there; a map's key must be
 * one it holds. The std's natives index by these, and so does the runtime, finding an element's
 * slot for a place (§7.3), so both panic alike; it sits beneath both.
 */

import { Panic } from './panic.ts';

/** The absolute position of a written index or bound: a negative one counts from `size`. */
export function absolutePosition(key: bigint, size: bigint): bigint {
  return key < 0n ? size + key : key;
}

/** The position of a single item, or undefined outside either end. */
export function atPosition(key: bigint, length: number): number | undefined {
  const size = BigInt(length);
  const position = absolutePosition(key, size);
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

/** `position`, a key's entry in a map, or the panic of a map that holds no such key. */
export function checkedEntry(position: number | undefined): number {
  if (position === undefined) {
    throw new Panic('The map holds no such key.');
  }
  return position;
}
