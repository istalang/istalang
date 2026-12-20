/** A radio group's view: its options as radios (../field-group.tsx); Auto sets them side by side
 * while they fit in one row, unless one has a description, which only reads under its label
 * stacked. */

import { uiOf } from '../../../kit/ui.ts';
import { choiceKey } from '../../../values/option/option.tsx';
import { inputLine } from '../../field/field.tsx';
import { FieldGroup } from '../field-group.tsx';
import { radioGroup } from './radio-group.schema.ts';

export const radioGroupUi = uiOf(radioGroup, {
  view: ({ value, options, layout, ...props }) => (
    <FieldGroup
      choices={options.map((option) => ({
        option,
        checked: choiceKey(option.value) === choiceKey(value.value),
        change: () => value.edit(option.value),
      }))}
      arrangement={
        layout._type === 'Stacked' || options.some(({ description }) => description !== null)
          ? { className: 'flex flex-col gap-2.5' }
          : 'Fit'
      }
      frame={{ ...props, value: value.value }}
      kind="radio"
    />
  ),
  text: inputLine,
});
