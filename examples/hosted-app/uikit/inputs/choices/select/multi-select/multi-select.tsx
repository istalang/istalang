/** A multi-select's view: every value picked from its list, shown as tags (../list-picker.tsx). */

import { uiOf } from '../../../../kit/ui.ts';
import { inputLine } from '../../../field/field.tsx';
import { ListPicker } from '../list-picker.tsx';
import { multiSelect } from './multi-select.schema.ts';

export const multiSelectUi = uiOf(multiSelect, {
  view: ({ value, ...props }) => (
    <ListPicker
      frame={{ ...props, value: value.value }}
      list={props}
      multiple={true}
      picked={value}
    />
  ),
  text: inputLine,
});
