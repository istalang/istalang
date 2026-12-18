/**
 * The codec: exact integers at any size, one canonical text per value whatever its key order.
 */

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { Unreachable } from '../../foundation/structures/unreachable.ts';
import { exactJson, looseText, reverseKeys } from './codec.test-kit.ts';
import { decodeJson, encodeJson } from './codec.ts';

const duplicateKey = /Duplicate key/u;

describe('codec', () => {
  it('round-trips integers of any size, floats and strings exactly', () => {
    fc.assert(
      fc.property(exactJson, (json) => {
        expect(decodeJson(encodeJson(json))).toEqual(json);
      }),
    );
  });

  it('writes one text per value, whatever the key order', () => {
    fc.assert(
      fc.property(exactJson, (json) => {
        expect(encodeJson(reverseKeys(json))).toBe(encodeJson(json));
      }),
    );
  });

  it('reads a non-canonical text back to the canonical one', () => {
    fc.assert(
      fc.property(exactJson, (json) => {
        expect(encodeJson(decodeJson(looseText(json)))).toBe(encodeJson(json));
      }),
    );
  });

  it('sorts keys by UTF-16 code unit and leaves no whitespace', () => {
    const mixedCase = Object.fromEntries([
      ['z', 3],
      ['Z', 4],
    ]);
    const json = Object.fromEntries([
      ['é', 5],
      ['b', 1],
      ['a', [2, mixedCase]],
    ]);
    expect(encodeJson(json)).toBe('{"a":[2,{"Z":4,"z":3}],"b":1,"é":5}');
  });

  it('keeps a safe integer as a number and an unsafe one as a bigint', () => {
    expect(decodeJson('[9007199254740991, 9007199254740992, -1e3, 1.5]')).toEqual([
      9_007_199_254_740_991,
      9_007_199_254_740_992n,
      -1000,
      1.5,
    ]);
  });

  it('reads a whole number beyond the safe range exactly, however it is written', () => {
    fc.assert(
      fc.property(
        fc.bigInt({ min: 2n ** 53n, max: 2n ** 200n }),
        fc.boolean(),
        (whole, negative) => {
          const value = negative ? -whole : whole;
          const digits = whole.toString();
          const sign = negative ? '-' : '';
          const exponentForm = `${sign}${digits[0]}.${digits.slice(1)}e${digits.length - 1}`;
          for (const text of [`${value}.0`, `${value}.000e0`, `${value}0e-1`, exponentForm]) {
            expect(decodeJson(text)).toBe(value);
          }
        },
      ),
    );
  });

  it('reads plain digits exactly at any size, a fraction or an exponent within a double alone', () => {
    expect(decodeJson('1'.padEnd(401, '0'))).toBe(10n ** 400n);
    expect(decodeJson('1e400')).toBe(Number.POSITIVE_INFINITY);
    expect(decodeJson(`${'1'.padEnd(401, '0')}.0`)).toBe(Number.POSITIVE_INFINITY);
    expect(decodeJson('-25e399')).toBe(Number.NEGATIVE_INFINITY);
  });

  it('decodes `exact`: every number whose written value is whole a bigint, every other a number', () => {
    expect(
      decodeJson('[3, 3.0, 2.5e1, -0.0, 0e99999999]', Number.POSITIVE_INFINITY, 'exact'),
    ).toEqual([3n, 3n, 25n, 0n, 0n]);
    for (const text of ['12345678901234567890.5', '1.00000000000000001', '1e-400', '0.5']) {
      expect(typeof decodeJson(text, Number.POSITIVE_INFINITY, 'exact')).toBe('number');
    }
    expect(decodeJson('1e400', Number.POSITIVE_INFINITY, 'exact')).toBe(Number.POSITIVE_INFINITY);
  });

  it('keeps a number with a fraction beyond the safe range a double', () => {
    expect(decodeJson('12345678901234567890.5')).toBe(Number('12345678901234567890.5'));
  });

  it('refuses an object naming one key twice, whatever the values, at any depth', () => {
    for (const text of [
      '{"a":1,"a":1}',
      '{"a":1,"a":2}',
      '[0,{"b":{"a":[],"a":[]}}]',
      '{"a":1,"\\u0061":1}',
    ]) {
      expect(() => decodeJson(text)).toThrow(SyntaxError);
    }
  });

  it("refuses text that isn't JSON as such before any repeated key", () => {
    const cutShort = '{"a":1,"a":1';
    expect(() => decodeJson(cutShort)).toThrow(SyntaxError);
    expect(() => decodeJson(cutShort)).not.toThrow(duplicateKey);
  });

  it('reads one key in sibling objects, and a key spelled inside a string, as no repeat', () => {
    expect(decodeJson('[{"a":1},{"a":1}]')).toEqual([{ a: 1 }, { a: 1 }]);
    expect(decodeJson('{"a":"{\\"a\\":1,","b":{"a":["a"]}}')).toEqual({
      a: '{"a":1,',
      b: { a: ['a'] },
    });
  });

  it('refuses values JSON cannot hold', () => {
    expect(() => encodeJson(undefined)).toThrow(Unreachable);
  });
});
