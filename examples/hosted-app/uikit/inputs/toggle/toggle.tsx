/** A toggle's view: a checkbox beside its label. */

import { encodeJson } from 'istalang/json';
import { uiOf } from '../../kit/ui.ts';
import { inputLine } from '../typed-field.tsx';
import { toggle } from './toggle.schema.ts';

export const toggleUi = uiOf(toggle, {
  view: ({ label, value }) => (
    <label className="flex items-center gap-2 text-sm">
      <input
        checked={value.value}
        onChange={(event) => value.edit(event.target.checked)}
        type="checkbox"
      />
      <span>{label}</span>
    </label>
  ),
  text: ({ label, value }, errors) => inputLine(label, encodeJson(value), errors),
});
