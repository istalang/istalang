/**
 * The numbers' text forms (§8.4): `parse` reads back every text `toString` writes, for any
 * value, and refuses text that isn't one, whatever it is, without throwing.
 */

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { primitiveText, readPrimitive } from './text-forms.ts';

const wholeFloat = /\.0$|e/u;
const intSyntax = /^[+-]?\d+$/u;

describe('primitive text forms', () => {
  it('read back every int and float as written', () => {
    fc.assert(
      fc.property(fc.bigInt(), (value) => {
        expect(readPrimitive('Int', primitiveText(value))).toBe(value);
      }),
    );
    fc.assert(
      fc.property(fc.double(), (value) => {
        expect(readPrimitive('Float', primitiveText(value))).toBe(value);
      }),
    );
  });

  it('keep the sign of a zero float', () => {
    expect(primitiveText(-0)).toBe('-0.0');
    expect(primitiveText(0)).toBe('0.0');
  });

  it('keep a whole float distinct from an int', () => {
    fc.assert(
      fc.property(fc.integer(), (whole) => {
        expect(primitiveText(whole)).toMatch(wholeFloat);
        expect(readPrimitive('Int', primitiveText(whole))).toBeUndefined();
      }),
    );
  });

  it('refuse any other text without throwing', () => {
    fc.assert(
      fc.property(fc.string(), (source) => {
        const int = readPrimitive('Int', source);
        expect(int === undefined || intSyntax.test(source)).toBe(true);
        expect(() => readPrimitive('Float', source)).not.toThrow();
      }),
    );
    for (const source of ['', ' 1', '1 ', '0x10', '1_000', 'True', '1e', '--1', 'nan']) {
      expect(readPrimitive('Int', source)).toBeUndefined();
      expect(readPrimitive('Float', source)).toBeUndefined();
    }
  });
});
