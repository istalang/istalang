/**
 * An input typed into as text (text, number and date inputs), in the field frame (field.tsx).
 *
 * - **Its box holds what adorns the text** (`before`, `after`: an icon, a clear, a unit, a stepper),
 *   so they sit inside the control as the design kit draws them; a text area grows with what is
 *   typed up to twice its rows, then scrolls.
 * - **A limit shows its count** (`48 / 60`) at the help line's end once the text reaches 80 % of it.
 * - **It echoes what is typed** at once, and shows the drawn value once every edit typed is settled
 *   (`useEcho`): never an older keystroke's, so text never goes back. Text that is no value (`read`
 *   gives none: a number field's `1.5`) is handed on as nothing and shows until the field is left.
 */

import { type ReactNode, useId, useState } from 'react';
import type { Edited } from '../../kit/ui.ts';
import { controlFrame, controlStates, controlText } from './control.ts';
import { describedBy, Field, type FieldFrame } from './field.tsx';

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

/** What a typed field draws beside what is typed. */
export interface TypedOptions {
  readonly type?: 'text' | 'email' | 'tel' | 'url' | 'password' | 'date' | 'datetime-local';
  /** The keyboard a phone offers (a number field's digits). */
  readonly inputMode?: 'numeric';
  readonly lines?: number;
  readonly placeholder?: string | null;
  readonly maxLength?: bigint | null;
  readonly min?: string | null;
  readonly max?: string | null;
  readonly disabled?: boolean;
  readonly readOnly?: boolean;
  /** Drawn before and after the text, inside the control's box: an icon, a unit, a stepper. */
  readonly before?: ReactNode;
  readonly after?: ReactNode;
}

/** How full a limited text is before its count shows. */
const COUNT_FROM = 0.8;

/** The count a limited text shows, once it is nearly full. */
const counterOf = (shown: string, limit: number | undefined) =>
  limit === undefined || shown.length < limit * COUNT_FROM ? null : `${shown.length} / ${limit}`;

/**
 * A field typed into as text, in its frame: `read` gives what it hands on of the text, if anything.
 * `maxLength` stops typing at the limit, as the browser's attribute does.
 */
export function TypedField<V>({
  frame,
  value,
  shows,
  read,
  options = {},
}: {
  readonly frame: FieldFrame;
  readonly value: Edited<V>;
  readonly shows: (value: V) => string;
  readonly read: (typed: string) => { readonly value: V } | undefined;
  readonly options?: TypedOptions;
}) {
  const {
    type = 'text',
    lines = 1,
    placeholder,
    maxLength,
    min,
    max,
    disabled,
    readOnly,
  } = options;
  const {
    shown,
    type: onTyped,
    leave,
  } = useEcho(shows(value.value), (typed) => {
    const handed = read(typed);
    return handed === undefined ? undefined : value.edit(handed.value);
  });
  const id = useId();
  const limit = maxLength === null || maxLength === undefined ? undefined : Number(maxLength);
  const control = {
    ...describedBy(id, frame),
    disabled,
    readOnly,
    placeholder: placeholder ?? undefined,
    maxLength: limit,
    onBlur: leave,
    value: shown,
  };
  return (
    <Field counter={counterOf(shown, limit)} frame={frame} id={id}>
      <div
        className={`${controlFrame} ${lines > 1 ? 'items-start' : ''}`}
        {...controlStates(frame)}
      >
        {options.before}
        {lines > 1 ? (
          <textarea
            {...control}
            className={`${controlText} resize-none py-2.5 leading-[1.6] [field-sizing:content]`}
            onChange={(event) => onTyped(event.target.value)}
            // biome-ignore lint/style/noInlineStyles: its height is its own rows' (a value per drawing), up to twice them.
            style={{
              minHeight: `calc(${lines}lh + 1.25rem)`,
              maxHeight: `calc(${2 * lines}lh + 1.25rem)`,
            }}
          />
        ) : (
          <input
            {...control}
            className={controlText}
            inputMode={options.inputMode}
            max={max ?? undefined}
            min={min ?? undefined}
            onChange={(event) => onTyped(event.target.value)}
            type={type}
          />
        )}
        {options.after}
      </div>
    </Field>
  );
}
