/**
 * Parameter passing (§6.1, §6.4, §7.3): by-value words are ordered plain ≤ `esc` ≤ `mut esc` and
 * plain ≤ `mut` ≤ `mut esc`, and a reference is apart from them. Fitting, the algebra's order and a
 * meet's emptiness all follow that one order, over every pair of passings.
 */

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { meetOf, unionOf } from '../../algebra/index.ts';
import { isBelow, isEmpty } from '../../algebra/questions.ts';
import { universe } from '../../algebra/universe.test-kit.ts';
import { fittingApart } from '../../fitting/fit/fit.test-kit.ts';
import { fitOf } from '../../fitting/fit/index.ts';
import { typeKeys } from '../../identity/type-keys/index.ts';
import { typeText } from '../../text/type-text.ts';
import { mustHold } from '../answers.ts';
import type { Type } from '../index.ts';
import { intType } from '../primitives.ts';
import { tupleType } from '../tuples.ts';
import { simpleKind } from './code-kinds.ts';
import { sendableSend } from './function-qualifiers.ts';
import { functionType } from './function-types.ts';
import { passingArbitrary } from './passing.test-kit.ts';
import {
  byReference,
  byValueWith,
  type Passing,
  passesWithin,
  passingText,
  plainValue,
} from './passing.ts';

const { rules } = universe();

/** `fn(T) -> Int`, its one parameter passed as `passing`. */
function taking(passing: Passing): Type {
  return functionType({
    send: sendableSend,
    mark: simpleKind,
    parameters: [{ type: intType, passing }],
    result: intType,
  });
}

const holds = (answer: ReturnType<typeof isBelow>) => mustHold(answer, 'fails');

describe('the order of passings', () => {
  it('orders by-value words as a product, a reference apart', () => {
    const mut = byValueWith({ mut: true, esc: false });
    const esc = byValueWith({ mut: false, esc: true });
    const both = byValueWith({ mut: true, esc: true });
    expect(passesWithin(plainValue, esc) && passesWithin(esc, both)).toBe(true);
    expect(passesWithin(plainValue, mut) && passesWithin(mut, both)).toBe(true);
    expect(passesWithin(mut, esc) || passesWithin(esc, mut)).toBe(false);
    expect(passesWithin(byReference, plainValue) || passesWithin(plainValue, byReference)).toBe(
      false,
    );
  });

  it('interns each by-value passing', () => {
    fc.assert(
      fc.property(fc.boolean(), fc.boolean(), (mut, esc) => {
        expect(byValueWith({ mut, esc })).toBe(byValueWith({ mut, esc }));
      }),
    );
  });
});

describe('function types over passings', () => {
  it('fit where expected exactly when the given passing is within the expected one', () => {
    fc.assert(
      fc.property(passingArbitrary, passingArbitrary, (given, expected) => {
        const fits = fitOf(taking(given), taking(expected), fittingApart) !== undefined;
        expect(fits).toBe(passesWithin(given, expected));
      }),
    );
  });

  it("are below each other as the order says, and the same only where it's one passing", () => {
    fc.assert(
      fc.property(passingArbitrary, passingArbitrary, (lower, upper) => {
        expect(holds(isBelow(taking(lower), taking(upper), rules))).toBe(
          passesWithin(lower, upper),
        );
        expect(typeKeys.typeKey(taking(lower)) === typeKeys.typeKey(taking(upper))).toBe(
          lower === upper,
        );
      }),
    );
  });

  it('meet in what both allow, empty only where one is by reference and the other not', () => {
    fc.assert(
      fc.property(passingArbitrary, passingArbitrary, (first, second) => {
        const meet = meetOf(taking(first), taking(second), rules);
        expect(holds(isEmpty(meet, rules))).toBe(first.kind !== second.kind);
      }),
    );
  });

  it('join in the larger where one is within the other', () => {
    fc.assert(
      fc.property(passingArbitrary, passingArbitrary, (first, second) => {
        fc.pre(passesWithin(first, second));
        expect(typeText(unionOf([taking(first), taking(second)], rules))).toBe(
          typeText(taking(second)),
        );
      }),
    );
  });

  it('print each item with its words', () => {
    fc.assert(
      fc.property(passingArbitrary, (passing) => {
        expect(typeText(taking(passing))).toBe(`sendable fn(${passingText(passing)}Int) -> Int`);
      }),
    );
  });
});

describe('a tuple standing for arguments', () => {
  it('keeps each item passing other than plain by value, and is keyed by it', () => {
    fc.assert(
      fc.property(passingArbitrary, (passing) => {
        const tuple = tupleType([intType], [passing]);
        expect(tuple.kind === 'tuple' && tuple.passings !== undefined).toBe(passing !== plainValue);
        expect(typeKeys.typeKey(tuple) === typeKeys.typeKey(tupleType([intType]))).toBe(
          passing === plainValue,
        );
      }),
    );
  });
});
