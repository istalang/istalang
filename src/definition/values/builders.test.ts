/**
 * Builders make plain objects: constructed for speed (builders.ts), each is what a literal of its
 * layout would be, its prototype `Object.prototype`, its own fields in the layout's order.
 */

import { describe, expect, it } from 'vitest';
import { arrayValue, closureValue, structValue, tupleValue, variantValue } from './builders.ts';

describe('a built value', () => {
  it('is the plain object its layout spells, fields in order', () => {
    const built = [
      tupleValue([1n, 'a']),
      structValue(3, [true]),
      variantValue(4, 1, [null]),
      arrayValue([2.5]),
      closureValue(7, []),
      closureValue(8, [1n], 2),
    ];
    const spelled = [
      { kind: 'tuple', elements: [1n, 'a'] },
      { kind: 'struct', type: 3, fields: [true] },
      { kind: 'variant', type: 4, variant: 1, fields: [null] },
      { kind: 'array', elements: [2.5] },
      { kind: 'closure', function: 7, captures: [] },
      { kind: 'closure', function: 8, captures: [1n], dictionary: 2 },
    ];
    expect(built).toStrictEqual(spelled);
    expect(built.map((each) => Object.getPrototypeOf(each))).toEqual(
      built.map(() => Object.prototype),
    );
    expect(built.map((each) => Object.keys(each))).toEqual(
      spelled.map((each) => Object.keys(each)),
    );
  });
});
