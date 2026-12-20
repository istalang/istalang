---
description: uikit-docs research, group inputs — what the code of text-input, text-area, number-input, date-picker, checkbox, switch, form and the shared field frame does, what the design kit says, and where they differ
status: active
last_updated: 2026-12-20
---

# Inputs: code vs design

Paths are under `examples/hosted-app/uikit/`. Design = `Kit4-Inputs.dc.html` (its saved text matches the HTML). "Unconfirmed" items were left out of the docs.

## Field frame (shared by every input)

Sources: `inputs/field/field.tsx`, `field.schema.ts`, `control.ts`, `typed-field.tsx`, `echo.ts`, `choice-row.tsx`; `styles/kit.css` (`--container-regular: 520px`, `--container-wide: 840px`, `touch` = `(pointer: coarse)`, `mark` utility 18 px); `layout/grid/columns.tsx`; `kit/styling/size-class.ts`.

Code:
- Label above the control, `<label htmlFor>`, semibold; `required` draws a danger-coloured `*` (aria-hidden) after it. Nothing is checked (`required` sets no native attribute).
- Under the control, one line only if there is help, error or a counter: `help` in ink-2; `error` replaces it in danger colour with the alert icon; a counter (typed fields) sits at the line's end. Control gets `aria-describedby` and `aria-invalid`.
- Control box: `min-h-10` (40 px), `@max-regular:min-h-11` (44 px, below 520 px), full width of its cell, text 14 px (`text-base`), 16 px on `touch`. Focus-within: ink-1 border + 3 px ring. `data-invalid` (error): danger border + ring. `data-disabled`: panel fill, ink-2 text. `data-readonly` (readOnly and not disabled): transparent border, panel fill.
- Typed controls pass `disabled`/`readOnly` natively (disabled: unfocusable; readOnly: focusable, selectable). Checkbox and switch (via `LabelledControl`) pass `disabled: fixed(frame)` = disabled or readOnly, so readOnly looks and acts as disabled (box at 45 % opacity). Number stepper buttons also use `fixed`. Date picker's Today button is hidden when `fixed`.
- `ownsLabel` (checkbox, switch): the frame draws no label above, so the **required mark is never drawn** for them. An error only colours the message line (no red border: `controlStates` is used by typed controls and the date box only).
- `span`: read by `Columns` (`spansRow`): `Full` → `col-span-full`. Applies in Form, Grid (and DescriptionList).
- Echo (`echo.ts`): what is typed shows while an edit is unsettled or while the text is no value, until blur.
- Edits go through `Edited.edit` → state at the bind's path. `bind()` / `bind("field")` from `kit/state.ista`.

Design (Kit4 "Every input is a field"): label (red mark when required; optional fields say "Optional" in help when most are required), control 40 px tall full width, help replaced by error. Props table: `label` ("Hidden only inside a Table cell"), `help`, `error` ("Usually set by Form validation"), `required`, `disabled` ("Can't change, not sent"), `readOnly` ("Can't change, still sent. For review steps"), `span` ('full'), `value · onChange`.

Mismatches:
- Design: label hidden inside a Table cell. Code: no input draws in a table anywhere (grep of records/layout/kit finds no use); label always shown.
- Design: disabled "not sent", readOnly "still sent". Code: the kit sends nothing; no distinction beyond looks/focus.
- Design: `error` "set by Form validation". Code: Form validates nothing; `error` is the view's own.
- Design: `span: 'full'`. Code: `Span.Full` / `Span.Cell` enum.
- Design: required fields on every input show the mark. Code: checkbox and switch draw none.
- Design: props `value · onChange`. Code: one `bind` prop (`state.bind()`).

## TextInput

Sources: `inputs/text-input/text-input.tsx`, `text-input.schema.ts`, `field/typed-field.tsx`, `field/control.ts`, `actions/glyph-buttons.tsx` (CloseButton). Uses: `ista/kitchen/inputs.ista`, `ista/showcase/people/people.ista`, `settings-view.ista`.

