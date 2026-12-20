---
description: Raw findings behind the help text of the values kit (Align, Icon, Justify, Size, Span, Tone, PersonId) and the screen/toast kit types (Input, Covering, Output, ToastDuration, showToast): what the code does, what the design says, mismatches
status: active
last_updated: 2026-12-20
---

# values-kit research

Paths are under `examples/hosted-app/` unless absolute. Design = `/private/tmp/claude-501/s/178738214624/scratchpad/kit/Kit*.txt`.

## Align
Code (`uikit/values/align/align.ts`, `layout/children.ts`, `layout/row|stack`, `content/text/text.tsx`, `records/table/table.tsx`, `table-row.tsx`, `actions/menu/menu.tsx`):
- Readers: Stack (default Stretch), Row (Center), Text (Start), Table column (Start), Menu (End).
- Stack/Row: `crossAligns` map to `items-start|center|end|stretch|baseline`, all five, both containers. Row is a flex row (cross = vertical: Start = top); Stack a flex column (cross = horizontal, follows direction).
- Text: Start left unset (follows its box); others `text-center|end|justify`; Baseline = `text-start`. Table: `cellAlign` = same table, End adds `tabular-nums`; applied to heads and cells. Compact cards: cells also carry `@max-regular:text-end` (primary `text-start`), whose precedence over the column's class was not verified, so left out of the doc.
- Menu: `align === 'Start' ? 'bottom start' : 'bottom end'`: Center/Stretch/Baseline/End all open from the trigger's end.
- Button has `w-fit`, so Stretch in a Stack doesn't widen it (button.tsx `buttonClass`).
- Baseline in a Stack: not verified (CSS fallback), left out.
Design: Stack `stretch|start|center`; Row `center|start|baseline`; Text `start|center|end` ("center only inside EmptyState-like layouts"); Table column `start|end` (end for numbers, adds tabular figures); Menu `start|end`. Start/end follow reading direction (Kit1 Rule 5, "left, right: use start and end; RTL mirrors them").
Mismatches: code offers all five everywhere; design restricts each component to 2-3. Text `Stretch` (justified) and Baseline have no design counterpart.

## Justify
Code (`values/justify/justify.ts`, `layout/row/row.tsx`, `actions/actions-row.tsx`): Row uses `justifies` (plain `justify-start|end|between`, so Between spreads all children evenly). Actions uses `justifiesFromRegular` (`@regular:` only; Between = `justify-between` + first child `me-auto`: first at start, rest together at end). Compact (<520 px): actions stack full width, so Justify has no effect.
Design: Row `start|end|between` ("start and end follow reading direction"; example 2 children); Actions `align` 'end'|'start'|'between' ("between pushes the first button to the start (e.g. Delete ... Cancel, Save)").
Mismatches: design's Actions prop is named `align`, code's `justify`. The old schema banner said Between = "first at the start" for both; in a Row with 3+ children Between is an even spread.

## Size
Code:
- gap (`layout/children.ts` `gaps`): Sm 8, Md 16, Lg 24 for Row, Stack, Grid (defaults Sm, Md, Md).
- Button / IconButton (`actions/button/button.tsx`): Sm `h-8` (@max-regular `h-10`), Md `h-10` (`h-11`), Lg `h-12` (no compact change); icon button squares the same.
- Text (`content/text/text.tsx`): Sm = `text-row` 13.5 px (`styles/theme.css`), anything else = `text-body` 15 px (`styles/kit.css`): Lg == Md.
- Avatar: 24 / 32 / 44 px. Spinner ring: 14 / 20 / 28 px. Dialog (`overlays/dialog-frame.tsx`): `sm:max-w-100|140|200` = 400 / 560 / 800 px; below `sm` (640 px window) a full-screen sheet. Covering.size feeds the same frame (`platform/web/view-drawing.tsx`).
- Compact = container under 520 px (`styles/kit.css` `--container-regular`).
Design: Row gap `sm|md`, Stack `sm|md|lg`, Grid `md|lg`; Button/IconButton `md|sm`; Text `md|sm`; Spinner `sm|md` (14/20); Avatar `sm|md|lg` (24/32/44); Dialog `sm|md|lg` (400/560/800); control height 40, sm 32, compact 44 / 40.
Mismatches: code accepts every step for every component (Row/Grid/Stack gaps, Lg on Button, IconButton, Text, Spinner), design restricts. Text Lg renders as Md.

## Span
Code (`layout/grid/columns.tsx`): a child takes the whole row (`col-span-full`) when its node's `span._type === 'Full'`, or it is a Section/Separator. Used by Grid, Form (max 2 cols), DescriptionList (max 3). Only `field()` inputs (`inputs/field/field.schema.ts`) and `descriptionItem` have a `span` prop. One column when compact, so Full is moot there.
Design: prop `span='full'`, "Read by a parent Grid or Form: the child takes the whole row. The only layout prop a child ever has."
Mismatches: design names Grid/Form only; code also DescriptionList and DescriptionItem.

