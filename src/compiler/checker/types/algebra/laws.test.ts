/**
 * The algebra's laws over a finite universe (proposal 21 design 11): set identities, the order
 * agreeing with meet and union, differences partitioning their subject, function meets as greatest
 * lower bounds, every answer agreeing with the naive twin, caches changing no verdict, a normal
 * form's key not depending on the order its parts came in (Rule 4, note 3), and what a type takes
 * of a part by its constructors being what the part holds of it.
 */

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { typeKeys } from '../identity/type-keys.ts';
import { typeText } from '../text/type-text.ts';
import { type Answer, mustHold } from '../type/answers.ts';
import type { Type } from '../type/index.ts';
import { neverType, tupleType } from '../type/primitives.ts';
import { constructorsOf, constructorsTaken, type Taken } from './constructors-of.ts';
import { differenceOf, isTestable, meetOf, unionOf } from './index.ts';
import { NaiveTwin } from './naive.test-kit.ts';
import { areDisjoint, equivalent, isBelow, isEmpty } from './questions.ts';
import { holdsParameter, universe } from './universe.test-kit.ts';

const shared = universe();
const { rules, types } = shared;
const type = fc.constantFrom(...types);
const testable = fc.constantFrom(...types.filter(isTestable));
const functions = fc.constantFrom(...types.filter((each) => each.kind === 'function'));

/** `answer` as a verdict, which no question over the universe leaves open. */
function decided(answer: Answer): boolean {
  if (answer.kind === 'notYet') {
    throw new Error(`A question over the universe was not decided (${answer.cause}).`);
  }
  return mustHold(answer, 'fails');
}

const below = (lower: Type, upper: Type) => decided(isBelow(lower, upper, rules));
const same = (first: Type, second: Type) => decided(equivalent(first, second, rules));

/** A failing law's types, as text. */
const shown = (...each: readonly Type[]) => each.map(typeText).join(' ; ');

describe('the order', () => {
  it('is reflexive and transitive, with Never at its bottom', () => {
    fc.assert(
      fc.property(type, type, type, (a, b, c) => {
        expect(below(a, a)).toBe(true);
        expect(below(neverType, a)).toBe(true);
        expect(!(below(a, b) && below(b, c)) || below(a, c), shown(a, b, c)).toBe(true);
      }),
      { numRuns: 400 },
    );
  });

  it('agrees with meet and union', () => {
    fc.assert(
      fc.property(type, type, (a, b) => {
        const met = meetOf(a, b, rules);
        const joined = unionOf([a, b], rules);
        expect(below(met, a) && below(met, b), shown(a, b, met)).toBe(true);
        expect(below(a, joined) && below(b, joined), shown(a, b, joined)).toBe(true);
        expect(same(met, meetOf(b, a, rules)), shown(a, b)).toBe(true);
        expect(below(a, b), shown(a, b)).toBe(same(met, a));
        expect(below(a, b), shown(a, b)).toBe(same(joined, b));
      }),
      { numRuns: 400 },
    );
  });

  it('tells disjoint types by their empty meet', () => {
    fc.assert(
      fc.property(type, type, (a, b) => {
        expect(decided(areDisjoint(a, b, rules)), shown(a, b)).toBe(
          decided(isEmpty(meetOf(a, b, rules), rules)),
        );
      }),
      { numRuns: 400 },
    );
  });
});

describe('a difference', () => {
  it('partitions its subject with the meet, sharing no value with what it removes', () => {
    fc.assert(
      fc.property(type, testable, (a, b) => {
        const rest = differenceOf(a, b, rules);
        expect(same(unionOf([meetOf(a, b, rules), rest], rules), a), shown(a, b, rest)).toBe(true);
        expect(decided(areDisjoint(rest, b, rules)), shown(a, b, rest)).toBe(true);
        expect(below(a, b), shown(a, b, rest)).toBe(decided(isEmpty(rest, rules)));
      }),
      { numRuns: 400 },
    );
  });

  it('removes a union as one removal after another', () => {
    fc.assert(
      fc.property(type, testable, testable, (a, b, c) => {
        const atOnce = differenceOf(a, unionOf([b, c], rules), rules);
        const inTurn = differenceOf(differenceOf(a, b, rules), c, rules);
        expect(same(atOnce, inTurn), shown(a, b, c)).toBe(true);
      }),
      { numRuns: 300 },
    );
  });
});

