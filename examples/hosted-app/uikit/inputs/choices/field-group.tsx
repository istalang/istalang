/**
 * A field whose control is a group of its own (radios, checkboxes): the field frame around it, the
 * group named by the frame's label and described by its note, and its state handed to the group as
 * react-aria's group props take it.
 */

import { type ReactNode, useId } from 'react';
import { describedBy, Field, type FieldFrame } from '../field/field.tsx';

/** What a react-aria group takes of its frame. */
interface GroupProps {
  readonly id: string;
  readonly 'aria-label': string;
  readonly 'aria-describedby': string;
  readonly isInvalid: boolean;
  readonly isDisabled: boolean;
  readonly isReadOnly: boolean;
  readonly isRequired: boolean;
}

export function FieldGroup({
  frame,
  children,
}: {
  readonly frame: FieldFrame;
  readonly children: (group: GroupProps) => ReactNode;
}) {
  const id = useId();
  const { id: groupId, 'aria-describedby': describes } = describedBy(id, frame);
  return (
    <Field frame={frame} id={id}>
      {children({
        id: groupId,
        'aria-label': frame.label,
        'aria-describedby': describes,
        isInvalid: frame.error !== null,
        isDisabled: frame.disabled,
        isReadOnly: frame.readOnly,
        isRequired: frame.required,
      })}
    </Field>
  );
}
