/**
 * The frame every input sits in (kit: the field frame): its label, with a mark when required, the
 * control, then its help, replaced by its error when it has one. The kit decides no error: the
 * view's ista gives it.
 */

import { encodeJson } from 'istalang/json';
import type { ReactNode } from 'react';

/** The mark beside a required input's label. */
const REQUIRED_MARK = '*';

/** What every input's frame is given of its node (field.schema.ts). */
export interface FieldFrame {
  readonly label: string;
  readonly help: string | null;
  readonly error: string | null;
  readonly required: boolean;
}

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
    <div className="flex flex-col gap-1 text-sm">
      {ownsLabel ? null : (
        <span className="flex gap-1">
          <label className="font-medium text-slate-700" htmlFor={id}>
            {label}
          </label>
          {required ? (
            <span aria-hidden="true" className="text-rose-600">
              {REQUIRED_MARK}
            </span>
          ) : null}
        </span>
      )}
      {children}
      <span
        className={`text-xs ${error === null ? 'text-slate-500' : 'text-rose-600'}`}
        id={`${id}-note`}
      >
        {error ?? help ?? ''}
      </span>
    </div>
  );
}

/** An input as a line of text: its label and its value as JSON, with its error. */
export const inputLine = ({ label, error }: FieldFrame, value: unknown) =>
  `${label}=${encodeJson(value)}${error === null ? '' : ` (${error})`}`;
