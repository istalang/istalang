---
description: Visual and behavioural mismatches between the kit's drawn components and the design artifact (Kit4-Inputs, Kit6-Feedback), found on the Inputs, Choices and uploads, Navigation and Feedback and overlays kitchen pages at 1280, 768 and 375 px.
status: active
last_updated: 2026-12-20
---

# Visual issues, QA-b (Inputs, Choices and uploads, Navigation, Feedback and overlays)

Method: the dev server at :4102 driven by playwright-core (no chrome-devtools MCP was available to this run), viewports 1280x768, 768x768, 375x800. The design is `Kit4-Inputs.dc.html` and `Kit6-Feedback.dc.html`, rendered locally and sliced; CSS quotes are from the stylesheet every Kit page embeds. Accepted departures (colours, fonts, radii from tokens, lucide icons, no validation, AppShell) are not listed unless a non-colour property differs. "Known" marks the five the human reported, each confirmed here.

Screenshot dir: `S` = `/private/tmp/claude-501/s/178738214624/scratchpad/qa-b/shots/`. Design slices: `S`d-Kit4-Inputs-00..06.png, `S`d-Kit6-Feedback-00..04.png.

Widths: the shelf body is 920 px at 1280, 440 px at 768 (sidebar 232 + paddings), 311 px at 375.

## Cross-cutting

- Field frame, all inputs, 1280/768/375: the label is 11.5 px / weight 500 in a blue-grey ink; the design label is Inter 600 13.5/1.3 Midnight (`.uk-lbl`). The label reads as a caption, not a label. S`inputs-1280-00-TextInput.png` vs S`d-Kit4-Inputs-00.png`.
- Field frame, all inputs: help and error text is 11.5 px in a neutral grey (`text-ink-3`); the design help is 12.5/1.45 in Prussian (`.uk-help`). The gap label to control is 6 px (design 7). S`inputs-1280-00-TextInput.png`.
- Field frame, all inputs: every field draws an empty 17 px help line when it has no help (`<span id=…-note>` is always rendered), so a field without help has about 23 px of dead space under its control and rows look unevenly spaced (Email next to Name). The design draws nothing. S`inputs-1280-00-TextInput.png`.
- Controls, 1280/768: input height is 38.25 px with 13.5 px text; design is 40 px with 14 px (`.uk-in`). At 375 the height is 42.9 px with 16 px text (design 44 px, 14 px). Same height drift on Select triggers (38.25) and TextArea. S`inputs-375-00-TextInput.png`.
- Field focus, 1280/768/375: the focused border is the ink at 30 % alpha (`rgba(0,15,38,.3)`), reading as light grey, with the amber ring; the design focus border is solid Midnight plus the ring (`.uk-in.foc`). Measured on TextInput and TextArea. S`inp-int-text-1280.png`.
- Field error, 1280: the Email error shows a red border and red text only. The design adds a 3 px red ring and an alert icon before the message (`.uk-in.err`, `.uk-err` with icon, Kit4 "Error" state). S`inp-int-text-1280.png`, S`d-Kit4-Inputs-00.png`.
- Disabled input, all widths (Known): the border is transparent and the fill Mist, so it looks identical to Read only; the design draws a 1 px line border on a Mist fill (Kit4 "Disabled", `.uk-in.dis`). Measured `border-top-color: rgba(0,0,0,0)`. S`inputs-1280-00-TextInput.png`, S`d-Kit4-Inputs-00.png`.
- Button variants seen on these pages, all widths: Cancel (Form), Review (Alert action), Cancel (confirm dialog), Back/Next are filled dark blue, so the secondary reads as the strongest control; the design's secondary is white with a Line border (`.uk-btn.s`) and an Alert action is "size sm, secondary or ghost". Danger (Confirm, Delete) is a white button with a red outline and red text; the design danger is a solid red fill with white text (`.uk-btn.d`). Primary and danger swap visual weight in the confirm dialog (Cancel heavier than Delete). S`inputs-1280-05-Form.png`, S`fb-1280-confirm.png`, S`feedback-1280-00-Alert.png`, S`d-Kit6-Feedback-03.png`.
- Close and dismiss buttons (Alert dismiss, Dialog close, file-row remove, search clear, toast close), all widths: drawn as a 32 px bordered square button; the design draws a bare "×" icon with no border. S`feedback-1280-00-Alert.png`, S`fb-1280-dialog.png`, S`d-Kit6-Feedback-03.png`.
- Lone buttons in a Section, 1280/768/375: a button that is the only child of a shelf ("Open the dialog") stretches to the whole shelf width (920 px). The design never stretches a button except in compact Actions. Same cause as SegmentedControl stretching (an `inline-grid` or button inside a `flex-col` parent is blockified and stretched, so `@regular:inline-grid @regular:w-auto` has no effect: measured `display: grid; width: 920px` with the rule matched). S`fb-1280-dialog.png`, S`choices-1280-02-SegmentedControl.png`.
- Size classes, 768: the page body is 440 px wide, so every container reads "compact" at a 768 tablet width (one column Inputs, Steps as "Step 2 of 4", Pagination as Previous/Next); the design treats 520–839 as regular and shows two columns there. S`navigation-768-full.png`, S`inputs-768-00-TextInput.png`.
- Size classes, 1280 (Known: never "wide"): the body is 920 px, yet CheckboxGroup `columns: 3` draws 2 columns (Medium ends mid-page, Large wraps), so `@wide:` rules never apply. S`choices-1280-01-CheckboxGroup.png`.
- Page padding, 1280/375: main has 32 (16 at 375) and the Page adds 32 (16) again, so content sits 64 px (32 px) in from the frame; the design Page padding is 32 / 24 / 16 once. S`inputs-375-full.png`. (Probably the platform frame; reported because it narrows every container.)
- Page headings, 1280/375: the Page title is 28 px at 1280 and 20 px at 375, section titles 16 px; the design is Heading 1 32 px (26 compact) and Heading 2 21 px (19 compact). S`inputs-1280-full.png`.

