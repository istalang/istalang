/** A switch's view: a toggle before its label, turning its setting on or off at once. */

import { uiOf } from '../../kit/ui.ts';
import { inputLine, LabelledControl } from '../field.tsx';
import { switchInput } from './switch.schema.ts';

export const switchUi = uiOf(switchInput, {
  view: ({ value, ...props }) => (
    <LabelledControl
      control={(attributes) => (
        <button
          {...attributes}
          aria-checked={value.value}
          className={`h-5 w-9 shrink-0 rounded-full p-0.5 transition ${value.value ? 'bg-slate-800' : 'bg-slate-300'}`}
          onClick={() => value.edit(!value.value)}
          role="switch"
          type="button"
        >
          <span
            className={`block size-4 rounded-full bg-white transition ${value.value ? 'translate-x-4' : ''}`}
          />
        </button>
      )}
      description={props.description}
      frame={{ ...props, value: value.value }}
    />
  ),
  text: inputLine,
});
