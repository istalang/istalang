/**
 * What a take surely matches lies within what its row covers (takes.ts): no value a later case's
 * binder no longer holds reaches that case for exhaustiveness, and a case covering nothing surely
 * matches nothing (a guarded alternative leaves its others covering), over the algebra's universe,
 * each take as the walk builds one: a union's members whole, a type a test tells apart, a member
 * selected with what it takes inside, a shape, a guard, alternatives of these. Of a part of
 * finitely many constructors at every depth: an open part's values are keyed by the type or the
 * literal a case names, so a literal and its base are told apart there (B166).
 */

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { isTestedNow, sampleOf, unionOf } from '../../../../types/algebra/index.ts';
import { isBelow, isEmpty } from '../../../../types/algebra/questions.ts';
import { universe } from '../../../../types/algebra/universe.test-kit.ts';
import { typeText } from '../../../../types/text/type-text.ts';
import { mustHold } from '../../../../types/type/answers.ts';
import type { Type } from '../../../../types/type/index.ts';
import { isPrimitive } from '../../../../types/type/primitives.ts';
import { constructorsOf } from '../../exhaustiveness/constructors-of.ts';
import { analyzedCases } from '../../exhaustiveness/outside-values.ts';
import {
  anyShape,
  eitherOf,
  guardShape,
  isNothing,
  nothingShape,
  type Shape,
} from '../../exhaustiveness/shape-forms.ts';
import { rowOf, surelyOf } from './rows.ts';
import { shapedTake, type Take, typedTake } from './takes.ts';

const { checker, rules, types } = universe();
const closed = types.filter((each) => isClosed(each, 0));

/** Whether `type` splits into finitely many constructors at every depth (the banner, B166). */
function isClosed(type: Type, depth: number): boolean {
  const split = constructorsOf(type, rules);
  const inside = (parts: readonly Type[]) =>
    depth > 3 || parts.every((part) => part === type || isClosed(part, depth + 1));
  switch (split.kind) {
    case 'open':
      return false;
    case 'members':
      return inside(split.members);
    case 'tuple':
      return inside(split.items);
    case 'fields':
      return inside(split.fields);
    case 'variants':
      return inside(split.variants.flatMap(({ fields }) => fields));
    default: {
      const unhandled: never = split;
      return unhandled;
    }
  }
}
// A type a test tells apart, as a pattern takes one: never `Never`, which rules a pattern out, nor
// a type parameter, whose meet with the part only an instantiation decides, so it takes nothing.
const testable = types.filter((each) => isTestedNow(each) && !isPrimitive(each, 'Never'));

/**
 * A take of a value of `part`, as the walk builds one: never of a type holding none of the part's
 * values, which the walk rules out before it takes anything.
 */
function takeOf(part: Type): fc.Arbitrary<Take> {
  const held = (take: Take) =>
    !mustHold(isEmpty(surelyOf(rules, take, { own: part, left: part }), rules), 'fails');
  const members = part.kind === 'union' ? part.members : [];
  const typed = (
    members.length > 0 ? members.map((member) => typedTake(member)) : testable.map(typedTake)
  ).filter(held);
  const whole =
    members.length > 1
      ? [fc.subarray([...members], { minLength: 2 }).map((each) => typedTake(unionOf(each, rules)))]
      : [];
  const selected = members
    .flatMap((member) =>
      testable.map(
        (inside): Take => ({ kind: 'selected', type: member, inner: typedTake(inside) }),
      ),
    )
    .filter(held);
  const single = fc.oneof(
    ...[typed, selected].flatMap((each) => (each.length > 0 ? [fc.constantFrom(...each)] : [])),
    ...whole,
    fc.constant(shapedTake(anyShape)),
    fc.constant(shapedTake(guardShape)),
  );
  return fc.oneof(
    single,
    fc
      .array(single, { minLength: 2, maxLength: 3 })
      .map((takes): Take => ({ kind: 'alternatives', takes })),
  );
}

/** `take` with what it takes of a value made `sample`, through the child surely holding it. */
function probeOf(take: Take, sample: Type, own: Type): Take | undefined {
  switch (take.kind) {
    case 'typed':
      return typedTake(sample);
    case 'selected': {
      const inner = probeOf(take.inner, sample, take.type);
      return inner === undefined ? undefined : { ...take, inner };
    }
    case 'alternatives': {
      const holding = take.takes.find((each) => {
        const surely = surelyOf(rules, each, { own, left: own });
        return mustHold(isBelow(sample, surely, rules), 'fails');
      });
      return holding === undefined ? undefined : probeOf(holding, sample, own);
    }
    default:
      return undefined;
  }
}

/** The independent row used to ask the checker about the two extremes of a guard. */
function withGuards(row: Shape, guard: Shape): Shape {
  const replace = (child: Shape) => withGuards(child, guard);
  switch (row.kind) {
    case 'any':
      return row;
    case 'guard':
      return guard;
    case 'or':
      return eitherOf(row.alternatives.map(replace));
    case 'constructor': {
      const parts = row.arguments.map(replace);
      return parts.some(isNothing) ? nothingShape : { ...row, arguments: parts };
    }
    case 'array': {
      const prefix = row.prefix.map(replace);
      const suffix = row.suffix.map(replace);
      return [...prefix, ...suffix].some(isNothing) ? nothingShape : { ...row, prefix, suffix };
    }
    default:
      return row;
  }
}

/**
 * Whether what a case taking `take` of a value of `part` covers holds a value of `surely`: it
 * covers nothing only where it surely matches nothing.
 */
function coversSurely(part: Type, take: Take, surely: Type): boolean {
  const row = rowOf(rules, part, take);
  if (isNothing(withGuards(row, nothingShape))) {
    return mustHold(isEmpty(surely, rules), 'fails');
  }
  const sample = sampleOf(surely, rules);
  const probe = sample === undefined ? undefined : probeOf(take, sample, part);
  if (probe === undefined) {
    return true;
  }
  const cases = [row, rowOf(rules, part, probe)].map((shape) => ({ shape, guarded: false }));
  return analyzedCases(checker, part, cases).unreachable.includes(1);
}

/** Whether every value a case taking `take` of a value of `part` covers may reach it. */
function reachesCovered(part: Type, take: Take): boolean {
  const row = rowOf(rules, part, take);
  const covers = withGuards(row, nothingShape);
  const cases = [withGuards(row, anyShape), covers].map((shape) => ({ shape, guarded: false }));
  return isNothing(covers) || analyzedCases(checker, part, cases).unreachable.includes(1);
}

describe('a take', () => {
  it('surely matches only values its row covers, each of which may reach it', () => {
    const cases = fc
      .constantFrom(...closed)
      .chain((part) => takeOf(part).map((take) => ({ part, take })));
    fc.assert(
      fc.property(cases, ({ part, take }) => {
        const surely = surelyOf(rules, take, { own: part, left: part });
        const shown = `${[part, surely].map(typeText).join(' ; ')} (${take.kind})`;
        expect(coversSurely(part, take, surely), shown).toBe(true);
        expect(reachesCovered(part, take), shown).toBe(true);
      }),
      { numRuns: 800 },
    );
  });
});