## Inputs

- TextInput maxLength, 1280: with `maxLength: 20` and 17 characters typed the help stays "Up to 20 characters" and no counter shows; the design shows "48 / 60" at the end of the help line from 80 % (Kit4 TextInput). S`inp-int-text-1280.png`.
- TextInput search, 1280/768/375: the magnifier sits outside the bordered box, left of it, so the Search input is narrower and its left edge is out of line with the other fields; the design draws the icon inside the box (`.uk-in` with icon). S`inputs-1280-00-TextInput.png`, S`d-Kit4-Inputs-02.png`.
- TextInput search clear, 1280: once text is typed a separate bordered square "×" button appears to the right of the box (box shrinks); the design shows a plain × inside the box at its end. S`inp-int-text-1280.png`.
- TextInput Read only, 1280: matches (Mist, no border). Disabled has no value shown (kitchen) and no "why" help (kitchen).
- TextArea, 1280: no counter at 170/200 characters (design "98 / 500"). S`inp-int-ta-1280.png`, S`d-Kit4-Inputs-02.png`.
- TextArea, 1280/768/375: fixed height (99 px for `rows: 4`, 563 px of content scrolls inside); the design "grows with its content up to twice its starting height, then scrolls". A browser resize grip also shows bottom-right; the design has none. S`inp-int-ta-1280.png`.
- TextArea focus, 1280: border stays light grey (see cross-cutting focus); the text echo "Value: xxxx…" of an unbroken string runs past the shelf edge. S`inp-int-ta-1280.png`.
- NumberInput currency, 1280/375: "EUR" is drawn outside the box, to the right, as a big grey word, shrinking the input and breaking the two-column alignment with Count; the design has the unit or currency inside the box at its end (`.uk-in .u`, "USD ▾", "kg", "%"). S`inputs-1280-02-NumberInput.png`, S`d-Kit4-Inputs-02.png`.
- NumberInput format, 1280: `Price` shows `1200`, and `1234567` after blur stays `1234567`; the design "formats on blur in the user's locale" (`1,599.00`). S`inp-int-num-1280.png`.
- NumberInput native spinner, 1280: hovering Count shows Chrome's native up/down spinner; the design has none unless `stepper` (then − / + buttons joined to the box). S`num-hover.png`, S`d-Kit4-Inputs-02.png`. The kitchen page never shows `stepper`, `unit` or percent, so those drawings are unchecked (the stepper and suffix code also draws them outside the box).
- DatePicker, all widths: the control is the browser's native `<input type=date>` / `datetime-local` (`mm/dd/yyyy`, browser calendar glyph and popup); the design is a custom field ("28 Nov 2026", calendar icon) with its own calendar popover (month nav, Mo–Su grid, Today, Apply, range highlight, presets). S`inputs-1280-03-DatePicker.png`, S`d-Kit4-Inputs-05.png`, S`d-Kit4-Inputs-06.png`.
- DatePicker range, 1280/768: `mode: Range` with `span: Full` draws two separate small inputs "Trip from" and "Trip to" (147 px each) on the left of a full-width row; the design is one field "18 – 22 Nov 2026" that takes the row. S`inputs-1280-03-DatePicker.png`, S`d-Kit4-Inputs-06.png`.
- DatePicker range, 375: the two inputs sit side by side and "Trip to" runs past the viewport (clipped at the right edge, calendar icon gone); the page gets a 3 px horizontal scroll (`scrollWidth` 378 vs 375). The pair should stack in a 311 px body. S`inputs-375-03-DatePicker.png`.
- DatePicker noWeekends, 1280: typing `2026-12-26` (a Saturday) leaves the Saturday in the box while the bound state stays empty (echo "Value:" blank); no error, no disabled-day marking. A Monday is taken. The shown value and the state disagree silently. S`date-1280.png`.
- Checkbox / Switch / Radio / CheckboxGroup, all widths: native browser checkbox and radio at 16 px with the browser focus ring (blue, on keyboard focus); the design draws custom 18 px boxes (radius 5, Midnight fill with a check; radio with a 5.5 px Midnight ring) and the kit amber focus. S`inp2-chk-1280.png`, S`choices-1280-00-RadioGroup.png`, S`d-Kit4-Inputs-04.png`.
- Switch, 1280: track 36x20 with a 14 px knob; design is 38x22 with an 18 px knob; the off track is a light fill with a border, the design is a solid grey (`rgba(0,8,20,.22)`). S`inp2-sw-focus-1280.png`.
- Checkbox description, 1280: "Required to continue" is grey and 11.5 px; design help is Prussian 12.5 px, aligned under the label. S`inputs-1280-04-Checkbox-and-Switch.png`.
- Form errors, 1280/375: `errors:` renders one pink bar with plain text ("Agree to the terms first."), with no icon, no title ("N fields need attention") and no links to the fields; the design summary has an alert icon, a bold title, and a link per field. S`inputs-1280-05-Form.png`, S`d-Kit4-Inputs-01.png`.
- Form actions, 375: stacking is right (primary on top, full width) but Cancel is the filled dark button (see Button variants). S`inputs-375-05-Form.png`.

