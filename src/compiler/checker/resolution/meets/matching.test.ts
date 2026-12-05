/**
 * A question's attempts (./matching.ts `tried`, `probed`): whatever an attempt binds, a probe
 * leaves the question's bindings as they were, and a try keeps them only where it holds.
 */

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { Asking } from '../../contexts/goals.ts';
import { UnfoldingPairs } from '../../types/identity/unfolding-pairs.ts';
import { type Answer, noAnswer, pendingAnswer, yesAnswer } from '../../types/type/answers.ts';
import type { OpenKey, Type } from '../../types/type/index.ts';
import { literalType } from '../../types/type/literals.ts';
import { type Matching, probed, tried } from './matching.ts';

/** Variables told apart by their index, which nothing but the bindings' map reads. */
const variables: readonly OpenKey[] = Array.from(
  { length: 4 },
  (_, index) => ({ index }) as unknown as OpenKey,
);

/** A variable's index and the literal it is bound to. */
type Binding = readonly [variable: number, value: number];

/** An attempt on a question binding `before`: it binds `binds`, then answers `answer`. */
interface Attempt {
  readonly before: readonly Binding[];
  readonly binds: readonly Binding[];
  readonly answer: Answer;
}

const binding = fc.tuple(fc.nat({ max: variables.length - 1 }), fc.nat({ max: 9 }));
const attempts: fc.Arbitrary<Attempt> = fc.record({
  before: fc.array(binding, { maxLength: 4 }),
  binds: fc.array(binding, { maxLength: 4 }),
  answer: fc.constantFrom<Answer>(yesAnswer, noAnswer, pendingAnswer),
});

/** The bindings `pairs` of variable and literal give, the later winning. */
function boundBy(pairs: readonly Binding[]): Map<OpenKey, Type> {
  return new Map(
    pairs.flatMap(([variable, value]) => {
      const key = variables[variable];
      return key === undefined ? [] : [[key, literalType(BigInt(value))] as const];
    }),
  );
}

/** A question already binding `bound`; attempts read no asking, so none is given. */
function matchingBinding(bound: Map<OpenKey, Type>): Matching {
  return {
    asking: {} as Asking,
    variables: new Set(variables),
    bound,
    unfolding: new UnfoldingPairs(),
  };
}

describe("a question's attempts", () => {
  /** What `attemptOn` leaves bound after `attempt`. */
  const boundAfter = (attemptOn: typeof tried, { before, binds, answer: given }: Attempt) => {
    const matching = matchingBinding(boundBy(before));
    attemptOn(matching, () => {
      for (const [key, type] of boundBy(binds)) {
        matching.bound.set(key, type);
      }
      return given;
    });
    return matching.bound;
  };

  it('leave nothing bound by a probe, whatever it answers', () => {
    fc.assert(
      fc.property(attempts, (each) => {
        expect(boundAfter(probed, each)).toEqual(boundBy(each.before));
      }),
    );
  });

  it('keep what a try bound only where it holds', () => {
    fc.assert(
      fc.property(attempts, (each) => {
        const kept = each.answer.kind === 'yes' ? [...each.before, ...each.binds] : each.before;
        expect(boundAfter(tried, each)).toEqual(boundBy(kept));
      }),
    );
  });
});
