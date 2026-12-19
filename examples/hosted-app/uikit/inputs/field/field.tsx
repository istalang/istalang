/**
 * The frame every input sits in (kit: the field frame): its label, with a mark when required, the
 * control, then its help, replaced by its error (with the alert icon) when it has one, and a counter
 * at the line's end when the control gives one. A field with none of them draws no line under its
 * control, so fields without help sit as tight as the design's. The kit decides no error: the view's
 * ista gives it.
 */

import { encodeJson } from 'istalang/json';
import { type ReactNode, useId } from 'react';
import { toneColours } from '../../values/tone/tone.ts';
import { toneIcons } from '../../values/tone/tone-icons.ts';
import { ChoiceRow } from './choice-row.tsx';

/** The mark beside a required input's label. */
const REQUIRED_MARK = '*';

/** What marks a field's error: the danger tone's icon. */
const DangerIcon = toneIcons.Danger;

/** An input's label, as the frame draws it (and a control with an optional visible label). */
export const labelClass = 'font-semibold text-ink-1 text-row leading-[1.3]';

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
export const describedBy = (id: string, { help, error }: FieldFrame) => ({
  id,
  ...(help === null && error === null ? {} : { 'aria-describedby': `${id}-note` }),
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
  counter = null,
  children,
}: {
  readonly frame: FieldFrame;
  readonly id: string;
  readonly ownsLabel?: boolean;
  /** Drawn at the end of the help line: a typed field's count of its limit. */
  readonly counter?: string | null;
  readonly children: ReactNode;
}) {
  const { label, help, error, required } = frame;
  return (
    <div className="flex min-w-0 flex-col gap-1.75">
      {ownsLabel ? null : (
        <span className={`flex gap-0.75 ${labelClass}`}>
          <label htmlFor={id}>{label}</label>
          {required ? (
            <span aria-hidden="true" className={toneColours.Danger.text}>
              {REQUIRED_MARK}
            </span>
          ) : null}
        </span>
      )}
      {children}
      {error === null && help === null && counter === null ? null : (
        <span className="flex items-start gap-3 text-control leading-[1.45]">
          <span
            className={`flex flex-1 items-center gap-1.5 ${error === null ? 'text-ink-2' : toneColours.Danger.text}`}
            id={`${id}-note`}
          >
            {error === null ? null : (
              <DangerIcon aria-hidden="true" className="size-3.5 shrink-0" />
            )}
            {error ?? help}
          </span>
          {counter === null ? null : <span className="text-ink-2 tabular-nums">{counter}</span>}
        </span>
      )}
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
      <ChoiceRow
        control={control({ ...describedBy(id, frame), disabled: fixed(frame) })}
        htmlFor={id}
        option={{ label: frame.label, description, icon: null, count: null }}
      />
    </Field>
  );
}
