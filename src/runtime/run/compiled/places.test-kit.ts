/**
 * A run's places over one cell, for the lend tests: the lifetimes counting every write it copies,
 * and the writes a native and a missed write make through a reference, as natives do
 * (../externs.ts `changesOf`).
 */

import { holdersOf } from '../../../definition/values/builders.ts';
import { valueSemanticsOf } from '../../../definition/values/equality.ts';
import type { CompositeValue, Value } from '../../../definition/values/values.ts';
import { Lifetimes } from '../holders/lifetimes/index.ts';
import { Cell } from '../objects/cell.ts';
import type { Reference, Step } from '../objects/reference.ts';
import { Places } from './places.ts';

/** Places over `root`, which a cell holds, and the nodes the run's writes copied. */
export interface PlacesOverCell {
  readonly places: Places;
  readonly lifetimes: Lifetimes;
  readonly cell: Cell;
  readonly copied: CompositeValue[];
}

/** `root`, adopted by a cell, under lifetimes that copy as `copiesEveryWrite` says. */
export function placesOver(root: Value, copiesEveryWrite = false): PlacesOverCell {
  const copied: CompositeValue[] = [];
  const values = valueSemanticsOf([]);
  const lifetimes = new Lifetimes(() => [], values, {
    copiesEveryWrite,
    copied: (node) => copied.push(node),
  });
  const cell = new Cell(1, lifetimes.adopt(root), { valueCounted: true, counted: false });
  return { places: new Places(lifetimes, values), lifetimes, cell, copied };
}

/** Pushes `item` onto the array `reference` refers to, as the `push` native does. */
export function pushedThrough(
  { places, lifetimes }: PlacesOverCell,
  reference: Reference,
  item: Value,
): void {
  places.checked(reference);
  const { cell, path } = reference;
  const { root, node } = lifetimes.opened(cell.value, path, path.length);
  cell.value = root;
  lifetimes.adopt(item);
  (node as { elements: Value[] }).elements.push(item);
}

/** Removes the first element of the array `reference` refers to, as `removeAt(0)` does. */
export function shiftedThrough({ places, lifetimes }: PlacesOverCell, reference: Reference): void {
  places.checked(reference);
  const { cell, path } = reference;
  const { root, node } = lifetimes.opened(cell.value, path, path.length);
  cell.value = root;
  const [removed] = (node as { elements: Value[] }).elements.splice(0, 1);
  lifetimes.letGo(removed);
}

/** The holders of each node along `path` from `root`, down to the place's container. */
export function holdersAlong(
  { places }: PlacesOverCell,
  root: Value,
  path: readonly Step[],
): readonly number[] {
  return path.map((_, depth) =>
    holdersOf(places.load('register', root, path.slice(0, depth)) as CompositeValue),
  );
}

/** An element step by `key`. */
export function element(key: Value): Step {
  return { kind: 'element', key };
}

/** A struct's field step. */
export function field(index: number): Step {
  return { kind: 'field', index };
}
