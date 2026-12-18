/**
 * Two variables related, one bounding the other, hand each other their bounds (§8.1, design.md §4):
 * the lower one's lower bounds are the upper one's, the upper one's upper bounds the lower one's,
 * now and as they are added; a probe that fails leaves none of it behind.
 */

import { describe, expect, it } from 'vitest';
import { sameNormalForm } from '../../../../identity/identity.ts';
import type { Type } from '../../../../type/index.ts';
import { intType, stringType } from '../../../../type/primitives.ts';
import { type BoundRole, type BoundUse, strengthOf } from '../../../variable-bounds.ts';
import { store, variable } from './bounds.test-kit.ts';

const argument = (type: Type) => ({ type, source: 'match', by: undefined }) as const;

const lowerBound = (type: Type, isApart = false): BoundUse => ({
  role: 'lower',
  bound: { ...argument(type), fresh: false, isAnonymousStruct: false, isApart },
});

const types = (bounds: readonly { readonly type: Type }[]) => bounds.map(({ type }) => type);

describe('two related variables', () => {
  it('hand each other the bounds they had', () => {
    const [lower, upper, bounds] = [variable('T'), variable('U'), store()];
    expect(bounds.add(lower, lowerBound(intType))).toBe(true);
    expect(
      bounds.add(upper, {
        role: 'upper',
        bound: { type: intType, source: 'expected', by: undefined },
      }),
    ).toBe(true);
    expect(bounds.relate(lower, upper)).toBe(true);
    expect(types(bounds.of(upper).lower)).toEqual([intType]);
    expect(types(bounds.of(lower).upper)).toEqual([intType]);
  });

  it('hand each other the bounds added later, and a disagreement fails', () => {
    const [lower, upper, bounds] = [variable('T'), variable('U'), store()];
    expect(bounds.relate(lower, upper)).toBe(true);
    expect(
      bounds.add(upper, {
        role: 'upper',
        bound: { type: intType, source: 'match', by: undefined },
      }),
    ).toBe(true);
    expect(types(bounds.of(lower).upper)).toEqual([intType]);
    const mark = bounds.mark();
    expect(bounds.add(lower, lowerBound(stringType))).toBe(false);
    bounds.rollback(mark);
    expect(bounds.of(lower).lower).toEqual([]);
  });

  it.each([true, false])(
    'keeps the first lower bound’s forwarding policy (apart first = %s)',
    (apartFirst) => {
      const [lower, upper, bounds] = [variable('T'), variable('U'), store()];
      bounds.add(lower, lowerBound(intType, apartFirst));
      bounds.add(lower, lowerBound(intType, !apartFirst));
      expect(bounds.relate(lower, upper)).toBe(true);
      expect(types(bounds.of(upper).lower)).toEqual(apartFirst ? [] : [intType]);
    },
  );

  it('are unrelated again once rolled back', () => {
    const [lower, upper, bounds] = [variable('T'), variable('U'), store()];
    const mark = bounds.mark();
    bounds.relate(lower, upper);
    bounds.rollback(mark);
    expect(
      bounds.add(upper, {
        role: 'upper',
        bound: { type: intType, source: 'match', by: undefined },
      }),
    ).toBe(true);
    expect(bounds.of(lower).upper).toEqual([]);
  });
});

describe('an equality', () => {
  it('reaches the variables related to it, below as an upper bound and above as a lower one', () => {
    const [below, middle, above, bounds] = [variable('T'), variable('U'), variable('V'), store()];
    expect(bounds.relate(below, middle)).toBe(true);
    expect(bounds.relate(middle, above)).toBe(true);
    expect(bounds.add(middle, { role: 'equal', bound: argument(intType) })).toBe(true);
    expect(types(bounds.of(below).upper)).toEqual([intType]);
    expect(types(bounds.of(above).lower)).toEqual([intType]);
  });

  it('a variable already holds reaches one related to it later', () => {
    const [below, middle, bounds] = [variable('T'), variable('U'), store()];
    expect(bounds.add(middle, { role: 'equal', bound: argument(intType) })).toBe(true);
    expect(bounds.relate(below, middle)).toBe(true);
    expect(types(bounds.of(below).upper)).toEqual([intType]);
  });
});