Code:
- `kind` → HTML `type` (Text text, Email email, Phone tel, Url url, Password password). No other effect; no kit validation.
- `placeholder` as native attribute, ink-3.
- `maxLength` as native `maxlength` (stops typing); counter `n / limit` at the end of the help line once `shown.length >= 0.8 * limit`. Counter shows even with no help.
- `search`: Search icon before the text (size-4, ink-2); once `value !== ''`, a small ghost icon button labelled "Clear" at the end whose press edits to `''`. It is drawn even when disabled or readOnly (press still edits: observation, not documented).
- Every keystroke is an edit.

Design: "One line of text: names, titles, emails, phone numbers, ids." Props `type` ('text'|'email'|'phone'|'url'|'password'; "Sets keyboard, validation and autocomplete"), `placeholder` ("An example, never the label"), `maxLength` ("Counter appears at 80%"), `icon` ('search': "Only search gets an icon; it also adds a clear button").

Mismatches:
- Design `type`/`'phone'`; code `kind: TextKind` / `Phone` (renders `tel`).
- Design `icon: 'search'`; code `search: Bool`.
- Design: type sets validation and autocomplete. Code: only the browser's `type` attribute; no autocomplete attribute, no kit validation.

## TextArea

Sources: `text-area.tsx`, `text-area.schema.ts`, `typed-field.tsx`.

Code: `rows` → `lines`; `lines > 1` draws a `<textarea>` with `resize-none`, `[field-sizing:content]`, min-height `rows` lines + 1.25rem, max-height `2·rows` lines + 1.25rem, then scrolls. `rows <= 1` draws a plain one-line `<input type=text>` instead (observation, not documented). `placeholder`, `maxLength`, counter as TextInput. Text 14 px / 16 px touch (inherited from the frame). The 44 px compact min-height is below the textarea's own min-height, so no compact change.

Design: "Grows with its content up to twice its starting height, then scrolls." `rows` '3 | 5 | 8'. "In a 2-column Form, give it span="full"." Counter with `maxLength`.

Mismatch: design `rows` is 3, 5 or 8; code takes any Int. Unconfirmed: `field-sizing: content` isn't supported by every browser, where the box may not grow.

## NumberInput

Sources: `number-input.tsx`, `number-input.schema.ts`, `values/clamp.ts`, `typed-field.tsx`. Uses: kitchen/inputs.ista, showcase (settings, requests-list, onboarding).

