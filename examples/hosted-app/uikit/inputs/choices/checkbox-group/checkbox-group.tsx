/** A checkbox group's view: its options as checkboxes (../field-group.tsx), in up to 2 equal columns
 * from a regular box up. */

import { uiOf } from '../../../kit/ui.ts';
import { choiceKey } from '../../../values/option/option.tsx';
import { toggled } from '../../../values/toggled.ts';
import { inputLine } from '../../field/field.tsx';
import { FieldGroup } from '../field-group.tsx';
import { checkboxGroup } from './checkbox-group.schema.ts';

export const checkboxGroupUi = uiOf(checkboxGroup, {
  view: ({ value, options, columns, ...props }) => (
    <FieldGroup
      choices={options.map((option) => ({
        option,
        checked: value.value.some((each) => choiceKey(each) === choiceKey(option.value)),
        change: (checked) => value.edit(toggled(value.value, option.value, checked)),
      }))}
      arrangement={{ className: `grid gap-2.5 ${columns >= 2n ? '@regular:grid-cols-2' : ''}` }}
      frame={{ ...props, value: value.value }}
      kind="checkbox"
    />
  ),
  text: inputLine,
});
