/**
 * The values of one primitive base a clause holds (proposal 21, Rule 1, design 3.4).
 *
 * - `Int`'s are a union of intervals, sorted and apart, an end left out where it is unbounded: a
 *   literal is one point, `Int` the whole line, and `Int - 0` two rays, so a range (B130) is one
 *   more interval and meets, differences and emptiness stay exact.
 * - Any other base's are finitely many values, or every value of it but finitely many: exact for
 *   `String` and `Bool` (whose two values a descriptor always lists), and for the bases with no
 *   literal types (`None`, `Unit`, `Float`), which are all of the base or nothing. A fractional
 *   literal type (proposal 6) would be an opaque atom below `Float`, never one of these (Rule 10).
 */

import type { LiteralValue, Type } from '../type/index.ts';
import { literalType, primitiveType } from '../type/primitives.ts';

/** Integers from `low` to `high`, an end undefined where it is unbounded. */
interface Interval {
  readonly low?: bigint | undefined;
  readonly high?: bigint | undefined;
}

/** Intervals sorted and apart (the banner). */
type Intervals = readonly Interval[];

/** Finitely many values of a base, or every value of it but finitely many (`cofinite`). */
interface ValueSet {
  readonly cofinite: boolean;
  readonly values: ReadonlySet<LiteralValue>;
}

const everyInteger: Intervals = [{}];

/** The integers of a primitive or literal atom of base `Int`. */
function intervalsOf(atom: Type): Intervals {
  return atom.kind === 'literal' && typeof atom.value === 'bigint'
    ? [{ low: atom.value, high: atom.value }]
    : everyInteger;
}

/** The integers both hold, still sorted and apart. */
function intervalsMet(first: Intervals, second: Intervals): Intervals {
  const met: Interval[] = [];
  for (const one of first) {
    for (const other of second) {
      const low = greater(one.low, other.low);
      const high = lesser(one.high, other.high);
      if (low === undefined || high === undefined || low <= high) {
        met.push({ low, high });
      }
    }
  }
  return met;
}

/** The integers `intervals` doesn't hold. */
function intervalsComplement(intervals: Intervals): Intervals {
  const gaps: Interval[] = [];
  let low: bigint | undefined;
  let bounded = false;
  for (const interval of intervals) {
    if (interval.low !== undefined) {
      gaps.push({ low: bounded ? low : undefined, high: interval.low - 1n });
    }
    bounded = interval.high !== undefined;
    low = interval.high === undefined ? undefined : interval.high + 1n;
  }
  if (bounded || intervals.length === 0) {
    gaps.push({ low });
  }
  return gaps.filter(
    (gap) => gap.low === undefined || gap.high === undefined || gap.low <= gap.high,
  );
}

/** The greater of two lower ends, undefined being below every integer. */
function greater(first: bigint | undefined, second: bigint | undefined): bigint | undefined {
  if (first === undefined || second === undefined) {
    return first ?? second;
  }
  return first > second ? first : second;
}

/** The lesser of two upper ends, undefined being above every integer. */
function lesser(first: bigint | undefined, second: bigint | undefined): bigint | undefined {
  if (first === undefined || second === undefined) {
    return first ?? second;
  }
  return first < second ? first : second;
}

/** The integers of every atom of `pos` and of no atom of `neg`. */
function integersOf(pos: readonly Type[], neg: readonly Type[]): Intervals {
  const met = pos.map(intervalsOf).reduce(intervalsMet, everyInteger);
  return neg.map((atom) => intervalsComplement(intervalsOf(atom))).reduce(intervalsMet, met);
}

/** The values of a primitive or literal atom of a base other than `Int`. */
function valuesOf(atom: Type): ValueSet {
  return atom.kind === 'literal'
    ? { cofinite: false, values: new Set([atom.value]) }
    : { cofinite: true, values: new Set() };
}

function valuesMet(first: ValueSet, second: ValueSet): ValueSet {
  if (first.cofinite && second.cofinite) {
    return { cofinite: true, values: new Set([...first.values, ...second.values]) };
  }
  const [finite, other] = first.cofinite ? [second, first] : [first, second];
  return {
    cofinite: false,
    values: new Set([...finite.values].filter((value) => holds(other, value))),
  };
}

function holds(set: ValueSet, value: LiteralValue): boolean {
  return set.values.has(value) !== set.cofinite;
}

/** The values of every atom of `pos` and of no atom of `neg`, of a base other than `Int`. */
function valueSetOf(pos: readonly Type[], neg: readonly Type[]): ValueSet {
  const met = pos.map(valuesOf).reduce(valuesMet);
  return neg
    .map(valuesOf)
    .reduce(
      (set, removed) => valuesMet(set, { cofinite: !removed.cofinite, values: removed.values }),
      met,
    );
}

/** Whether no value of the base `base` is of every atom of `pos` and of no atom of `neg`. */
export function basicEmpty(base: string, pos: readonly Type[], neg: readonly Type[]): boolean {
  if (base === 'Int') {
    return integersOf(pos, neg).length === 0;
  }
  const set = valueSetOf(pos, neg);
  return !set.cofinite && set.values.size === 0;
}

/**
 * A value of every atom of `pos` and of no atom of `neg`, all of the base `base`, as its one-value
 * type: the least non-negative integer, else the greatest; the least listed string or boolean,
 * else the first of `"", "a", "b", …` left; undefined for none, and for a base whose values no
 * literal type names.
 */
export function basicSample(
  base: string,
  pos: readonly Type[],
  neg: readonly Type[],
): Type | undefined {
  if (base === 'Int') {
    const integer = integerSample(integersOf(pos, neg));
    return integer === undefined ? undefined : literalType(integer);
  }
  const set = valueSetOf(pos, neg);
  if (!set.cofinite) {
    const [least] = [...set.values].sort((first, second) =>
      String(first) < String(second) ? -1 : 1,
    );
    return least === undefined ? undefined : literalType(least);
  }
  switch (base) {
    case 'String':
      return literalType(firstStringLeft(set));
    case 'None':
    case 'Unit':
      return primitiveType(base);
    default:
      return undefined;
  }
}

/** The least non-negative integer `intervals` holds, else its greatest; undefined for none. */
function integerSample(intervals: Intervals): bigint | undefined {
  const reaching = intervals.find(({ high }) => high === undefined || high >= 0n);
  return reaching === undefined ? intervals.at(-1)?.high : greater(reaching.low, 0n);
}

/** The first of `"", "a", …, "z", "aa", …` that `set` holds. */
function firstStringLeft(set: ValueSet): string {
  let index = 0;
  while (!holds(set, stringNumbered(index))) {
    index += 1;
  }
  return stringNumbered(index);
}

const letters = 26;
const firstLetter = 'a'.charCodeAt(0);

/** The `index`-th string of `"", "a", …, "z", "aa", …`. */
function stringNumbered(index: number): string {
  if (index === 0) {
    return '';
  }
  const last = String.fromCharCode(firstLetter + ((index - 1) % letters));
  return `${stringNumbered(Math.floor((index - 1) / letters))}${last}`;
}
