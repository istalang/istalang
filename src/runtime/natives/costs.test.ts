/**
 * What a native's declared cost counts (costs.ts): the elements of a string, an array or a map, and
 * nothing else, which a declaration naming it is refused for rather than charged nothing.
 */

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { arrayValue, mapValue, structValue } from '../../definition/values/builders.ts';
import { elementsIn } from './costs.ts';

describe('the elements a native walks or makes', () => {
  it("are a string's UTF-16 units, an array's items and a map's entries", () => {
    fc.assert(
      fc.property(fc.string(), fc.nat({ max: 50 }), (text, count) => {
        const items = Array.from({ length: count }, (_, at) => BigInt(at));
        expect(elementsIn(text)).toBe(text.length);
        expect(elementsIn(arrayValue(items))).toBe(count);
        expect(elementsIn(mapValue(items.map((item) => [item, item])))).toBe(count);
      }),
    );
  });

  it('are refused for a value with none to count', () => {
    for (const value of [1n, true, null, undefined, structValue(0, [1n])]) {
      expect(() => elementsIn(value)).toThrow();
    }
  });
});
