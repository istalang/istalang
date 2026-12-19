/**
 * A checkbox group's view: react-aria's checkbox group in the field frame, each option a box before
 * its label, in one column or, from a regular box up, two.
 */

import { CheckboxButton, CheckboxField, CheckboxGroup } from 'react-aria-components';
import { uiOf } from '../../../kit/ui.ts';
import { OptionLabel } from '../../../values/option/option.tsx';
import { inputLine } from '../../field/field.tsx';
import { FieldGroup } from '../field-group.tsx';
import { checkboxGroup } from './checkbox-group.schema.ts';

export const checkboxGroupUi = uiOf(checkboxGroup, {
  view: ({ value, options, columns, ...props }) => (
    <FieldGroup frame={{ ...props, value: value.value }}>
      {(group) => (
        <CheckboxGroup
          {...group}
          className={`grid gap-2 ${columns >= 2n ? '@regular:grid-cols-2' : ''}`}
          onChange={(picked) => value.edit(picked)}
          value={[...value.value]}
        >
          {options.map((option) => (
            <CheckboxField key={option.value} value={option.value}>
              <CheckboxButton className="group flex items-start gap-2.5 text-row text-ink-1 data-disabled:opacity-45">
                <span className="mt-0.5 size-4 shrink-0 rounded-sm border border-hairline-control bg-surface-elevated group-data-focus-visible:ring-3 group-data-focus-visible:ring-focus-ring group-data-selected:border-transparent group-data-selected:bg-(--control-accent)" />
                <OptionLabel option={option} />
              </CheckboxButton>
            </CheckboxField>
          ))}
        </CheckboxGroup>
      )}
    </FieldGroup>
  ),
  text: inputLine,
});