describe('a variable refusing a bound', () => {
  it('takes it neither as an upper bound nor as an equality, directly or through a relation', () => {
    const [below, above, bounds] = [variable('T'), variable('U'), store()];
    bounds.admit(below, (bound) => !sameNormalForm(bound, stringType));
    expect(bounds.add(below, { role: 'upper', bound: argument(stringType) })).toBe(false);
    expect(bounds.add(below, { role: 'equal', bound: argument(stringType) })).toBe(false);
    expect(bounds.relate(below, above)).toBe(true);
    const mark = bounds.mark();
    expect(bounds.add(above, { role: 'upper', bound: argument(stringType) })).toBe(false);
    bounds.rollback(mark);
    expect(bounds.add(above, { role: 'upper', bound: argument(intType) })).toBe(true);
  });
});

describe('the store as a key', () => {
  it('is new after each change and after undoing one', () => {
    const [parameter, bounds] = [variable('T'), store()];
    const seen = [bounds.revision];
    const mark = bounds.mark();
    bounds.add(parameter, { role: 'upper', bound: argument(intType) });
    seen.push(bounds.revision);
    bounds.rollback(mark);
    seen.push(bounds.revision);
    bounds.admit(parameter, () => true);
    seen.push(bounds.revision);
    expect(new Set(seen).size).toBe(seen.length);
  });

  it('stands while nothing changes', () => {
    const [parameter, bounds] = [variable('T'), store()];
    bounds.add(parameter, { role: 'upper', bound: argument(intType) });
    const before = bounds.revision;
    bounds.of(parameter);
    bounds.relatedOf(parameter);
    bounds.rollback(bounds.mark());
    expect(bounds.revision).toBe(before);
  });
});

describe('a relation a condition makes', () => {
  it('hands bounds on at condition strength, and what they relate stays at it', () => {
    const [lower, upper] = [variable('T'), variable('U')];
    const relating: BoundRole[] = [];
    const bounds = store({
      isOpen: () => true,
      constrain: (_found, _expected, role) => relating.push(role) > 0,
    });
    expect(bounds.relate(lower, upper, 'related')).toBe(true);
    expect(bounds.add(upper, { role: 'upper', bound: argument(intType) })).toBe(true);
    expect(bounds.add(lower, lowerBound(stringType))).toBe(true);
    expect(bounds.of(upper).lower.map(strengthOf)).toEqual(['condition']);
    expect(relating.map(strengthOf)).toContain('condition');
    expect(relating.map(strengthOf)).not.toContain('requirement');
  });
});

describe('a pair related by a condition and by a match', () => {
  it.each([
    ['the condition first', ['related', 'match']],
    ['the match first', ['match', 'related']],
  ] as const)('hands bounds on as the match does, %s', (_order, sources) => {
    const [lower, upper, bounds] = [variable('T'), variable('U'), store()];
    for (const source of sources) {
      expect(bounds.relate(lower, upper, source)).toBe(true);
    }
    expect(bounds.add(lower, lowerBound(intType))).toBe(true);
    expect(bounds.of(upper).lower.map(strengthOf)).toContain('requirement');
  });
});

describe('a condition relating a pair a match relates the other way', () => {
  it('still hands bounds on at condition strength in its own direction', () => {
    const [lower, upper, bounds] = [variable('T'), variable('U'), store()];
    expect(bounds.relate(lower, upper, 'related')).toBe(true);
    expect(bounds.relate(upper, lower, 'match')).toBe(true);
    expect(bounds.add(lower, lowerBound(intType))).toBe(true);
    expect(bounds.of(upper).lower.map(strengthOf)).toEqual(['condition']);
  });
});

describe('a store handing a variable back', () => {
  const equalTo = (type: Type): BoundUse => ({ role: 'equal', bound: argument(type) });

  it('tells the bound the other refuses, so it is noted rather than lost', () => {
    const [parameter, into, from] = [variable('T'), store(), store()];
    expect(into.add(parameter, equalTo(intType))).toBe(true);
    expect(from.add(parameter, equalTo(stringType))).toBe(true);
    expect(from.handTo(into, parameter, new Set([parameter]), (type) => type)).toBe(false);
  });

  it('takes a refused bound as handed where the other notes it as a local use', () => {
    const noted: BoundUse[] = [];
    const into = store({ notesRefused: (_, use) => noted.push(use) > 0 });
    const [parameter, from] = [variable('T'), store()];
    expect(into.add(parameter, equalTo(intType))).toBe(true);
    expect(from.add(parameter, equalTo(stringType))).toBe(true);
    expect(from.handTo(into, parameter, new Set([parameter]), (type) => type)).toBe(true);
    expect(types(noted.map(({ bound }) => bound))).toEqual([stringType]);
  });
});