Code:
- Value is `Int` (bigint). Text field with `inputMode=numeric`. `read` accepts `^-?\d+$` after removing the locale's group separator and trimming; the result is `clamp(n, min, max)` (a number typed past a bound is written as the bound). Anything else (empty, `1.5`, letters) is no value: not written, shown until blur, then the drawn value returns. So it can never hold empty/none.
- Shows `Intl.NumberFormat()` (reader's locale) grouping of the drawn value, as edits settle (so grouping applies while typing, not only on blur).
- Suffix after the number, inside the box: `unit ?? { Number: none, Currency: currency (may be none), Percent: '%' }`. No currency symbol, no decimals, no scaling: format changes only the suffix. `Percent` 5 stays 5.
- `stepper`: ghost small icon buttons inside the box, "Less" (−, before the text) and "More" (+, after the text, before the suffix); press = `clamp(value ± step, min, max)`; disabled when disabled or readOnly. Typing is not held to `step`.
- `min`/`max` apply to edits only; a drawn value outside them isn't corrected.
- Observation (not documented): with a high `min`, each typed digit is clamped as it settles (typing `1` with min 5 is written as 5).

Design: "Numbers, money and percentages. Formats on blur in the user's locale and stores a plain number." Props: `format` ('number'|'currency'|'percent'), `currency` (ISO 4217; "Fixed code, or pass currencies to let the user pick"), `currencies` (adds a picker), `min · max · step` ("step also sets decimals"), `unit` (suffix "kg"/"days"), `stepper` ("− and + buttons, for small counts"). Examples show `1,599.00 USD`, `12.5 kg`.

Mismatches:
- Design: decimals (`1,599.00`, `12.5 kg`, step sets decimals). Code: whole numbers only (`Int`).
- Design: `currencies` picker. Code: none.
- Design: formats on blur. Code: formats as edits settle.
- Design: currency formatting implied ("1,599.00 USD"). Code: grouping plus the code as a suffix only.
- Design: stepper placement not stated; code puts − before and + after the text, inside the box.

## DatePicker

Sources: `date-picker.tsx` (banner and code), `date-picker.schema.ts`, `date-picker.test.tsx`, `overlays/overlay.tsx` (Overlay, SHEET `max-sm`), `field/control.ts`, `@internationalized/date` (`isWeekend`: `WEEKEND_DATA[region] || [6, 0]`; `parseDateTime` accepts a date with no time, midnight). Tailwind `--breakpoint-sm: 40rem` (640 px; no override in the kit's styles). Uses: kitchen/inputs.ista, requests-list.ista, settings-view.ista.

Code:
- Value is `String`: `YYYY-MM-DD` (Date), `YYYY-MM-DDTHH:mm` (DateTime, granularity minute), `start/end` (Range); `''` for none. Range hands on only when both ends are valid (a cleared range is `''`).
- react-aria DateField segments in the reader's locale order, placeholder segments in ink-3; calendar button ("Open the calendar", Calendar icon) at the box's end. Range: two segment groups with an en dash, `flex-wrap`.
- `pickedOf`: no date → `''`; year < 1000 → no value (held until blur); else the ISO clamped by `min`/`max` compared by day; `noWeekends` and weekend of the reader's locale (`isWeekend(day, locale)`) → no value. `min`/`max` parsed as a day (`parseDate(first 10 chars)`), so a time in them is ignored. They also set the calendar's min/max (disabled days, ink-4). `noWeekends` also sets `isDateUnavailable` (ink-4, line-through).
- Calendar: month heading with previous/next ghost small icon buttons (flipped in RTL), weekday initials, today = ring, selected = ink fill, range middle = muted fill. Popup: `Overlay` placement `bottom start`, Dialog `w-71` (284 px), `max-w-full`; below 640 px (`max-sm`) a fixed bottom sheet, full width, max-height 70dvh. Offset 6, flips near the window's bottom (react-aria popover default).
- Footer for non-range modes: ghost small "Today" button (`echo.type(isoOf(today))`): in DateTime this is `YYYY-MM-DD`, parsed as 00:00, so it hands on `…T00:00`. Not drawn when `fixed(props)` (disabled/readOnly).
- Box height 40 px (44 compact), as every control box.
- Unconfirmed (left out): whether the calendar button works when readOnly; Persian (Solar Hijri) calendar behaviour; whether picking a day in DateTime keeps a typed time.

Design: "Dates, date-times and ranges. Typing works as well as picking. Uses the user's calendar: Gregorian, or Solar Hijri for Persian." Props: `mode` ('date'|'datetime'|'range'), `min · max` (`date | "today"`; "Days outside are disabled"), `disabledDays` ('weekends' | fn), `presets` ('auto'|none; range only: Last 7 days, This month…). "Responsive. Compact: the calendar opens as a bottom sheet at full width." Range example shows a calendar with `Today` and `Apply` buttons.

Mismatches:
- Design `min`/`max` accept `"today"`; code takes ISO day text only.
- Design `disabledDays` ('weekends' | predicate); code `noWeekends: Bool` only.
- Design `presets` for ranges, and an `Apply` button; code has neither (a range is written once both ends are picked; no footer).
- Design: sheet at "compact"; code: the sheet follows the window (under 640 px), not the box's size class.
- Design: Solar Hijri calendar; code relies on react-aria's locale calendar (unconfirmed what it shows, and what it writes).
- Design: `today` button only shown in the range example; code shows Today for Date and DateTime and none for Range.

## Checkbox

Sources: `checkbox.tsx`, `checkbox.schema.ts`, `field/field.tsx` (`LabelledControl`), `field/choice-row.tsx`, `values/option/option.tsx` (`OptionLabel`), `field/control.ts` (`markClass`), `styles/kit.css` (`mark`: 18 px, border 1.5, radius 5, ink fill + white tick; disabled 45 %).

Code: native checkbox in a `label` row (`w-fit`, items-start, gap 2.5), label 14 px ink-1, `description` under it at 12.5 px ink-2. Edit = `event.target.checked`. Help/error line under the row. Required mark never drawn. Error: message only. Disabled and readOnly: native disabled (box 45 %, cursor not-allowed). No indeterminate state.

Design: "a single yes/no that is saved with the form, such as agreeing to terms." Props `label` ("Says what checking means"), `description`, `checked · onChange`. Example "Required for requests above 2,500 USD" as help. Switch section: "Inside a Form that saves on submit, use Checkbox instead."

Mismatches: design "saved with the form": kit saves nothing (the state holds the value). Required mark (above).

## Switch

Sources: `switch.tsx`, `switch.schema.ts`, `LabelledControl`.

Code: `<button role=switch aria-checked>` in the same labelled row; track `h-5.5 w-9.5` (22 × 38 px), `p-0.5`, knob 18 px, `translate-x-4` (reversed in RTL), `transition-transform` removed under reduced motion; on = ink-1 fill, off = hairline-strong; disabled 45 %. Click = `edit(!value)`. Shows the drawn value (no optimistic state). Label click toggles (button is labelable). Same `description`, help, error, required behaviour as Checkbox.

Design: "Turns a setting on or off right away, without a Save button. Inside a Form that saves on submit, use Checkbox instead." Props: `label`, `description`, `checked · onChange` ("onChange may return a promise; the switch waits for it"), `disabled`. Example "Weekly summary / Every Monday at 09:00".

Mismatches: design "the switch waits for the promise": code draws only the state's drawn value, no waiting state is visible (unconfirmed what happens in between). Design lists only label/description/checked/disabled; code also takes help, error, required, readOnly, span.

## Form

Sources: `form.tsx`, `form.schema.ts`, `form.test.tsx`, `layout/grid/columns.tsx`, `kit/steps.ts`, `actions/actions-row.tsx`, `actions/actions/actions.schema.ts` (`OVERFLOW = 3`), `feedback/alert/alert.tsx` (`AlertFrame`), `layout/section/section.tsx`, `kit/styling/size-class.ts`. Uses: kitchen/inputs.ista, showcase purchase/review.ista, reason.ista, settings-view.ista.

Code:
- A `div`, not an HTML form: no submit, Enter does nothing. Column gap 16 px (`gap-4`) between errors, fields, actions.
- `errors`: empty → nothing. Otherwise a Danger `AlertFrame` (role alert), title `1 thing needs attention` / `N things need attention`, a bulleted list of messages. Not linked to fields; counts only `errors`.
- `Columns` `most=2`, `columns` clamped to 1…2 (`stepOf`): `grid-cols-1 @regular:grid-cols-2`, i.e. two columns from 520 px of the nearest `@container` (page body, Section, Card, Dialog, Grid cell), stays 2 at wide. A child spans the row when its `span` is Full or it is a Section or Separator.
- `actions`: `ActionsRow` with defaults: end-justified, flex row from 520 px, `flex-col-reverse` stacked full width below it (primary, last in reading order, on top); non-primary buttons past 3 fold into a More popover, primary never counted or folded.
- `actions` is a `nested()` slot: `actions: button(...)`, a list, or an `actions {…}` component all compile (examples use all three).

Design: "Wraps fields, lays them out, validates them and submits them." Props `columns` (1|2; "At most 2: forms are read top to bottom. Wide fields take span="full""), `value` (record; fields bind by name), `onSubmit` (promise → submit Button shows loading), `actions` ("Placed after the fields, aligned to the end"), `validate` ('submit'|'blur'), `children` ("A Section inside a Form titles a group of fields"). Responsive: two columns only when the form is at least regular width. After a failed submit, an error summary appears on top and links to each field. Rule: fields never side by side other than columns; don't put a Form inside a Table. Example summary: "2 fields need attention".

Mismatches:
- Design: Form validates and submits; `value`, `onSubmit`, `validate`; code: none of them (kit-design.md §1: the kit validates and submits nothing).
- Design: fields bind by name to a record; code: each field binds its own state (`settings.bind("name")`).
- Design: summary "N fields need attention", links to each field; code: "N things need attention", lists only `errors`, no links.
- Design: submit Button shows loading while the promise runs; code: none.
- Design: Section titles a group (matches: code gives Section the whole row).
- Design shows `Compact · 360 → 1 column`; code collapses under 520 px, same.
