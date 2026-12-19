/**
 * A choice as the kit draws it, a mark before what it chooses (a checkbox or switch with its own
 * label, a radio or checkbox in a group): one row, so a lone checkbox and a group's line up alike.
 */

import type { ReactNode } from 'react';
import { OptionLabel, type OptionText } from '../../values/option/option.tsx';

export function ChoiceRow({
  control,
  option,
  htmlFor,
}: {
  readonly control: ReactNode;
  readonly option: OptionText;
  /** The control's id, when it isn't inside the label. */
  readonly htmlFor?: string;
}) {
  return (
    <label className="flex items-start gap-2.5 text-row text-ink-1" htmlFor={htmlFor}>
      {control}
      <OptionLabel option={option} />
    </label>
  );
}