## Tone
Code (`values/tone/tone.ts`, `tone-icons.ts`): per tone text/fill/wash/border tokens (`styles/tokens.css`: success green #0f7b55, warning amber #b07d00, danger red #b42318, info #3b82f6 fill with a pale blue wash #e8eef5). Info's text is `text-ink-2` (no own text colour); Neutral `text-ink-1`, wash `surface-container`.
Readers: Text (text colour; `muted` overrides), Badge (wash + text), Alert (wash, border, title colour, icon), Progress (bar fill), TimelineItem (dot wash/fill). Also Button Danger, Steps, Stat, Field error, uploader use Danger directly.
Icons by tone (`toneIcons`): Neutral Info, Info Info, Success CircleCheck, Warning TriangleAlert, Danger CircleX (lucide's own, not the kit's `Icon` list).
Toast (`platform/web/toasts/toast-list.tsx`, `toasts.ts`): bottom centre, `bottom-4`, `flex-col-reverse` (newest on top), above dialog scrim (`z-60`), `max-w-md` (448 px), full width below 640 px; ink background with canvas text and tone icon (none for Neutral); Danger: danger fill, role alert, close button, never auto-dismissed. Others dismissed after `DURATIONS` Short 4000 / Long 8000 ms. Store is page-side only; nothing in the view's Output, so no replay on reconnect.
Design (Kit1 tones; Kit6 Alert/toast): neutral "No judgement: draft, archived, counts"; info "Something is happening: in review, new, synced"; success "Done and good: approved, paid, valid"; warning "Needs attention soon: due, low stock, partial"; danger "Failed or destructive: rejected, overdue, errors". Alert tones `info|success|warning|danger` (default info, "Icon comes from tone"); toast tones `neutral|success|danger`.
Mismatches: Alert accepts Neutral (design excludes it); toast accepts Info and Warning (design: neutral/success/danger only); design Text `tone` is `default|muted|success|warning|danger` (muted is a tone), code has `muted` boolean and Neutral/Info.

## Icon
Code (`values/icon/icon.tsx`): lucide-react `icons[name]`, `aria-hidden`, default `size-[1.1em]` unless the component passes a class (timeline dot 14 px). 35 names. EmptyState defaults to Inbox. Used by Button, IconButton (required), MenuItem, Badge, ListItem, TimelineItem, EmptyState, Option.
Design (Kit1 "Icons"): home, inbox, folder, file, users, user, chart, settings, bell, search, filter, plus, pen, trash, copy, download, upload, paperclip, link, external, mail, send, cal, clock, check, x, alert, info, lock, eye, refresh, more, menu, chev, chevr, back, arrowup, arrowdown, star, globe; "the set grows in the kit, never in an app".
Mismatches: code lacks home, folder, users, chart, link, send, refresh, menu, back, star, globe; code adds Minus, Phone, CircleCheck, CircleExclamationPoint, TriangleExclamationPoint, ChevronUp, ChevronLeft. Design names differ (pen/Pencil, filter/Funnel, more/Ellipsis, external/ExternalLink, alert -> the two ExclamationPoint icons).

## PersonId
`values/person/person.schema.ts`: `istaType('PersonId', '/lib/contract/people', z.string())`, a foreign type; `istaType` takes no doc, so no help can be written here. Its ista (`ista/contract/people.ista`: `type PersonId = String`) is outside this scope.
Old banner claimed profiles give "name and photo": code draws initials only (`content/avatar/avatar.tsx`, `profiles.ts` gives a name). Banner corrected. Design Avatar: "initials and tooltip come from name", `image` prop (url) not in code.

## Input / Covering / Output (`kit/screen.schema.ts`)
Code (`platform/web/screen.ts`, `view-drawing.tsx`, `ista/appkit/views/view-instance.ista`, `instance.ista`, `uikit/kit/mount.ista`, `component.ista`):
- Opened: sent when a pane shows the view (useEffect on mount and on `listed` change = browser lists views again); view calls `scope.reask()` and `tellParent(Opened)`.
- Dismissed: sent by the dialog's `onClose` (Escape, close button, press outside, per `dialog-frame.tsx`); `here.dismiss()` tells the parent; a modal is then done.
- Event: `edit` sends the value, `press` sends `null`; `node` is the field path from the root (`/children/1/value`), `mount.input` splits it by `/`. Nothing taking it: `Refused(why)` -> `refused(why)` = `toast(why, Tone.Danger)`; bind not editable: "This value is shown, not edited"; value not fitting: "The value doesn't fit the input".
- Output: sent by `flush()` at the end of each loop turn and after an act: `drawing` = `mounted.drawing()` (root tree as JSON, `_type` + props, nested as arrays), `covered` = `here.covering()`: none until the modal child has started; one modal at a time (`covered()`).
- Covering: `view` = the modal child's name; the renderer draws it in `DialogFrame` (actions `[]`, so the modal's own view draws its actions), `title`, `description` (null: no line), `size` (Size -> width).
Design: nothing (platform internals).

## ToastDuration / showToast
Code: Short 4000 ms, Long 8000 ms (`toasts.ts` `DURATIONS`); Danger ignores it. `toast(message, tone = Neutral, duration = Short)` in `kit/toast.ista` wraps the extern; the browser host binds it (`connect.ts` -> `connectBrowser({externs})`); views call it from `ista` code (examples in `ista/kitchen/feedback.ista`, `showcase/*`); appkit raises a Danger toast for refused input.
Design (Kit6 toast()): `message` (past tense, "Request approved"), `tone` neutral|success|danger (danger stays until closed), `action` {label, onClick} (usually Undo), `duration` short|long (4 or 8 s); bottom centre, full width at the bottom in compact, several stack, newest on top.
Mismatches: no `action`/Undo in code; tones (see Tone). Design "full width in compact" vs code full width under 640 px window (it sits on the page, not in a size-class box).