describe('two function types', () => {
  it('meet in their greatest lower bound', () => {
    fc.assert(
      fc.property(functions, functions, functions, (f, g, h) => {
        const met = meetOf(f, g, rules);
        expect(below(met, f) && below(met, g), shown(f, g, met)).toBe(true);
        expect(!(below(h, f) && below(h, g)) || below(h, met), shown(f, g, h, met)).toBe(true);
      }),
      { numRuns: 300 },
    );
  });
});

describe('every answer', () => {
  it('agrees with the naive twin', () => {
    const twin = new NaiveTwin(rules);
    fc.assert(
      fc.property(type, type, (a, b) => {
        expect(below(a, b), shown(a, b)).toBe(twin.below(a, b));
        expect(decided(areDisjoint(a, b, rules)), shown(a, b)).toBe(twin.empty([a, b], []));
      }),
      { numRuns: 600 },
    );
  });

  it('is the same cold, warm, and in any order', () => {
    // Each universe is a program of its own: its types are asked with its own rules, by position.
    const pairs = types.flatMap((_, a) => types.map((__, b) => [a, b] as const));
    const answersOf = (checked: typeof shared, order: readonly (readonly [number, number])[]) =>
      new Map(
        order.map(([a, b]) => [
          `${a} <= ${b}`,
          isBelow(checked.types[a] as Type, checked.types[b] as Type, checked.rules).kind,
        ]),
      );
    const cold = universe();
    const coldAnswers = answersOf(cold, pairs);
    expect(answersOf(cold, pairs)).toEqual(coldAnswers);
    fc.assert(
      fc.property(fc.shuffledSubarray(pairs, { minLength: pairs.length }), (order) => {
        expect(answersOf(universe(), order)).toEqual(coldAnswers);
      }),
      { numRuns: 3 },
    );
  });
});

describe('a normal form', () => {
  it('has one key whatever the order of its parts, equivalent ones among them', () => {
    const keyOf = (each: Type) => typeKeys.typeKey(each);
    const apart = types.flatMap((a) =>
      types.flatMap((b) => [
        ...(keyOf(unionOf([a, b], rules)) === keyOf(unionOf([b, a], rules))
          ? []
          : [`${shown(a, b)} as a union`]),
        ...(keyOf(meetOf(a, b, rules)) === keyOf(meetOf(b, a, rules))
          ? []
          : [`${shown(a, b)} as a meet`]),
      ]),
    );
    expect(apart).toEqual([]);
  });
});

describe('what a type takes of a part', () => {
  /** What `taken` takes of `part`, as the type of those values. */
  const asType = (part: Type, taken: Taken): Type => {
    switch (taken.kind) {
      case 'none':
        return neverType;
      case 'all':
        return part;
      case 'members':
        return unionOf(
          taken.members.map(({ member, taken: inside }) =>
            meetOf(part, asType(member, inside), rules),
          ),
          rules,
        );
      case 'rows': {
        const split = constructorsOf(part, rules);
        const items = split.kind === 'tuple' ? split.items : [];
        const rowType = (row: readonly Taken[]) =>
          tupleType(row.map((each, at) => asType(items[at] ?? neverType, each)));
        return unionOf(
          taken.rows.map((row) => meetOf(part, rowType(row), rules)),
          rules,
        );
      }
      default: {
        const unhandled: never = taken;
        return unhandled;
      }
    }
  };
  // A part of one member split into its members, an open part or a tuple's, which a type a test
  // tells apart takes by them; a struct's or an enum's split takes it only whole.
  const parts = types.filter(
    (each) => each.kind !== 'union' && constructorsOf(each, rules).kind !== 'fields',
  );

  // A type parameter takes what each instantiation gives it, so only some of what it may hold now.
  it('is what the naive twin says the part holds of it, for a part of one member', () => {
    const twin = new NaiveTwin(rules);
    fc.assert(
      fc.property(fc.constantFrom(...parts), testable, (part, taking) => {
        const taken = asType(part, constructorsTaken(part, taking, rules));
        const held = meetOf(part, taking, rules);
        const exact = !holdsParameter(taking);
        expect(
          twin.below(taken, held) && (!exact || twin.below(held, taken)),
          shown(part, taking),
        ).toBe(true);
      }),
      { numRuns: 600 },
    );
  });
});
