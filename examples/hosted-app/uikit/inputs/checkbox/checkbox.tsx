/** A checkbox's view: the box before its label, its description under it, in the field frame. */

import { uiOf } from '../../kit/ui.ts';
import { inputLine, LabelledControl } from '../field/field.tsx';
import { checkbox } from './checkbox.schema.ts';

export const checkboxUi = uiOf(checkbox, {
  view: (props) => (
    <LabelledControl
      control={(attributes) => (
        <input
          {...attributes}
          checked={props.value.value}
          onChange={(event) => props.value.edit(event.target.checked)}
          className="mt-0.5 size-4 shrink-0 accent-(--control-accent) disabled:cursor-not-allowed"
          type="checkbox"
        />
      )}
      description={props.description}
      frame={props}
    />
  ),
  text: inputLine,
});
