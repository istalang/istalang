/**
 * Builders make plain objects: constructed for speed (builders.ts), each is what a literal of its
 * layout would be, its prototype `Object.prototype`, its own fields in the layout's order, and held
 * by the holders its caller already counts.
 */

import { describe, expect, it } from 'vitest';
import {
  arrayValue,
  closureValue,
  holdersOf,
  mapValue,
  structValue,
  tupleValue,
  variantValue,
} from './builders.ts';

describe('a built value', () => {
  it('is the plain object its layout spells, fields in order', () => {
    const built = [
      tupleValue([1n, 'a']),
      structValue(3, [true]),
      variantValue(4, 1, [null]),
      arrayValue([2.5]),
      closureValue(7, []),
      closureValue(8, [1n], 0, 2),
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

  it('is held by the holders its builder was given, by none by default', () => {
    const builtWith = (holders?: number) => [
      tupleValue([], holders),
      structValue(3, [], holders),
      variantValue(4, 1, [], holders),
      arrayValue([], holders),
      closureValue(7, [], holders),
      closureValue(8, [], holders, 2),
    ];
    expect(builtWith().map(holdersOf)).toEqual(builtWith().map(() => 0));
    expect(builtWith(1).map(holdersOf)).toEqual(builtWith(1).map(() => 1));
    expect(holdersOf(mapValue([]))).toBe(0);
  });
});
