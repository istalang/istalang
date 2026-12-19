/** A switch's view: a toggle before its label, turning its setting on or off at once. */

import { focusRing } from '../../../actions/button/button.tsx';
import { uiOf } from '../../../kit/ui.ts';
import { inputLine } from '../../field/field.tsx';
import { LabelledControl } from '../labelled-control.tsx';
import { switchInput } from './switch.schema.ts';

export const switchUi = uiOf(switchInput, {
  view: ({ value, ...props }) => (
    <LabelledControl
      control={(attributes) => (
        <button
          {...attributes}
          aria-checked={value.value}
          className={`h-5 w-9 shrink-0 rounded-full border p-0.5 transition-colors ${focusRing} disabled:cursor-not-allowed disabled:opacity-45 ${value.value ? 'border-transparent bg-(--control-accent)' : 'border-switch-border bg-surface-container'}`}
          onClick={() => value.edit(!value.value)}
          role="switch"
          type="button"
        >
          <span
            className={`block size-3.5 rounded-full bg-surface-elevated shadow-(--shadow-switch-knob) transition-transform motion-reduce:transition-none ${value.value ? 'translate-x-4' : ''}`}
          />
        </button>
      )}
      description={props.description}
      frame={{ ...props, value: value.value }}
    />
  ),
  text: inputLine,
});
