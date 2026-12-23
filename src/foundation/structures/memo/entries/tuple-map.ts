/**
 * Values by tuples whose items compare by identity, such as an input's name and arguments: a tuple
 * finds the value made for the same items in the same order. It keeps its tuples as a tree of their
 * prefixes, so finding one costs a lookup per item, whatever the map holds.
 */

import { memo } from '../index.ts';

/** One prefix of the tuples kept: the longer ones under it, and its own value once made. */
interface Prefix<Value> {
  readonly next: Map<unknown, Prefix<Value>>;
  found?: { readonly value: Value };
}

export class TupleMap<Value> {
  readonly #root: Prefix<Value> = { next: new Map() };

  /** The value of `tuple`, which `make` gives the first time it is asked for. */
  get(tuple: readonly unknown[], make: () => Value): Value {
    let prefix = this.#root;
    for (const item of tuple) {
      prefix = memo(prefix.next, item, () => ({ next: new Map() }));
    }
    prefix.found ??= { value: make() };
    return prefix.found.value;
  }
}
