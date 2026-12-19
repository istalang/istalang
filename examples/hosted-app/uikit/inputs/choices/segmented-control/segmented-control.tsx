/**
 * A segmented control's view: react-aria's toggle button group, one segment always picked, on a
 * muted track; at its natural width, stretched across a compact box.
 */

import { ToggleButton, ToggleButtonGroup } from 'react-aria-components';
import { focusRing } from '../../../actions/button/button.tsx';
import { uiOf } from '../../../kit/ui.ts';
import { Icon } from '../../../values/icon/icon.tsx';
import { inputLine } from '../../field/field.tsx';
import { segmentedControl } from './segmented-control.schema.ts';

export const segmentedControlUi = uiOf(segmentedControl, {
  view: ({ label, value, options, showLabel, disabled }) => (
    <div className="flex flex-col gap-1.5">
      {showLabel ? (
        <span aria-hidden="true" className="font-medium text-badge text-ink-caption">
          {label}
        </span>
      ) : null}
      <ToggleButtonGroup
        aria-label={label}
        className="grid w-full auto-cols-fr grid-flow-col gap-1 rounded-xl bg-surface-container p-1 @regular:inline-grid @regular:w-auto"
        disallowEmptySelection={true}
        isDisabled={disabled}
        onSelectionChange={(keys) => {
          const [picked] = keys;
          if (picked !== undefined) {
            value.edit(String(picked));
          }
        }}
        selectedKeys={[value.value]}
        selectionMode="single"
      >
        {options.map((option) => (
          <ToggleButton
            className={`flex items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 font-medium text-control text-ink-2 data-disabled:opacity-45 data-selected:bg-surface-elevated data-selected:text-ink-1 data-selected:shadow-sm ${focusRing}`}
            id={option.value}
            key={option.value}
          >
            {option.icon === null ? null : <Icon name={option.icon._type} />}
            {option.label}
          </ToggleButton>
        ))}
      </ToggleButtonGroup>
    </div>
  ),
  text: ({ label, value }) => inputLine({ label, value, error: null }),
});
