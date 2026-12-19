/**
 * A field whose control is a group of the browser's own choices (radios, checkboxes): the field
 * frame around it, the group (a fieldset) named by the frame's label and described by its note, each choice a
 * mark before its option (the kit's `markClass`, as a lone checkbox draws), off while the field is
 * fixed.
 */

import { type ReactNode, useId } from 'react';
import type { Option } from '../../values/option/option.tsx';
import { ChoiceRow } from '../field/choice-row.tsx';
import { markClass } from '../field/control.ts';
import { describedBy, Field, type FieldFrame, fixed } from '../field/field.tsx';

/** One option drawn as a choice: its mark, checked or not, and its label. */
export interface Choice {
  readonly option: Option;
  readonly checked: boolean;
  readonly change: (checked: boolean) => void;
}

export function FieldGroup({
  frame,
  kind,
  className,
  choices,
}: {
  readonly frame: FieldFrame;
  readonly kind: 'radio' | 'checkbox';
  readonly className: string;
  readonly choices: readonly Choice[];
}): ReactNode {
  const id = useId();
  const { id: groupId, ...described } = describedBy(id, frame);
  return (
    <Field frame={frame} id={id}>
      <fieldset
        {...described}
        aria-label={frame.label}
        className={`m-0 min-w-0 border-0 p-0 ${className}`}
        id={groupId}
      >
        {choices.map(({ option, checked, change }) => (
          <ChoiceRow
            control={
              <input
                checked={checked}
                className={`mt-0.5 ${markClass}`}
                disabled={fixed(frame)}
                name={groupId}
                onChange={(event) => change(event.target.checked)}
                required={kind === 'radio' && frame.required}
                type={kind}
                value={option.value}
              />
            }
            key={option.value}
            option={option}
          />
        ))}
      </fieldset>
    </Field>
  );
}
