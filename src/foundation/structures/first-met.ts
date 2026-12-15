/**
 * Numbers given to keys in the order they are first met, both ways: a key's number, and the key a
 * number stands for. A table renumbered into numbers of its own (a cache's, a canonical form's)
 * numbers what it meets so, and reads each number back to the key it was given for.
 */

import { memo } from './memo/index.ts';
import { unreachable } from './unreachable.ts';

/** Keys numbered from 0 in the order first met (the banner). */
export class FirstMetNumbering<Key> {
  readonly #numbers = new Map<Key, number>();
  readonly #keys: Key[] = [];

  /** How many keys were met. */
  get count(): number {
    return this.#keys.length;
  }

  /** `key`'s number: the next one the first time `key` is met. */
  numberOf(key: Key): number {
    return memo(this.#numbers, key, () => this.#keys.push(key) - 1);
  }

  /** The key `number` was given to; a number never given is a broken invariant. */
  keyOf(number: number): Key {
    return this.#keys[number] ?? unreachable(`No key was numbered ${String(number)}.`);
  }
}
