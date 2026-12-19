/**
 * An input typed into as text (text, date and number fields): its label above it and its errors
 * below, which describe it.
 *
 * - **It echoes what is typed** at once, and shows the drawn value once every edit typed is settled
 *   (`useEcho`): never an older keystroke's, so text never goes back. Text that is no value (`read`
 *   gives none: a number field's `1.5`) is handed on as nothing and shows until the field is left.
 */

import { type ReactNode, useId, useState } from 'react';
import type { Edited } from '../kit/ui.ts';

/** What was last typed into an input, and whether it was handed on as an edit. */
interface Typed {
  readonly value: string;
  readonly handed: boolean;
}

/**
 * What an input shows, and what typing into it does (`hand` it on, if it is a value): what was typed
 * while an edit it handed on is unsettled or what was typed was no value (until the field is left);
 * otherwise the drawn value. Which value shows follows the edits' settling, never what the values
 * look like, so a drawing answering an older keystroke never shows mid-typing and a view that
 * normalizes what it draws shows its own value once the typing has settled.
 */
function useEcho(
  drawn: string,
  hand: (typed: string) => Promise<unknown> | undefined,
): { readonly shown: string; readonly type: (typed: string) => void; readonly leave: () => void } {
  const [typed, setTyped] = useState<Typed | undefined>(undefined);
  const [unsettled, setUnsettled] = useState(0);
  const held = typed !== undefined && (unsettled > 0 || !typed.handed);
  const type = (value: string) => {
    const edit = hand(value);
    setTyped({ value, handed: edit !== undefined });
    if (edit !== undefined) {
      setUnsettled((n) => n + 1);
      edit.finally(() => setUnsettled((n) => n - 1)).catch(() => undefined);
    }
  };
  const leave = () => {
    if (unsettled === 0) {
      setTyped(undefined);
    }
  };
  return { shown: held ? typed.value : drawn, type, leave };
}

/** An input's label above it, and its errors below, which describe it. */
export function Field({
  label,
  errors,
  id,
  children,
}: {
  readonly label: string;
  readonly errors: readonly string[];
  readonly id: string;
  readonly children: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1 text-sm">
      <label className="font-medium text-slate-700" htmlFor={id}>
        {label}
      </label>
      {children}
      <span className="text-rose-600 text-xs" id={`${id}-errors`}>
        {errors.join(' · ')}
      </span>
    </div>
  );
}

const fieldClass =
  'rounded-md border border-slate-300 px-2 py-1.5 focus:border-sky-500 focus:outline-none';

/** A field typed into as text, `lines` high: `read` gives what it hands on of the text, if anything. */
export function TypedField<V>({
  label,
  errors,
  value,
  shows,
  read,
  type,
  lines = 1,
}: {
  readonly label: string;
  readonly errors: readonly string[];
  readonly value: Edited<V>;
  readonly shows: (value: V) => string;
  readonly read: (typed: string) => { readonly value: V } | undefined;
  readonly type: 'text' | 'date' | 'number';
  readonly lines?: number;
}) {
  const {
    shown,
    type: onTyped,
    leave,
  } = useEcho(shows(value.value), (typed) => {
    const handed = read(typed);
    return handed === undefined ? undefined : value.edit(handed.value);
  });
  const id = useId();
  const described = { id, 'aria-describedby': `${id}-errors`, 'aria-invalid': errors.length > 0 };
  return (
    <Field errors={errors} id={id} label={label}>
      {lines > 1 ? (
        <textarea
          {...described}
          className={fieldClass}
          onBlur={leave}
          onChange={(event) => onTyped(event.target.value)}
          rows={lines}
          value={shown}
        />
      ) : (
        <input
          {...described}
          className={fieldClass}
          onBlur={leave}
          onChange={(event) => onTyped(event.target.value)}
          type={type}
          value={shown}
        />
      )}
    </Field>
  );
}

/** What a required field shows while it is blank. */
export const requiredErrors = (required: boolean, value: string): readonly string[] =>
  required && value.trim() === '' ? ['Required'] : [];

/** An input as a line of text: its label and value, with its errors. */
export const inputLine = (label: string, value: string, errors: readonly string[]) =>
  `${label}=${value}${errors.length > 0 ? ` (${errors.join(', ')})` : ''}`;
