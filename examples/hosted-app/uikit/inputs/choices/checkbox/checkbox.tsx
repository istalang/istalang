/** A checkbox's view: the box before its label, its description under it, in the field frame. */

import { uiOf } from '../../../kit/ui.ts';
import { inputLine } from '../../field/field.tsx';
import { LabelledControl } from '../labelled-control.tsx';
import { checkbox } from './checkbox.schema.ts';

/** A checkbox's box, wherever one is drawn (a table row's selection too). */
export const checkboxClass =
  'size-4 shrink-0 accent-(--control-accent) disabled:cursor-not-allowed';

export const checkboxUi = uiOf(checkbox, {
  view: (props) => (
    <LabelledControl
      control={(attributes) => (
        <input
          {...attributes}
          checked={props.value.value}
          onChange={(event) => props.value.edit(event.target.checked)}
          className={`mt-0.5 ${checkboxClass}`}
          type="checkbox"
        />
      )}
      description={props.description}
      frame={props}
    />
  ),
  text: inputLine,
});
