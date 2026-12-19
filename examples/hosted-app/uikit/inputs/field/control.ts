/**
 * The look of an input's control, in the page's tokens (the design kit's input box): one box every
 * typed control and picker shares, so inputs read alike, 40 high (44 on a touch screen).
 *
 * - **The box holds what adorns its text** (a search icon, a clear button, a unit, a stepper), so
 *   the text is a bare element in it (`controlText`) and the box takes focus within.
 * - **Its states are data attributes** (`controlStates`), set from the field's frame, never the
 *   `:read-only` pseudo-class, which a disabled input and every button match too. An error's
 *   border and ring name the danger tone's tokens under `data-invalid:` (values/tone/tone.ts).
 * - Text is 14 px, 16 px on a touch screen, since a phone zooms into a field whose text is smaller
 *   as it takes focus.
 */

import { focusRing } from '../../actions/button/button.tsx';
import type { FieldFrame } from './field.tsx';

/** A control's box: border, fill, focus ring, and how an error, disabled and read only show. */
export const controlFrame =
  'flex w-full min-w-0 min-h-10 touch:min-h-11 items-center gap-2 rounded-(--radius) border border-hairline-control bg-surface-elevated px-3 text-base text-ink-1 outline-none transition-[border-color,box-shadow] touch:text-lg focus-within:border-ink-1 focus-within:ring-3 focus-within:ring-focus-ring data-invalid:border-(--danger-fill) data-invalid:ring-3 data-invalid:ring-status-error/15 data-disabled:cursor-not-allowed data-disabled:bg-panel data-disabled:text-ink-2 data-readonly:border-transparent data-readonly:bg-panel';

/** The attributes that show a control's state on its box. */
export const controlStates = ({ error, disabled, readOnly }: FieldFrame) => ({
  'data-invalid': error === null ? undefined : true,
  'data-disabled': disabled ? true : undefined,
  'data-readonly': readOnly && !disabled ? true : undefined,
});

/** The text typed in a control's box: it fills the box's line, the box drawing its look. */
export const controlText =
  'min-w-0 flex-1 self-stretch bg-transparent py-1.5 outline-none placeholder:text-ink-3 disabled:cursor-not-allowed';

/** The mark a person checks (a checkbox's box, a radio's dot), wherever one is drawn: a checkbox, a
 * checkbox or radio group's options, a table row's selection. The browser's own control, tinted
 * the ink as the design kit fills a checked mark, at its 18 px. */
export const markClass = `size-4.5 shrink-0 accent-ink-1 disabled:cursor-not-allowed ${focusRing}`;
