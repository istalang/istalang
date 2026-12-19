/**
 * A yes-or-no control drawn before its own label (Checkbox, Switch), in the field frame: the frame
 * draws no label of its own then, so the control's label is the one beside it.
 */

import { type ReactNode, useId } from 'react';
import { describedBy, Field, type FieldFrame, fixed } from '../field/field.tsx';

/**
 * A control drawn before its own label (a checkbox, a switch), the label's description under it,
 * in the field frame: `control` is given the attributes its element takes, so the label names it
 * and the frame's note describes it.
 */
export function LabelledControl({
  frame,
  description,
  control,
}: {
  readonly frame: FieldFrame;
  readonly description: string | null;
  readonly control: (
    attributes: ReturnType<typeof describedBy> & { readonly disabled: boolean },
  ) => ReactNode;
}) {
  const id = useId();
  return (
    <Field frame={frame} id={id} ownsLabel={true}>
      <label className="flex items-start gap-2.5 text-row text-ink-1" htmlFor={id}>
        {control({ ...describedBy(id, frame), disabled: fixed(frame) })}
        <span className="flex flex-col">
          <span>{frame.label}</span>
          {description === null ? null : <span className="text-ink-3 text-sm">{description}</span>}
        </span>
      </label>
    </Field>
  );
}
