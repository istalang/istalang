/**
 * Formatting a struct's spread of a type's fields, `...S` (§5.2): printed where it is written among
 * its fields, in braces when they fit a compressed line, and reparsing to the tree printed.
 */

import { describe, expect, it } from 'vitest';
import { lines, roundTripOf } from './format.test-kit.ts';
import { formatText } from './format.ts';

describe('field spreads', () => {
  it('prints the spread among the fields, as written', () => {
    const text = lines(
      'struct Using<S: {}> { ...S }',
      '',
      'struct Tagged<S: {}> { tag: String, ...S }',
      '',
      'struct Long<S: {}>:',
      '  # The fields a caller gives.',
      '  ...S',
      '  firstFieldWithALongName: String',
      '  secondFieldWithALongName: Int',
    );
    expect(formatText(text)).toBe(text);
    const { actual, expected } = roundTripOf(text);
    expect(actual).toEqual(expected);
  });
});