## Choices and uploads

- SingleSelect / MultiSelect trigger, 1280/768/375: the closed control is a Mist-filled box with a transparent border (looks like a disabled or read-only field); the design is a white box with the 1 px Line border like every input (`.uk-in`). S`choices-1280-03-SingleSelect-and-MultiSelect.png`, S`d-Kit4-Inputs-03.png`.
- Select menu width and offset (Known), 1280/768/375: menu is 186 px wide under a 402 px trigger (440 at 768, 261 at 375), shifted 7 px to the right of the trigger's left edge and 8 px below it; the design menu is exactly the trigger's width. S`sel-1280-city-open.png`, S`sel-1280-team-open.png`, S`sel-375-city-open.png`.
- Select menu stray border (Known), 1280: a hairline bump shows at the menu's top-left corner (an outer bordered box with 1 px, an inner 186 px box, offset 7 px). S`sel-1280-city-open.png`.
- MultiSelect tags, 1280: picked values show as grey chips under the control, outside the box; the trigger keeps showing "Choose…" even with values; the design shows the tags inside the box with a trailing "Add…". S`sel-1280-multi-picked.png`, S`d-Kit4-Inputs-03.png`.
- Select keyboard, 1280: typing "sh" in City filters correctly, but no option is highlighted, so Enter does nothing on a lone match; for the creatable Tags, typing "zzz" and pressing Enter does nothing (only ArrowDown then Enter, or a click, adds). The design highlights the first match (`.uk-mi.on`) and bolds the matched part. S`sel-1280-tags-create.png`, S`sel-1280-tags-created.png`.
- Select, 375: the list opens as the same 186 px dropdown anchored under the trigger; the design compact is a bottom sheet with the search on top. S`sel-375-city-open.png`.
- SegmentedControl (Known), 1280/768: the track spans the full shelf width (920 px) with three equal wide cells; the design is natural width at wide/regular and only stretches in compact. The selected white pill is 300 px wide. S`choices-1280-02-SegmentedControl.png`, S`d-Kit4-Inputs-05.png`.
- SegmentedControl icon, 1280/375: each option's icon is pushed to the cell's left edge while the label is centred, so the icon is detached from its label; the design groups icon and label centred. S`choices-1280-02-SegmentedControl.png`.
- RadioGroup `auto`, 1280/375: a group with a described option (Medium, "Fits most") stays in one row and the description hangs under only that option, so the row is ragged; the design stacks when options have descriptions (Kit4 "Delivery") and keeps the row only for short labels. S`choices-1280-00-RadioGroup.png`, S`d-Kit4-Inputs-04.png`.
- RadioGroup / CheckboxGroup group label, all widths: same 11.5 px caption label as fields (see cross-cutting); the descriptions are grey 11.5 px instead of Prussian 12.5. S`choices-1280-01-CheckboxGroup.png`.
- CheckboxGroup columns, 1280: see "never wide" (2 columns where 3 were asked; the second column starts at 50 % of the shelf, leaving a large gap). S`choices-1280-01-CheckboxGroup.png`.
- FileUpload dropzone, 1280/768/375: white fill with a thin 1 px dashed border and the copy "Drop files here, or" over a filled dark "Browse" button, hint ".pdf, .png"; the design is a Mist fill, 1.5 px dashed border, the line "Drop files or browse" (browse is an underlined link) and a hint like "PDF or image · up to 10 MB each". S`choices-1280-04-FileUpload-and-MultiFileUpload.png`, S`d-Kit4-Inputs-06.png`.
- FileUpload accept (behaviour), 1280: the kitchen passes `[".pdf", ".png"]`; the kit builds the input's accept as `..pdf,..png` (double dot) and then rejects a real `receipt.pdf` with "Not taken: receipt.pdf" (no reason: type or size). The design's `accept` is `["pdf","image"]`; the kit neither tolerates the dotted form nor says why a file was refused. S`files-1280-b.png`.
- MultiFileUpload (button variant) rows, 1280: after attaching, the button stays on top and a full-width list of rows (name, "19.5 KB", bordered × button) is added below the "Attach file" button; "No file yet" is grey 13 px rather than Prussian; there is no uploading/progress state to see (fake store settles at once). S`files-1280-d.png`, S`d-Kit4-Inputs-06.png`.
- Choices at 375, all: no overflow, one column; the only layout mismatches are the Select menus and the ragged RadioGroup above. S`choices-and-uploads-375-full.png`.

