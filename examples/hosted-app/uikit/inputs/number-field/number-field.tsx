/** A number field's view: it hands on whole numbers only, and shows an error outside its bounds. */

import { encodeJson } from 'istalang/json';
import { uiOf } from '../../kit/ui.ts';
import { inputLine, TypedField } from '../typed-field.tsx';
import { numberField } from './number-field.schema.ts';

const wholeNumber = /^-?\d+$/u;

export const numberFieldUi = uiOf(numberField, {
  view: ({ label, value, errors }) => (
    <TypedField
      errors={errors}
      label={label}
      read={(typed) => (wholeNumber.test(typed) ? { value: BigInt(typed) } : undefined)}
      shows={String}
      type="number"
      value={value}
    />
  ),
  errors: ({ value, min, max }) => [
    ...(min !== null && value < min ? [`At least ${min}`] : []),
    ...(max !== null && value > max ? [`At most ${max}`] : []),
  ],
  text: ({ label, value }, errors) => inputLine(label, encodeJson(value), errors),
});
