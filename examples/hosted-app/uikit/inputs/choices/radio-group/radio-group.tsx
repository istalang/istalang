/**
 * A radio group's view: react-aria's radio group in the field frame, each option a radio before its
 * label; side by side while they fit (Auto), else stacked.
 */

import { RadioButton, RadioField, RadioGroup } from 'react-aria-components';
import { focusRing } from '../../../actions/button/button.tsx';
import { uiOf } from '../../../kit/ui.ts';
import { OptionLabel } from '../../../values/option/option.tsx';
import { inputLine } from '../../field/field.tsx';
import { FieldGroup } from '../field-group.tsx';
import { radioGroup } from './radio-group.schema.ts';

export const radioGroupUi = uiOf(radioGroup, {
  view: ({ value, options, orientation, ...props }) => (
    <FieldGroup frame={{ ...props, value: value.value }}>
      {(group) => (
        <RadioGroup
          {...group}
          className={
            orientation._type === 'Vertical'
              ? 'flex flex-col gap-2'
              : 'flex flex-wrap gap-x-5 gap-y-2'
          }
          onChange={(picked) => value.edit(picked)}
          value={value.value}
        >
          {options.map((option) => (
            <RadioField key={option.value} value={option.value}>
              <RadioButton className="group flex items-start gap-2.5 text-row text-ink-1 data-disabled:opacity-45">
                <span
                  className={`mt-0.5 size-4 shrink-0 rounded-full border border-hairline-control bg-surface-elevated group-data-selected:border-5 group-data-selected:border-(--control-accent) group-data-focus-visible:ring-3 group-data-focus-visible:ring-focus-ring ${focusRing}`}
                />
                <OptionLabel option={option} />
              </RadioButton>
            </RadioField>
          ))}
        </RadioGroup>
      )}
    </FieldGroup>
  ),
  text: inputLine,
});
