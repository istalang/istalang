/** A switch's view: a toggle beside its label, turning its setting on or off at once. */

import { useId } from 'react';
import { type Drawn, uiOf } from '../../kit/ui.ts';
import { describedBy, Field, inputLine } from '../field.tsx';
import { switchInput } from './switch.schema.ts';

export const switchUi = uiOf(switchInput, {
  view: (props) => <SwitchView {...props} />,
  text: (node) => inputLine(node, node.value),
});

function SwitchView(props: Drawn<typeof switchInput>) {
  const id = useId();
  const { value, description, disabled, readOnly } = props;
  return (
    <Field frame={props} id={id} ownsLabel={true}>
      <span className="flex items-start gap-2 text-sm">
        <button
          {...describedBy(id, props)}
          aria-checked={value.value}
          aria-labelledby={`${id}-label`}
          className={`h-5 w-9 rounded-full p-0.5 transition ${value.value ? 'bg-slate-800' : 'bg-slate-300'}`}
          disabled={disabled || readOnly}
          onClick={() => value.edit(!value.value)}
          role="switch"
          type="button"
        >
          <span
            className={`block size-4 rounded-full bg-white transition ${value.value ? 'translate-x-4' : ''}`}
          />
        </button>
        <span className="flex flex-col" id={`${id}-label`}>
          <span>{props.label}</span>
          {description === null ? null : <span className="text-slate-500">{description}</span>}
        </span>
      </span>
    </Field>
  );
}
