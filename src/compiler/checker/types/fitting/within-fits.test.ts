/**
 * Inclusion and fitting agree (proposal 22, Rule 1): the checker accepts a requirement's witness
 * whose result is within the required one, and lowering converts its value by the fit, so every
 * type within another fits it. The universe is finite, so every pair is asked. A function over a
 * pack is left out: its parameters are laid out only once instantiated, which lowering sees.
 */

import { describe, expect, it } from 'vitest';
import { universe } from '../algebra/universe.test-kit.ts';
import { isWithin } from '../conditions/implication.ts';
import { typeText } from '../text/type-text.ts';

const { checker, rules, types: all } = universe();
const types = all.filter((type) => !(type.kind === 'function' && type.pack !== undefined));

describe('a type within another', () => {
  it('fits it, so lowering converts what a witness gives into what is required', () => {
    const unfitted = types.flatMap((given) =>
      types
        .filter((required) => isWithin(given, required, rules))
        .filter((required) => checker.fitValue({ type: given }, required) === undefined)
        .map((required) => `${typeText(given)} within ${typeText(required)}`),
    );
    expect(unfitted).toEqual([]);
  });
});
