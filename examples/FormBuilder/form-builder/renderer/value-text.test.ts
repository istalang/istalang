/**
 * What a typed text sets (renderer/value-text.ts): `Set` takes JSON, so whatever a field's text
 * encodes to must parse as JSON, to the value the user typed. A number input hands over the text
 * as typed (`.5`, `007`), which are numbers there and not JSON.
 */

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { formBuilder } from './form-builder.ts';

const { jsonOf } = (await import(
  `${formBuilder}form-builder/renderer/value-text.ts`
)) as typeof import('../examples/FormBuilder/form-builder/renderer/value-text.ts');

/** Texts an `<input type=number>` accepts: signs, leading zeros, a bare or trailing dot. */
const numberText = fc.stringMatching(/^[+-]?[0-9]{0,4}\.?[0-9]{0,3}$/u);

describe('the JSON a typed text sets', () => {
  it('is a number that parses to the number typed, in a number field', () => {
    expect(() =>
      fc.assert(
        fc.property(numberText, (text) => {
          const json = jsonOf({ _type: 'Number' }, text);
          return json === undefined || JSON.parse(json) === Number(text);
        }),
      ),
    ).not.toThrow();
  });

  it('is an integer that parses to the integer typed, in an integer field', () => {
    expect(() =>
      fc.assert(
        fc.property(numberText, (text) => {
          const json = jsonOf({ _type: 'Integer' }, text);
          return json === undefined || JSON.parse(json) === Number(text);
        }),
      ),
    ).not.toThrow();
  });

  it('keeps a text of digits a string in a text field, and a number in an integer field', () => {
    expect(jsonOf({ _type: 'Text' }, '10115')).toBe('"10115"');
    expect(jsonOf({ _type: 'Integer' }, '10115')).toBe('10115');
  });
});
