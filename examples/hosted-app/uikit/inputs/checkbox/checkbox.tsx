/** A checkbox's view: the box before its label, its description under it, in the field frame. */

import { useId } from 'react';
import { type Drawn, uiOf } from '../../kit/ui.ts';
import { describedBy, Field, inputLine } from '../field.tsx';
import { checkbox } from './checkbox.schema.ts';

export const checkboxUi = uiOf(checkbox, {
  view: (props) => <CheckboxView {...props} />,
  text: (node) => inputLine(node, node.value),
});

function CheckboxView(props: Drawn<typeof checkbox>) {
  const id = useId();
  const { value, description, disabled, readOnly } = props;
  return (
    <Field frame={props} id={id} ownsLabel={true}>
      <label className="flex items-start gap-2 text-sm" htmlFor={id}>
        <input
          {...describedBy(id, props)}
          checked={value.value}
          disabled={disabled || readOnly}
          onChange={(event) => value.edit(event.target.checked)}
          type="checkbox"
        />
        <span className="flex flex-col">
          <span>{props.label}</span>
          {description === null ? null : <span className="text-slate-500">{description}</span>}
        </span>
      </label>
    </Field>
  );
}
