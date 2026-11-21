/**
 * What a take surely matches lies within what its row covers (takes.ts): no value a later case's
 * binder no longer holds reaches that case for exhaustiveness, and a take no row covers surely
 * matches nothing, over the algebra's universe, each take as the walk builds one: a union's
 * members whole, a type a test tells apart, a member selected with what it takes inside, a shape,
 * a guard, alternatives of these. Of a part of finitely many constructors at every depth: an open
 * part's values are keyed by the type or the literal a case names, so a literal and its base are
 * told apart there (B165).
 */

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { constructorsOf } from '../../../types/algebra/constructors-of.ts';
import { isTestable, sampleOf, unionOf } from '../../../types/algebra/index.ts';
import { isBelow, isEmpty } from '../../../types/algebra/questions.ts';
import { universe } from '../../../types/algebra/universe.test-kit.ts';
import { typeText } from '../../../types/text/type-text.ts';
import { mustHold } from '../../../types/type/answers.ts';
import type { Type } from '../../../types/type/index.ts';
import { isPrimitive } from '../../../types/type/primitives.ts';
import { anyShape } from '../exhaustiveness/exhaustiveness.ts';
import { analyzedCases } from '../exhaustiveness/outside-values.ts';
import { rowOf, shapedTake, surelyOf, type Take, typedTake } from './takes.ts';

const { checker, rules, types } = universe();
const closed = types.filter((each) => isClosed(each, 0));

/** Whether `type` splits into finitely many constructors at every depth (the banner, B165). */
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
// A type a test tells apart, as a pattern takes one: never `Never`, which rules a pattern out.
const testable = types.filter((each) => isTestable(each) && !isPrimitive(each, 'Never'));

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
    fc.constant(shapedTake(undefined)),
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

/** Whether `take` is a guard, or has one among its alternatives. */
function hasGuard(take: Take): boolean {
  return take.kind === 'guard' || (take.kind === 'alternatives' && take.takes.some(hasGuard));
}

/**
 * Whether the row of `take`, of a value of `part`, covers a value of `surely`: no row only for a
 * guard, alone or as an alternative, whose others still surely match, or for nothing surely
 * matched.
 */
function coversSurely(part: Type, take: Take, surely: Type): boolean {
  const row = rowOf(rules, part, take);
  if (row === undefined) {
    return hasGuard(take) || mustHold(isEmpty(surely, rules), 'fails');
  }
  const sample = sampleOf(surely, rules);
  const probe = sample === undefined ? undefined : probeOf(take, sample, part);
  const probeRow = probe === undefined ? undefined : rowOf(rules, part, probe);
  if (probeRow === undefined) {
    return true;
  }
  const taking = [row, probeRow].map((shape) => ({ shape, guarded: false }));
  return analyzedCases(checker, part, taking).unreachable.includes(1);
}

describe('a take', () => {
  it('surely matches only values its row covers', () => {
    const cases = fc
      .constantFrom(...closed)
      .chain((part) => takeOf(part).map((take) => ({ part, take })));
    fc.assert(
      fc.property(cases, ({ part, take }) => {
        const surely = surelyOf(rules, take, { own: part, left: part });
        const shown = `${[part, surely].map(typeText).join(' ; ')} (${take.kind})`;
        expect(coversSurely(part, take, surely), shown).toBe(true);
      }),
      { numRuns: 800 },
    );
  });
});
