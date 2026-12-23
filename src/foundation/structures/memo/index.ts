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

/** Makes the cache of one step of a `SequenceMemo`: `weakly` or `strongly`. */
type StepCache<Item> = <Step>() => MemoCache<Item, Step>;

/** Keeps a sequence's value until one of its objects is collected. */
export const weakly = <Step>(): MemoCache<object, Step> => new WeakMap<object, Step>();

/** Keeps a sequence's value, whatever its items are, as long as the memo. */
export const strongly = <Step>(): MemoCache<unknown, Step> => new Map<unknown, Step>();

/**
 * Values each derived from a sequence, such as a module's items or an input's arguments: the same
 * items, by identity, in the same order find a value again. It costs a lookup per item, whatever
 * the memo holds.
 */
export class SequenceMemo<Item, Value> {
  readonly #root: SequenceNode<Item, Value> = {};
  readonly #stepCache: StepCache<Item>;

  /** A memo whose steps `stepCache` keeps. */
  constructor(stepCache: StepCache<Item>) {
    this.#stepCache = stepCache;
  }

  /** The value `compute` gives for `items`, computed the first time they are asked for. */
  get(items: readonly Item[], compute: () => Value): Value {
    let node = this.#root;
    for (const item of items) {
      node.next ??= this.#stepCache<SequenceNode<Item, Value>>();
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
interface SequenceNode<Item, Value> {
  next?: MemoCache<Item, SequenceNode<Item, Value>>;
  found?: { readonly value: Value };
}
