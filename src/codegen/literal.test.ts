/**
 * A constant baked into the code (literal.ts) is the value it spells, on one line, so the line
 * each instruction stands on (entry.ts) is unmoved.
 */

import fc from 'fast-check';
import { expect, it } from 'vitest';
import { valueArbitrary } from '../definition/values/values.test-kit.ts';
import { literal } from './literal.ts';

/** A JavaScript line break, which moves every line after it. */
const lineBreak = /[\n\r\u2028\u2029]/u;

it('spells any value as the expression giving it back, on one line', () => {
  fc.assert(
    fc.property(valueArbitrary({ typed: true }), (value) => {
      const text = literal(value);
      expect(lineBreak.test(text)).toBe(false);
      expect(new Function(`return ${text};`)()).toStrictEqual(value);
    }),
  );
});
