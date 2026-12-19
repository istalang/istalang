/**
 * The frame every input sits in (kit: the field frame): its label, with a mark when required, the
 * control, then its help, replaced by its error when it has one. The kit decides no error: the
 * view's ista gives it.
 */

import { encodeJson } from 'istalang/json';
import { type ReactNode, useId } from 'react';
import { toneColours } from '../../values/tone/tone.ts';

/** The mark beside a required input's label. */
const REQUIRED_MARK = '*';

/** What every input's frame is given of its node (field.schema.ts). */
export interface FieldFrame {
  readonly label: string;
  readonly value: unknown;
  readonly help: string | null;
  readonly error: string | null;
  readonly required: boolean;
  readonly disabled: boolean;
  readonly readOnly: boolean;
}

/** Whether a person can't change the input: disabled, or read only. */
export const fixed = ({ disabled, readOnly }: FieldFrame) => disabled || readOnly;

/** The ids an input's control takes, so its label and its help or error describe it. */
export const describedBy = (id: string, { error }: FieldFrame) => ({
  id,
  'aria-describedby': `${id}-note`,
  'aria-invalid': error !== null,
});

/**
 * An input's label above its control, and its help or error below. A control that draws its label
 * beside itself (a checkbox, a switch) `ownsLabel`, so the frame draws none.
 */
export function Field({
  frame,
  id,
  ownsLabel = false,
  children,
}: {
  readonly frame: FieldFrame;
  readonly id: string;
  readonly ownsLabel?: boolean;
  readonly children: ReactNode;
}) {
  const { label, help, error, required } = frame;
  return (
    <div className="flex flex-col gap-1.5">
      {ownsLabel ? null : (
        <span className="flex gap-1 text-badge">
          <label className="font-medium text-ink-caption" htmlFor={id}>
            {label}
          </label>
          {required ? (
            <span aria-hidden="true" className={toneColours.Danger.text}>
              {REQUIRED_MARK}
            </span>
          ) : null}
        </span>
      )}
      {children}
      <span
        className={`text-badge leading-normal ${error === null ? 'text-ink-3' : toneColours.Danger.text}`}
        id={`${id}-note`}
      >
        {error ?? help ?? ''}
      </span>
    </div>
  );
}

/** An input as a line of text: its label and its value as JSON, with its error. */
export const inputLine = ({ label, value, error }: Pick<FieldFrame, 'label' | 'value' | 'error'>) =>
  `${label}=${encodeJson(value)}${error === null ? '' : ` (${error})`}`;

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
