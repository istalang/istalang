/**
 * First-met numbering over any keys, repeats included: numbers follow first meeting, and every
 * number reads back to its key.
 */

import fc from 'fast-check';
import { expect, it } from 'vitest';
import { FirstMetNumbering } from './first-met.ts';

it('numbers keys in the order first met, and reads each number back to its key', () => {
  fc.assert(
    fc.property(fc.array(fc.string({ maxLength: 2 })), (keys) => {
      const numbering = new FirstMetNumbering<string>();
      const numbers = keys.map((key) => numbering.numberOf(key));
      const distinct = [...new Set(keys)];
      expect(numbering.count).toBe(distinct.length);
      expect(numbers).toEqual(keys.map((key) => distinct.indexOf(key)));
      expect(distinct.map((_, number) => numbering.keyOf(number))).toEqual(distinct);
    }),
  );
});

it('gives back no key for a number never given', () => {
  expect(() => new FirstMetNumbering<string>().keyOf(0)).toThrow('No key was numbered 0.');
});
