---
description: Raw findings for the choices-files docs group (radioGroup, checkboxGroup, segmentedControl, singleSelect, multiSelect, fileUpload, multiFileUpload, Option, OptionGroup, ChoiceLayout, UploadVariant): what the code does, what the design says, mismatches
status: active
last_updated: 2026-12-20
---

# choices-files research

Paths are under `examples/hosted-app/uikit/` unless absolute. Design = `Kit4-Inputs.dc.html` / `.txt` in `/private/tmp/claude-501/s/178738214624/scratchpad/kit/` ("Choices", "Dates and files" sections; Kit1/5/6/7 only mention these generically). Uses: `examples/hosted-app/ista/kitchen/choices.ista`, `showcase/purchase/review.ista`, `showcase/onboarding/onboarding.ista`, `showcase/settings/settings-view.ista`.

## Shared field frame (all but SegmentedControl)

- Code (`inputs/field/field.tsx`, `field.schema.ts`, `control.ts`): label above (`<label>`), red `*` after it when `required` (draws only; "the kit decides nothing about validity"); help line below, replaced by `error` (danger tone, alert icon); no line when neither. `fixed(frame)` = disabled || readOnly: every control here treats both alike for behaviour. `span` read by `layout/grid/columns.tsx`: `Span.Full` takes the whole row of a Grid/Form (Form max 2 columns).
- Control box (selects only, `control.ts`): min-h 40 px, 44 px under 520 px (`@max-regular`); `data-invalid` danger border + ring; `data-disabled` panel bg + ink-2 text; `data-readonly` (only when not disabled) transparent border + panel bg. Text 14 px, 16 px on touch.
- Marks (`styles/kit.css` `mark`): 18 px; `:disabled` opacity 0.45 (so radio/checkbox disabled and readOnly look identical).
- Size classes (`styles/kit.css`): `@regular` from 520 px, `@wide` from 840; compact below. Overlay sheet uses window `max-sm` (Tailwind default 40rem = 640 px; no `--breakpoint-*` override anywhere in the app).
- Design: field props table: required "red mark"; disabled "Can't change, not sent"; readOnly "Can't change, still sent. For review steps."; span 'full'.

## RadioGroup (`inputs/choices/radio-group/`, `field-group.tsx`)

- Code: fieldset (`aria-label` = label, `aria-describedby` note, `aria-invalid` when error); each option a `ChoiceRow`: radio mark + `OptionLabel` (icon, label, count badge, description under label). Pick = `value.edit(option.value)`; `sameValue` (JSON identity) decides checked. A radio can't be unchecked, so a person can't go back to none.
- Layout: `Stacked` = `flex flex-col gap-2.5`. `Auto` = `Fit`: row (`flex flex-wrap gap-x-5 gap-y-2.5`) while the measured sum of choice widths + gaps ≤ the fieldset's width (ResizeObserver), else a column. Auto is forced to the stacked column if ANY option has a description (`radio-group.tsx`). Disabled/readOnly: `input disabled`.
- Design: "One choice from 2–6 options, all visible. Best when options need a short description"; prop `orientation 'auto'|'vertical'`; "auto: side by side when the labels fit, stacked otherwise"; example with descriptions shown stacked. Also "Up to 5 options that all fit? Use RadioGroup or SegmentedControl".
- Mismatches: design `orientation` vs code `layout` (`ChoiceLayout.Auto`/`Stacked`); design says nothing of the description-forces-stack rule (its example just shows descriptions stacked); 2–6 is guidance only, nothing enforced; design options are `{value,label,description?}`, code also shows icon and count.

## CheckboxGroup (`checkbox-group/`)

- Code: same `FieldGroup` with `kind=checkbox`; `className: grid gap-2.5` + `@regular:grid-cols-2` when `columns >= 2n` (so 3+ counts as 2; ≤1 stays one column). Grid fills row by row. Checked = `value.some(sameValue)`; change = `toggled(list, item, checked)`: other copies removed, then appended at end when on, so order = order checked. No native `required` on checkboxes (only radios get `required`).
- Design: "Group.columns 1 | 2, default 1; 2 for long lists; 1 in compact"; "field props on the group, not on each box"; "several independent picks from a visible list".
- Mismatches: none beyond design's string[] vs generic V.

## SegmentedControl (`segmented-control/`)

