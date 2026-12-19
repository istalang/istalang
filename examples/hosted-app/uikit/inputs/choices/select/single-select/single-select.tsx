/** A single select's view: one value or none, picked from its list (../list-picker.tsx). */

import { uiOf } from '../../../../kit/ui.ts';
import { inputLine } from '../../../field/field.tsx';
import { ListPicker } from '../list-picker.tsx';
import { singleSelect } from './single-select.schema.ts';

export const singleSelectUi = uiOf(singleSelect, {
  view: ({ value, ...props }) => (
    <ListPicker
      frame={{ ...props, value: value.value }}
      list={props}
      multiple={false}
      pick={(values) => value.edit(values.at(-1) ?? null)}
      picked={value.value === null ? [] : [value.value]}
    />
  ),
  text: inputLine,
});
