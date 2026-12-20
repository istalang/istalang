/**
 * A segmented control's view: react-aria's toggle button group, one segment always picked, on a
 * muted track; at its natural width, stretched across a compact box, each segment's icon and label
 * centred together.
 */

import { ToggleButton, ToggleButtonGroup } from 'react-aria-components';
import { focusRing } from '../../../actions/button/button.tsx';
import { uiOf } from '../../../kit/ui.ts';
import { choiceKey, valueOfKey } from '../../../values/option/choice-value.ts';
import { OptionLabel } from '../../../values/option/option.tsx';
import { inputLine, labelClass } from '../../field/field.tsx';
import { segmentedControl } from './segmented-control.schema.ts';

export const segmentedControlUi = uiOf(segmentedControl, {
  view: ({ label, value, options, showLabel, disabled }) => (
    <div className="flex flex-col gap-1.75">
      {showLabel ? (
        <span aria-hidden="true" className={labelClass}>
          {label}
        </span>
      ) : null}
      <ToggleButtonGroup
        aria-label={label}
        className="flex w-full item-box-0.75 gap-0.5 bg-surface-container [&>*]:flex-1 @regular:w-fit @regular:[&>*]:flex-none"
        disallowEmptySelection={true}
        isDisabled={disabled}
        onSelectionChange={(keys) => {
          const [picked] = keys;
          if (picked !== undefined) {
            value.edit(
              valueOfKey(
                options.map((each) => each.value),
                picked,
              ),
            );
          }
        }}
        selectedKeys={[choiceKey(value.value)]}
        selectionMode="single"
      >
        {options.map((option) => (
          <ToggleButton
            className={`flex h-8 items-center justify-center gap-1.5 whitespace-nowrap rounded-item px-3.5 font-medium text-ink-2 text-sm data-disabled:opacity-45 data-selected:bg-surface-elevated data-selected:font-semibold data-selected:text-ink-1 data-selected:shadow-xs data-selected:ring-1 data-selected:ring-hairline ${focusRing}`}
            id={choiceKey(option.value)}
            key={choiceKey(option.value)}
          >
            <OptionLabel described={false} option={option} />
          </ToggleButton>
        ))}
      </ToggleButtonGroup>
    </div>
  ),
  text: ({ label, value }) => inputLine({ label, value, error: null }),
});
