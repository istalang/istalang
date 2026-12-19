/** A multi-select's view: every value picked from its list, shown as tags (select/list-picker.tsx). */

import { uiOf } from '../../../kit/ui.ts';
import { inputLine } from '../../field/field.tsx';
import { ListPicker } from '../single-select/list-picker.tsx';
import { multiSelect } from './multi-select.schema.ts';

export const multiSelectUi = uiOf(multiSelect, {
  view: ({ value, ...props }) => (
    <ListPicker
      frame={{ ...props, value: value.value }}
      list={props}
      multiple={true}
      pick={(values) => value.edit(values)}
      picked={value.value}
    />
  ),
  text: inputLine,
});
