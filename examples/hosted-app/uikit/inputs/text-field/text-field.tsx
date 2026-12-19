/** A text field's view: one line, or a text area `lines` high. */

import { encodeJson } from 'istalang/json';
import { uiOf } from '../../kit/ui.ts';
import { inputLine, requiredErrors, TypedField } from '../typed-field.tsx';
import { textField } from './text-field.schema.ts';

export const textFieldUi = uiOf(textField, {
  view: ({ label, value, lines, errors }) => (
    <TypedField
      errors={errors}
      label={label}
      lines={Number(lines)}
      read={(typed) => ({ value: typed })}
      shows={String}
      type="text"
      value={value}
    />
  ),
  errors: ({ required, value }) => requiredErrors(required, value),
  text: ({ label, value }, errors) => inputLine(label, encodeJson(value), errors),
});
