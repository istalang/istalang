/** A text area's view: `rows` high, stopping at `maxLength`. */

import { uiOf } from '../../kit/ui.ts';
import { inputLine } from '../field.tsx';
import { TypedField } from '../typed-field.tsx';
import { textArea } from './text-area.schema.ts';

export const textAreaUi = uiOf(textArea, {
  view: (props) => (
    <TypedField
      frame={props}
      options={{ ...props, lines: Number(props.rows) }}
      read={(typed) => ({ value: typed })}
      shows={String}
      value={props.value}
    />
  ),
  text: (node) => inputLine(node, node.value),
});