- Code: react-aria `ToggleButtonGroup` (role radiogroup for single selection, arrow keys via `useToolbar`; verified in node_modules `react-aria/dist/private/button/useToggleButtonGroup.mjs`), `disallowEmptySelection`, `selectedKeys=[valueKey(value)]`. `value` is `bind(choiceValue())`, not nullable → always one picked. Segment: h-8 (32 px), px-3.5, nowrap, `OptionLabel described={false}` so icon + label + count, no description; selected = elevated bg, semibold, ring + shadow; disabled = opacity 45% on each segment, group `isDisabled`. Container: `w-full` + children `flex-1` in compact; `@regular:w-fit` + `flex-none` from 520 px. Label: `aria-label` always; visible `<span>` (labelClass) only when `showLabel`. No help/error/required/span/readOnly. `text` fallback `inputLine` with `error: null`.
- Design: "Switches between 2–5 short, equal options: a view, a period, a mode. Changes what is shown at once"; options `{value,label,icon?}` "2 to 5. Labels of one or two words"; `label` "Optional visible label; always used for screen readers"; "Responsive. Natural width; full width in compact."
- Mismatches: design options lack `count` (code shows it); 2–5 / one-or-two-word limits are guidance, not enforced.

## SingleSelect / MultiSelect (`select/`, `list-props.ts`, `list-picker.tsx`)

