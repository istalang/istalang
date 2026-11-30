/**
 * Computing a value once per key (architecture, "State: derive, never mirror"): every derived
 * result is memoized on the immutable input it derives from, so a new input is a new key and
 * nothing is ever invalidated by hand.
 *
 * A computed `undefined` is remembered like any other value: the cache keeps one object of this
 * unit's own in its place, so a single lookup tells a value kept from none. A cache that may hold
 * an `undefined` is therefore read through `memo` only, never directly.
 */

/** What `memo` keeps values in: a `Map`, or a `WeakMap` when the key's lifetime should decide. */
export interface MemoCache<Key, Value> {
  readonly get: (key: Key) => Value | undefined;
  readonly set: (key: Key, value: Value) => unknown;
}

/** What a cache keeps for a computed `undefined` (the banner). */
const keptUndefined = Object.freeze({});

/** The value `compute` gives for `key`, computed the first time and remembered in `cache`. */
export function memo<Key, Value>(
  cache: MemoCache<Key, Value>,
  key: Key,
  compute: () => Value,
): Value {
  const known = cache.get(key);
  if (known !== undefined) {
    return (known === keptUndefined ? undefined : known) as Value;
  }
  const value = compute();
  cache.set(key, (value === undefined ? keptUndefined : value) as Value);
  return value;
}

/**
 * Values each derived from a sequence of objects, such as a module's items: the same objects in the
 * same order find a value again, and a value goes once one of its objects is collected.
 */
export class SequenceMemo<Item extends object, Value> {
  readonly #root: SequenceNode<Item, Value> = {};

  /** The value `compute` gives for `items`, computed the first time they are asked for. */
  get(items: readonly Item[], compute: () => Value): Value {
    let node = this.#root;
    for (const item of items) {
      node.next ??= new WeakMap();
      node = memo(node.next, item, () => ({}));
    }
    node.found ??= { value: compute() };
    return node.found.value;
  }
}

/**
 * One step of a sequence: the steps after it, and the value of the sequence ending at it. A step
 * that ends a sequence needs no `next`, so it is made once a longer sequence goes through it.
 */
interface SequenceNode<Item extends object, Value> {
  next?: WeakMap<Item, SequenceNode<Item, Value>>;
  found?: { readonly value: Value };
}
