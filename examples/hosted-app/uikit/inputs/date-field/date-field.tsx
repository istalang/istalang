/** A date field's view: the browser's date input, its value ISO 8601 text. */

import { encodeJson } from 'istalang/json';
import { uiOf } from '../../kit/ui.ts';
import { inputLine, requiredErrors, TypedField } from '../typed-field.tsx';
import { dateField } from './date-field.schema.ts';

export const dateFieldUi = uiOf(dateField, {
  view: ({ label, value, errors }) => (
    <TypedField
      errors={errors}
      label={label}
      read={(typed) => ({ value: typed })}
      shows={String}
      type="date"
      value={value}
    />
  ),
  errors: ({ required, value }) => requiredErrors(required, value),
  text: ({ label, value }, errors) => inputLine(label, encodeJson(value), errors),
});
