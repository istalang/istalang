/**
 * A value fitted into a difference holds none of what it takes out, as the conversion left it
 * (Rule 6, index.ts `convertedInto`): a conversion making another value, as a one-element tuple's
 * element taken out, is tested as the value it makes. Over every pair of the algebra's universe.
 */

import { describe, expect, it } from 'vitest';
import { differenceOf, isTestable } from '../../algebra/index.ts';
import { areDisjoint, isEmpty } from '../../algebra/questions.ts';
import { universe } from '../../algebra/universe.test-kit.ts';
import { typeText } from '../../text/type-text.ts';
import { madeValueOf } from './conversions/conversion.ts';
import { fitOf } from './index.ts';

const { fitting, rules, types } = universe();

describe('a value fitted into a difference', () => {
  it('holds none of what it takes out, as converted', () => {
    const differences = types.flatMap((of) =>
      types.filter(isTestable).flatMap((taken) => {
        const difference = differenceOf(of, taken, rules);
        return difference.kind === 'difference' ? [difference] : [];
      }),
    );
    const inhabited = types.filter((each) => isEmpty(each, rules).kind === 'no');
    const broken = inhabited.flatMap((found) =>
      differences.flatMap((difference) => {
        const fit = fitOf(found, difference, fitting);
        const value = fit === undefined ? undefined : (madeValueOf(found, fit.conversion) ?? found);
        return value === undefined || areDisjoint(value, difference.minus, rules).kind === 'yes'
          ? []
          : [`${typeText(found)} into ${typeText(difference)}`];
      }),
    );
    expect(broken).toEqual([]);
  });
});
