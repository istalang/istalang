/**
 * A summary's one form: whatever order and repeats its lists are built from, `summaryOf` gives
 * summaries `sameSummary` tells alike, since a group's analysis stops only once a round's summaries
 * are its last's (B197 never stopped on a list of inputs swapping order every round). Inputs carry
 * types (an invocation's result, a part), so their keys are exercised whole.
 */

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { Type } from '../../../types/type/index.ts';
import { intType, stringType } from '../../../types/type/primitives.ts';
import type { Input } from '../input.ts';
import { emptySummary, type Summary, sameSummary, summaryOf } from './summary.ts';
import type { Effect, Requirement, TypedCycle } from './summary-items.ts';

const type = fc.constantFrom(intType, stringType);
const input: fc.Arbitrary<Input> = fc.letrec<{ input: Input }>((tie) => ({
  input: fc.oneof(
    { depthSize: 'small' },
    fc.record({
      kind: fc.constantFrom('parameter' as const, 'capture' as const, 'cell' as const),
      index: fc.nat(2),
    }),
    fc.constant({ kind: 'self' as const }),
    fc.constant({ kind: 'watched' as const }),
    fc.record({
      kind: fc.constant('invocation' as const),
      of: fc.record({ kind: fc.constant('parameter' as const), index: fc.nat(1) }),
      type,
    }),
    fc.record({
      kind: fc.constant('path' as const),
      of: tie('input'),
      part: fc.constant({ kind: 'item' as const }),
      key: fc.constantFrom('a', 'b'),
      type,
    }),
  ),
})).input;
const inputs = fc.array(input, { maxLength: 6 });
const effect: fc.Arbitrary<Effect> = fc.record({
  from: input,
  to: input,
  inside: fc.boolean(),
  lands: fc.constantFrom('in', 'behind'),
  byTypes: fc.boolean(),
});
const relations = fc.array(
  fc.record({
    input,
    relation: fc.constantFrom(
      'reaches' as const,
      'reachedBy' as const,
      'aliases' as const,
      'shares' as const,
    ),
  }),
  { maxLength: 6 },
);
const requirement: fc.Arbitrary<Requirement> = fc.record({
  kind: fc.constantFrom('reach' as const, 'share' as const),
  origin: fc.constantFrom('write' as const, 'separation' as const),
  holder: input,
  value: input,
  holderType: type,
  valueType: fc.option(type, { nil: undefined }),
  lands: fc.constantFrom('place' as const, 'behind' as const),
});
const cycle: fc.Arbitrary<TypedCycle> = fc.record({
  holder: type,
  through: fc.array(type, { maxLength: 2 }),
  sources: fc.array(type, { maxLength: 2 }),
  kind: fc.constantFrom('reach' as const, 'share' as const),
  deciding: type,
});
const summaries: fc.Arbitrary<Summary> = fc
  .record({
    effects: fc.array(effect, { maxLength: 6 }),
    requirements: fc.array(requirement, { maxLength: 6 }),
    always: fc.array(cycle, { maxLength: 4 }),
    resultRelations: relations,
    givenRelations: relations,
    callReach: inputs,
    leaks: inputs,
    calls: inputs,
    reassigns: inputs,
    access: inputs,
    holdable: inputs,
  })
  .map(({ resultRelations, givenRelations, ...lists }) => ({
    ...emptySummary,
    ...lists,
    result: { relations: resultRelations, reachesItself: false },
    gives: { relations: givenRelations, reachesItself: false },
  }));

/** `summary` with each list shuffled and some of its items repeated, as `draw` picks them. */
function reordered(summary: Summary, draw: fc.GeneratorValue): Summary {
  const again = <Item>(list: readonly Item[]) => {
    const longer = [...list, ...draw(fc.subarray, [...list])];
    return draw(fc.shuffledSubarray, longer, { minLength: longer.length });
  };
  return {
    ...summary,
    effects: again(summary.effects),
    requirements: again(summary.requirements),
    always: again(summary.always),
    result: { ...summary.result, relations: again(summary.result.relations) },
    gives: { ...summary.gives, relations: again(summary.gives.relations) },
    callReach: again(summary.callReach),
    leaks: again(summary.leaks),
    calls: again(summary.calls),
    reassigns: again(summary.reassigns),
    access: again(summary.access),
    holdable: again(summary.holdable),
  };
}

describe('a summary', () => {
  it('says alike in whatever order and with whatever repeats it is built from', () => {
    fc.assert(
      fc.property(summaries, fc.gen(), (each, draw) => {
        expect(sameSummary(summaryOf(each), summaryOf(reordered(each, draw)))).toBe(true);
      }),
    );
  });

  /** A share on an input's part, `holderType` its holder's type, beside one on the input whole. */
  const shares = (origin: Requirement['origin'], holderType: Type): readonly Requirement[] => {
    const whole: Requirement = {
      kind: 'share',
      origin,
      holder: { kind: 'parameter', index: 0 },
      value: { kind: 'parameter', index: 1 },
      holderType: intType,
      valueType: undefined,
      lands: 'behind',
    };
    const part: Input = {
      kind: 'path',
      of: whole.holder,
      part: { kind: 'item' },
      key: 'a',
      type: holderType,
    };
    return [whole, { ...whole, holder: part, holderType }];
  };

  it.each([
    ['drops a write share on a part of the same holder type', 'write', intType, 1],
    [
      "keeps a write share on a part of another holder type, another cycle's",
      'write',
      stringType,
      2,
    ],
    [
      'drops a separation on a part, whose holder type the whole holds',
      'separation',
      stringType,
      1,
    ],
  ] as const)('%s as an input whole', (_what, origin, holderType, kept) => {
    const { requirements } = summaryOf({
      ...emptySummary,
      requirements: shares(origin, holderType),
    });
    expect(requirements).toHaveLength(kept);
  });
});
