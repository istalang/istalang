/**
 * The values of one primitive base a clause holds (proposal 21, Rule 1): finitely many literals,
 * or every value of the base but finitely many. Exact for `Int`, `String` and `Bool` (whose two
 * values a descriptor always lists), and for the bases with no literal types (`None`, `Unit`,
 * `Float`), which are all of the base or nothing. A fractional literal type (proposal 6) would be
 * an opaque atom below `Float`, never one of these sets (Rule 10).
 */

import type { LiteralValue, Type } from '../type/index.ts';
import { literalType, primitiveType } from '../type/primitives.ts';

/** Finitely many values of a base (`only`), or every value of it but finitely many. */
interface BasicSet {
  readonly cofinite: boolean;
  readonly values: ReadonlySet<LiteralValue>;
}

const none: ReadonlySet<LiteralValue> = new Set();

/** The values of a primitive or literal atom. */
function setOf(atom: Type): BasicSet {
  return atom.kind === 'literal'
    ? { cofinite: false, values: new Set([atom.value]) }
    : { cofinite: true, values: none };
}

function intersection(first: BasicSet, second: BasicSet): BasicSet {
  if (first.cofinite && second.cofinite) {
    return { cofinite: true, values: new Set([...first.values, ...second.values]) };
  }
  const [finite, other] = first.cofinite ? [second, first] : [first, second];
  return {
    cofinite: false,
    values: new Set([...finite.values].filter((value) => holds(other, value))),
  };
}

function holds(set: BasicSet, value: LiteralValue): boolean {
  return set.values.has(value) !== set.cofinite;
}

function without(set: BasicSet, removed: BasicSet): BasicSet {
  return intersection(set, { cofinite: !removed.cofinite, values: removed.values });
}

/** The values of every atom of `pos` that are of no atom of `neg`, all of one base. */
function basicSet(pos: readonly Type[], neg: readonly Type[]): BasicSet {
  const met = pos.map(setOf).reduce(intersection);
  return neg.map(setOf).reduce(without, met);
}

/** Whether no value of one base is of every atom of `pos` and of no atom of `neg`. */
export function basicEmpty(pos: readonly Type[], neg: readonly Type[]): boolean {
  const set = basicSet(pos, neg);
  return !set.cofinite && set.values.size === 0;
}

/**
 * A value of every atom of `pos` and of no atom of `neg`, all of the base `base`, as its one-value
 * type: the least listed, else the first of `0, 1, …` or `"", "a", "b", …` left; undefined for none,
 * and for a base whose values no literal type names.
 */
export function basicSample(
  base: string,
  pos: readonly Type[],
  neg: readonly Type[],
): Type | undefined {
  const set = basicSet(pos, neg);
  if (!set.cofinite) {
    const [least] = [...set.values].sort(byValue);
    return least === undefined ? undefined : literalType(least);
  }
  switch (base) {
    case 'Int':
      return literalType(firstLeft(set, (index) => BigInt(index)));
    case 'String':
      return literalType(firstLeft(set, stringNumbered));
    case 'None':
    case 'Unit':
      return primitiveType(base);
    default:
      return undefined;
  }
}

/** The first of the values `nth` numbers that `set` holds. */
function firstLeft(set: BasicSet, nth: (index: number) => LiteralValue): LiteralValue {
  let index = 0;
  while (!holds(set, nth(index))) {
    index += 1;
  }
  return nth(index);
}

const letters = 26;
const firstLetter = 'a'.charCodeAt(0);

/** The `index`-th string of `"", "a", …, "z", "aa", …`. */
function stringNumbered(index: number): string {
  return index === 0
    ? ''
    : `${stringNumbered(Math.floor((index - 1) / letters))}${String.fromCharCode(firstLetter + ((index - 1) % letters))}`;
}

function byValue(first: LiteralValue, second: LiteralValue): number {
  return String(first) < String(second) ? -1 : 1;
}
