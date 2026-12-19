/** A radio group's view: its options as radios (../field-group.tsx), side by side while they fit
 * (Auto), else stacked. */

import { uiOf } from '../../../kit/ui.ts';
import { inputLine } from '../../field/field.tsx';
import { FieldGroup } from '../field-group.tsx';
import { radioGroup } from './radio-group.schema.ts';

export const radioGroupUi = uiOf(radioGroup, {
  view: ({ value, options, layout, ...props }) => (
    <FieldGroup
      choices={options.map((option) => ({
        option,
        checked: option.value === value.value,
        change: () => value.edit(option.value),
      }))}
      className={
        layout._type === 'Stacked' ? 'flex flex-col gap-2' : 'flex flex-wrap gap-x-5 gap-y-2'
      }
      frame={{ ...props, value: value.value }}
      kind="radio"
    />
  ),
  text: inputLine,
});
