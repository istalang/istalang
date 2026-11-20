/**
 * Substitution preserves the algebra's order (proposal 21 design 11): a type below another for
 * every instantiation stays below it for each, `Never` among them, a meet and a difference
 * reducing as substitution rebuilds them (`T - None` at `T = Int?` is `Int`).
 */

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { isBelow } from '../algebra/questions.ts';
import { universe } from '../algebra/universe.test-kit.ts';
import { typeText } from '../text/type-text.ts';
import type { Type } from '../type/index.ts';
import { intType, neverType } from '../type/primitives.ts';
import { substitute } from './substitution.ts';

const { rules, named, types } = universe();
const parameter = named('T');
const opened = ['T', 'T | Int', '(T, Int)', 'T & Int', 'T - None'].map(named);
const instantiations = [neverType, ...types.filter((type) => !mentions(type))];

/** Whether `type` is one of the universe's types holding a type parameter. */
function mentions(type: Type): boolean {
  return (
    ['T', 'U', 'K', 'T | Int', '(T, Int)', 'T & Int', 'T - None'].some(
      (name) => named(name) === type,
    ) ||
    (type.kind === 'function' && type.pack !== undefined)
  );
}

describe('substitution', () => {
  it('keeps a type below another below it at every instantiation', () => {
    const key = parameter.kind === 'parameter' ? parameter.declaration : undefined;
    fc.assert(
      fc.property(
        fc.constantFrom(...opened),
        fc.constantFrom(...opened, ...instantiations),
        fc.constantFrom(...instantiations),
        (lower, upper, given) => {
          if (key === undefined || isBelow(lower, upper, rules).kind !== 'yes') {
            return;
          }
          const substitution = new Map([[key, given]]);
          const [low, up] = [lower, upper].map((each) => substitute(each, substitution, rules));
          expect(
            isBelow(low as Type, up as Type, rules).kind,
            `${typeText(lower)} <= ${typeText(upper)} at ${typeText(given)}`,
          ).toBe('yes');
        },
      ),
      { numRuns: 400 },
    );
  });

  it('reduces a difference it makes concrete', () => {
    const key = parameter.kind === 'parameter' ? parameter.declaration : undefined;
    const optional = named('Int?');
    const substituted = key && substitute(named('T - None'), new Map([[key, optional]]), rules);
    expect(substituted && typeText(substituted)).toBe(typeText(intType));
  });
});
