/**
 * An input typed into as text (text, text area and number inputs), in the field frame (field.tsx).
 *
 * - **Its box holds what adorns the text** (`before`, `after`: an icon, a clear, a unit, a stepper),
 *   so they sit inside the control as the design kit draws them; a text area grows with what is
 *   typed up to twice its rows, then scrolls.
 * - **A limit shows its count** (`48 / 60`) at the help line's end once the text reaches 80 % of it.
 * - **It echoes what is typed** (echo.ts): text that is no value (`read` gives none: a number
 *   field's `1.5`) is handed on as nothing and shows until the field is left.
 */

import { type ReactNode, useId } from 'react';
import type { Edited } from '../../kit/ui.ts';
import { controlFrame, controlStates, controlText } from './control.ts';
import { useEcho } from './echo.ts';
import { describedBy, Field, type FieldFrame } from './field.tsx';

/** What a typed field draws beside what is typed. */
export interface TypedOptions {
  readonly type?: 'text' | 'email' | 'tel' | 'url' | 'password';
  /** The keyboard a phone offers (a number field's digits). */
  readonly inputMode?: 'numeric';
  readonly lines?: number;
  readonly placeholder?: string | null;
  readonly maxLength?: bigint | null;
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
  const { type = 'text', lines = 1, placeholder, maxLength } = options;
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
    disabled: frame.disabled,
    readOnly: frame.readOnly,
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
            onChange={(event) => onTyped(event.target.value)}
            type={type}
          />
        )}
        {options.after}
      </div>
    </Field>
  );
}