## Navigation

- Link, 1280/768/375: no underline at rest (underline only on hover/focus), olive/gold ink at 16 px; the design link is always underlined (`text-decoration: underline; underline-offset: 3px`) at 15 px. The in-app link renders as a `<span>` with no `href` (not a link to assistive tech or middle-click). S`navigation-1280-00-Link.png`, S`nav-1280-link-hover.png`.
- Steps connecting lines (Known), 1280/768: none; steps sit in four equal grid cells spread over the full width (large gaps), the design is a flex row with a 1 px line between steps (full lines after done steps, a lighter one after the current). S`nav-1280-steps0.png`, S`d-Kit6-Feedback-02.png`.
- Steps description, 1280: "All approves" shows under the label of Manager (and keeps showing after it is done); the design shows labels only. The number circles are vertically centred while label text sits higher. S`nav-1280-steps0.png`.
- Steps compact, 375/768: label and "Step 2 of 4" are stacked on two lines; the design puts the current name left and "Step 3 of 4" right on the same line above the bar. The failed variant ("Finance", `failed: true`) does not turn the name or the bar red. S`navigation-375-full.png`, S`d-Kit6-Feedback-02.png`.
- Pagination, 1280: every page number, ellipsis neighbour and the prev/next arrow is a bordered button; the design is ghost numbers with only the current page filled Midnight, radius 8. The ellipsis is "…" in small type with no spacing. S`navigation-1280-full.png`, S`nav-1280-pag-end.png`, S`d-Kit6-Feedback-04.png`.
- Pagination compact, 375: Previous / Next are bordered buttons with arrows spread to the full-width edges around "2 of 8"; the design keeps them in a left-aligned row with plain text between. S`navigation-375-full.png`, S`d-Kit6-Feedback-04.png`.
- Tabs focus, 1280: keyboard focus on a tab shows only two thin amber vertical slivers at its left and right (the ring is clipped by the scroll container). S`nav-1280-tabs.png`.
- Tabs, 1280/375: no count badge support (design `badge?`, Kit6 "Items 3"); at 375 three tabs do not scroll (not testable with the kitchen's three). S`d-Kit6-Feedback-02.png`.
- Breadcrumbs, 1280/375: match the design (compact back link). No finding.

## Feedback and overlays

- Alert text, 1280/768/375: the title is about 12.5 px bold and the body 16 px, so the title is smaller than the body; the design title is 14 px / 600 over a 13.5 px body (`.uk-alert .ttl`, `.bd`). Radius 16 (design 12), padding 16 (design 14/16). S`feedback-1280-00-Alert.png`, S`d-Kit6-Feedback-00.png`.
- Alert action and dismiss, 1280: the action is a filled dark button, the dismiss a bordered square button (see cross-cutting); design: secondary small button, bare close icon. S`feedback-1280-00-Alert.png`.
- Alert, 375: the dismiss button drops under the text, left-aligned; the design moves only the action under the text and keeps close at the top end. S`feedback-375-00-Alert.png`.
- Progress, 1280/375: label is 14 px Prussian in the regular weight; the design label is Inter 500 Midnight 13 px over the bar with the percentage at the end. Indeterminate ("Working"): a third of the bar filled from the left edge and pulsing (opacity) to grey; the design is a Midnight segment offset 30 %–65 % (`.uk-prog.ind>i`). S`feedback-1280-01-Progress-and-Spinner.png`, S`d-Kit6-Feedback-01.png`.
- Spinner, 1280: the label ("Loading") only renders when given; sizes are 14 / 20 / 28 px (design has only sm 14, md 20), ring is a lucide arc. S`feedback-1280-01-Progress-and-Spinner.png`.
- Toast tones, 1280/375: the danger toast is the same Midnight pill with a red icon; the design danger toast is a solid red (`#B42318`) pill with white text and a trailing "Retry". S`fb-1280-toasts.png`, S`d-Kit6-Feedback-01.png`.
- Toast anatomy, 1280/375: neutral and success toasts have no leading icon (check, trash) and `toast()` takes no `action` (Undo / Retry in gold); every toast also gets a "×" the design doesn't have. S`fb-1280-toasts.png`, S`d-Kit6-Feedback-00.png`.
- Toast stacking order and times, 1280: newest on top, short 4 s and long 8 s, danger stays: match. Position bottom centre; 375 full width with 16 px margins: match. S`fb-375-toasts.png`.
- Toast under a dialog, 1280/768: while a dialog is open a toast is dimmed by the scrim (it sits below it); a floating toast is not covered by the page scrim in the design (toasts are the top layer, shadow `.2`). S`fb-1280-dialog.png`.
- Tooltip, 1280: hover and focus both show it, centred above the trigger; radius 6 and padding 6x8 (design 7 and 6x9). S`fb-1280-tip-badge.png`, S`fb-1280-tip-focus.png`.
- Dialog title, 1280/768/375: the title is 15 px Inter 600, the description 13.5 px; the design title is a Heading 2 (Playfair 21 px, 19 compact) with a 13.5 px Prussian description. S`fb-1280-dialog.png`, S`d-Kit6-Feedback-03.png`.
- Dialog size and chrome, 1280: 560 px wide (md), radius 16, padding 24 and the page dimmed: match; shadow is the popover shadow (design `0 24px 60px rgba(0,8,20,.22)`); the close "×" is the bordered square (see cross-cutting). S`fb-1280-dialog.png`.
- Dialog focus, 1280/375: on open focus lands on the dialog container; in the modal "Who are you?" nothing is focused, so typing a name goes nowhere (answer was empty) until the field is clicked; the design's dialog is a focused task (Esc, close, Tab cycling all work and stay inside). S`fb-1280-modal.png`.
- Modal child actions, 1280: the modal's "Done" is a full-width amber bar under the field; the design places dialog actions in a row aligned to the end (`.uk-actions`, not stretched). S`fb-1280-modal.png`.
- Confirm, 375: the confirm opens full screen like a Dialog, but its Cancel/Delete are a right-aligned row at the top under the title, neither stacked full width nor stuck at the bottom as the Dialog's "Close" is (design: actions stack, primary on top, sticky bottom). A 1 px border is also visible round the full-screen sheet edge. S`fb-375-confirm.png`, S`fb-375-dialog.png`.
- Confirm, 1280/768: 398 px wide, centred (sm 400): match; danger style as in cross-cutting. S`fb-1280-confirm.png`.

## Count

68 issues (73 bullets, 5 of them record a match and are not counted).
