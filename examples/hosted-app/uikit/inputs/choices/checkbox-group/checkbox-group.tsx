/** A checkbox group's view: its options as checkboxes (../field-group.tsx), in up to 2 equal columns
 * from a regular box up. */

import { uiOf } from '../../../kit/ui.ts';
import { inputLine } from '../../field/field.tsx';
import { FieldGroup } from '../field-group.tsx';
import { checkboxGroup } from './checkbox-group.schema.ts';

export const checkboxGroupUi = uiOf(checkboxGroup, {
  view: ({ value, options, columns, ...props }) => (
    <FieldGroup
      choices={options.map((option) => ({
        option,
        checked: value.value.includes(option.value),
        change: (checked) =>
          value.edit(
            checked
              ? [...value.value, option.value]
              : value.value.filter((each) => each !== option.value),
          ),
      }))}
      className={`grid gap-2 ${columns >= 2n ? '@regular:grid-cols-2' : ''}`}
      frame={{ ...props, value: value.value }}
      kind="checkbox"
    />
  ),
  text: inputLine,
});
