/**
 * What a typed text sets (value-text.ts): `Set` takes JSON, so whatever a field's text
 * encodes to must parse as JSON, to the value the user typed, or to null once emptied. A number input hands over the text
 * as typed (`.5`, `007`), which are numbers there and not JSON.
 */

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { jsonOf } from './value-text.ts';

/** Texts an `<input type=number>` accepts: signs, leading zeros, a bare or trailing dot. */
const numberText = fc.stringMatching(/^[+-]?[0-9]{0,4}\.?[0-9]{0,3}$/u);

describe('the JSON a typed text sets', () => {
  it('is a number that parses to the number typed, in a number field', () => {
    expect(() =>
      fc.assert(
        fc.property(numberText, (text) => {
          const json = jsonOf({ _type: 'Number' }, text);
          return json === undefined || JSON.parse(json) === (text === '' ? null : Number(text));
        }),
      ),
    ).not.toThrow();
  });

  it('is an integer that parses to the integer typed, in an integer field', () => {
    expect(() =>
      fc.assert(
        fc.property(numberText, (text) => {
          const json = jsonOf({ _type: 'Integer' }, text);
          return json === undefined || JSON.parse(json) === (text === '' ? null : Number(text));
        }),
      ),
    ).not.toThrow();
  });

  it('keeps a text of digits a string in a text field, and a number in an integer field', () => {
    expect(jsonOf({ _type: 'Text' }, '10115')).toBe('"10115"');
    expect(jsonOf({ _type: 'Integer' }, '10115')).toBe('10115');
  });
});

describe('an emptied input', () => {
  const kinds = ['Text', 'File', 'Date', 'Number', 'Integer', 'Datetime'] as const;

  it.each(kinds)('sets null on a %s field, leaving it unanswered', (kind) => {
    expect(jsonOf({ _type: kind }, '')).toBe('null');
  });
});