- Code, common (`ListPicker`): in field frame, one box (`controlFrame`; multi adds `flex-wrap py-0.5 ps-1.5`) holding tags (multi), then either `Listed` (react-aria Select; a button showing the picked label(s) truncated + chevron) or `Searched` (ComboBox; text input + chevron button). Searchable = `search !== null || creatable || (searchable ?? allOptions.length > 8)`, allOptions = `options` + all `groups`' options; so `searchable: false` can't beat `search`/`creatable`.
- List (`Overlay`, `placement bottom start`, `triggerRef=box` so as wide as the box; below `sm` (640 px window) a bottom sheet, `max-h-70dvh`, roomier rows): `Items` = options, then each group as a `ListBoxSection` with a header (mono micro uppercase, `groupTitleClass`), then the create item. Each item `OptionLabel` (icon, label with bold match, count, description) + check icon when selected. Empty → `No options` (also while loading).
- Prompt (`promptOf`): `loading` → `Loading…`; multi with ≥1 picked → `Add…`; else `placeholder`. In `Listed` the prompt replaces the picked label while loading (`list.loading || multiple || none picked`); in `Searched` it is the input placeholder (the input shows the picked label itself, so Loading… only shows when empty). Multi `Listed` never shows labels in the button (tags do).
- Picking: single Select closes on pick (`useSelectState`: `shouldCloseOnSelect` defaults to single, `disallowEmptySelection` for single, verified in node_modules `react-stately/dist/private/select/useSelectState.mjs`); a single ComboBox with controlled `inputValue` and `value` never clears selection when the text is cleared (`useComboBoxState.mjs` line ~210) and `onBlur` resets typed text → a person can't clear a single value; state may be `none`. Multi: `picking` maps all selected keys to values (append order as selected); tag remove filters; remove buttons hidden when `fixed`.
- Search: react-aria `useFilter({sensitivity:'base'}).contains` (case/accent-blind, anywhere in label); `Marked` bolds first match; Enter with no highlighted item takes first filter match (or create item). `menuTrigger="focus"`. With `search` bound: `defaultFilter` is always-true, `onInputChange` → `search.edit`; list shows `options` as given. Blur drops typed text.
- Creatable: item `Add "text"` when `creatable && text !== '' && !options.some(label === text)` (exact, case-sensitive; checks `options`+groups); picks the typed text as the value; only `String` V works (list-props banner: other V's state refuses text). A value no option has shows as `choiceText` (string as is, else JSON) in box/tag.
- Disabled/readOnly: `isDisabled={fixed}` on Select and ComboBox (so can't open), ComboBox also `isReadOnly={readOnly}`; box states as above; tags lose ✕.
- Select box/tag show label text only (no icon/count/description).
- Defaults: `options []`, `groups []`, `searchable none`, `search none`, `creatable false`, `placeholder Choose…`, `loading false`. Uses: onboarding `multiSelect("Their emails", …, creatable: true, placeholder: …)` with no options at all; review.ista `multiSelect` people.
- Design: "Pick from a list. One component covers short lists, long searchable lists, server lookups and multiple picks"; `searchable` "On automatically past 8 options"; `loadOptions(query)` "Server lookup as you type. Implies searchable"; `creatable` "Offers 'Add …' for a value not in the list"; `multiple` "Picked values show as removable tags"; placeholder 'Choose…'; options `{value,label,description?,icon?}` or groups; "Responsive. Compact: the list opens as a sheet from the bottom with the search box at its top."; "Up to 5 options that all fit? Use RadioGroup or SegmentedControl".
- Mismatches: design one `Select` with `multiple` vs code two components; design `loadOptions` vs code `search` bind + page-filled `options`; design compact sheet "with the search box at its top" vs code: sheet keyed on window under 640 px (not the box's 520 px class), the search input stays in the field's box, not in the sheet; design options lack `count`.

## FileUpload / MultiFileUpload (`inputs/files/`)

- Code (`uploader.tsx`, `files.ts`, `upload-props.ts`): Dropzone variant = react-aria `DropZone` (dashed border, `data-drop-target` darkens border + bg) with upload icon, `Drop a file or browse` (single) / `Drop files or browse` (multi), browse = `FileTrigger` button styled as a link; below it `limitsOf` text (`PDF or image · up to 10 MB each`, ` each` only for multi); Button variant = Secondary Sm button with paperclip `Attach file` + `No file yet` while nothing attached and nothing uploading; NO limits text, no drop target. Limits text is only built into the Dropzone.
- Flow: `useTake`: for each pick, `why(file)`: not in `accept` → `not an allowed type`; `size > maxSize` → `over X`; refused names shown in danger tone under the zone as `Not taken: name (why), …` until the next pick (replaced at every pick). Taken: single → `slice(0,1)` (first allowed only, rest silently dropped); upload each via `Files` context store (`files.upload`), `uploading` rows with `SpinnerRing`; then `edit(multiple ? [...latest, ...stored] : stored)`; picks queued (`queue`), each reads latest value after the previous settled. Single uses `asList`: edit keeps last value, `[]` → `null`, so remove → `none`, another pick replaces.
- Rows: uploading rows first (spinner, name), then attached (File icon, name via `files.describe`, `sizeOf` size, remove ✕ `Remove <name>`); remove hidden when `fixed`; browse + drop disabled when `fixed`. `sizeOf`: GB/MB/KB of 1024, one decimal, else `N B`.
- `accept` entries: extension with/without dot, kind (`image audio video text font` → `kind/*`), or MIME; empty = any; browser file dialog filtered by them too (`acceptedFileTypes`); name shown: extension uppercased, kind/MIME as written; `a, b or c`.
- `fakeFiles` (default `Files` context): string = `fake-file:<random>:<size>:<encoded name>`; nothing stored; `describe` reads size/name back; an unknown string shows as its own text and `0 B`.
- Design: "Attach files: drag them onto the zone or browse. Each file shows progress, then a row with its name and size."; `accept` string[] "e.g. ["pdf","image"]. Shown under the zone"; `maxSize` string "e.g. '10 MB'"; `multiple` boolean; `variant 'dropzone'|'button'` "button for tight spots such as table cells"; example `PDF or image · up to 10 MB each`, `Attach file` / `No file yet`.
- Mismatches: design `multiple` prop vs two components; design `maxSize` string ("10 MB") vs code `Int` bytes; design "shows progress" vs code a spinner row only; design says `accept` is "shown under the zone", code prints it only for the Dropzone variant, not Button; design says nothing of refused files' list, single-file replace or first-file-only on drop; design readOnly "still sent" vs code: disabled and readOnly behave identically.

## Option / OptionGroup (`values/option/`)

- Code: `Option{value: V, label, description?, icon?, count?}`; `OptionGroup{group, options}`. `OptionLabel` draws icon (1.1em), label + count badge (rounded-full, tabular), description (text-control, ink-2) under it when `described` (default true). `described={false}` for SegmentedControl, Tabs, Steps; radio/checkbox rows and select items show it. Select box text and tags use `label` only. Value identity = JSON (`valueKey`/`sameValue`); `OptionGroup.group` header uses `groupTitleClass` (mono, micro, uppercase, tracking). Consumers: radioGroup, checkboxGroup, segmentedControl, singleSelect, multiSelect, tabs (`tabs`), steps.
- Design: Select/RadioGroup/CheckboxGroup options `{value,label,description?}` (+`icon?` for Select/Segmented); `{group, options}` for groups; no `count` anywhere in Kit4.
- Mismatches: `count` is code-only; RadioGroup rows in code also show icons.

## Banners

- Schemas in scope reduced to one-liners; `single-select.schema.ts` keeps the two-components reason (`select` is ista's keyword); `file-upload.schema.ts` keeps the two-components reason; `option.schema.ts` keeps kit-design.md §1.
- Also edited (non-schema, same group): `inputs/files/upload-props.ts` (doc for `UploadVariant`, which is declared here; prop prose lived in the old banner doc) and `inputs/choices/select/list-props.ts` (banner prose on search/creatable now in the docs; kept the creatable `String`-only reason).

## Shared prop lines

Per the lead: every `field()` component spreads `fieldDoc` (`inputs/field/field.schema.ts`) into `doc.props` and overrides only where the control differs: `value` (none-while-nothing-picked, order of picks), `label` for the two groups, `disabled`/`readOnly` for groups, selects and uploads (the shared lines describe text boxes and checkbox/switch; a select box greys, an upload dims nothing), `error` for selects (box gets the red border and ring, as the shared line says only for text, number and date boxes).
