---
description: Raw findings behind the help text of iconButton, actions, menu, menuItem, menuGroup, alert, progress, spinner, tooltip and dialog — what the code does, what the design kit says, and where they differ
status: active
last_updated: 2026-12-20
---

# actions-feedback-overlays research

Paths are under `examples/hosted-app/uikit/` unless noted. Design = `/private/tmp/claude-501/s/178738214624/scratchpad/kit/Kit3-Actions.txt` (IconButton, Actions, Menu, Tooltip), `Kit6-Feedback.txt` (Alert, Progress, Spinner, Dialog), `Kit1-Foundations.txt` (size classes). No enums or externs are declared in this group (`ButtonVariant` is the Button's, done).

Shared facts (code):
- Size classes: `@container` set by Page body, Section, Card, Dialog, Grid cell (`kit/styling/size-class.ts`); `@regular:` from 520 px, `@wide:` from 840 (`styles/kit.css:20-21`). Compact = under 520.
- Window breakpoint `sm` = Tailwind default 640 px (no override in `styles/*.css`); used by Overlay sheet and DialogFrame, not container queries.
- Tailwind spacing unit 4 px (no `--spacing` override): `max-w-60` 240, `min-w-50` 200, `size-8/10/11/12` 32/40/44/48, `gap-2.5` 10.
- Button sizes `buttonClass`/`iconButtonClass` (`actions/button/button.tsx`): square Sm 32 → 40 compact, Md 40 → 44, Lg 48.

## iconButton
Code (`actions/icon-button/icon-button.tsx`, `button.tsx`, `tooltip-frame.tsx`):
- `TooltipFrame content=label focusable` around a react-aria `Button`, `aria-label=label`; `isDisabled=disabled`; `onPress` only when `press` set. No press → menu trigger via react-aria's press responder.
- Tooltip: `TooltipTrigger delay={500}`; Tooltip max-w 240, text-xs, ink bg.
- Variant default Ghost; takes all four `ButtonVariant`s (kitchen uses Danger: `ista/kitchen/actions.ista:37`). Size default Md; Sm/Md/Lg square 32/40/48; compact Sm 40, Md 44.
- Uses: `ista/showcase/purchase/requests-list.ista:97` (`menu(trigger: iconButton(Icon.Ellipsis, "More"))`), `ista/showcase/overview/overview.ista:131`.
Design (Kit3): "compact, well-known actions in rows and toolbars"; label required, tooltip + screen-reader name; variant ghost|secondary; size md|sm 40/32.
Mismatches: design variants ghost|secondary only, code all four; design sizes md|sm only, code adds Lg (48).

## actions
Code (`actions/actions/actions.tsx`, `actions/actions-row.tsx`):
- `ActionsRow`: empty → null. `foldedOf`: iterate children; a child is primary iff `isNode(node,'Button') && variant Primary`; primaries always shown and not counted; first `overflow` non-primaries shown, rest folded; order of shown kept. More (`MoreButton`, label "More", Ellipsis icon, Ghost Md) after shown ones, opens a react-aria Popover (`Overlay`) holding the folded children (`w-full justify-start`).
- Layout: `flex flex-col-reverse gap-2.5`, children `w-full` when compact; `@regular:flex-row flex-wrap items-center` + `justifiesFromRegular` (Between adds `[&>:first-child]:me-auto`). More has `@max-regular:order-first` (so at the bottom of the reversed stack).
- Same row drawn by Card `footer` (`layout/card/card.tsx:59`), Form `actions` (`inputs/form/form.tsx:40`), Page `actions` (`layout/titled-header.tsx`, `buttons`), Dialog `actions` (`overlays/dialog-frame.tsx:116`).
- Defaults: justify End, overflow 3 (`OVERFLOW`).
- Test: `actions.test.tsx` folds past overflow, never the primary.
Design (Kit3, Kit2:173,242): ordered/aligned, "primary goes last", `align` end|start|between, overflow 3, compact stack reversed, primary on top.
Mismatches: design prop `align`, code `justify`; design children `Button[]`, code takes any node (IconButton counts/folds; only `Button` Primary is exempt).

## menu
Code (`actions/menu/menu.tsx`, `overlays/overlay.tsx`):
- react-aria `MenuTrigger` + `Overlay` (Popover) with placement `bottom start` if `align` is Start, else `bottom end` (every other `Align` value → End). Menu: arrows move, typing finds (typeahead on `textValue=label`), Escape closes (banner of menu.tsx).
- Overlay: min width 200, offset 6, flips near bottom (react-aria default), fade in; below `sm` (640 px window) fixed sheet at bottom, full width, max-h 70dvh, `[role=menuitem]` py-3.
- Trigger is a `nested()` slot; any node; test: trigger with no press opens, hands on no press (`menu.test.tsx`). Item press closes menu and hands on the press at its path.
- `menu.ista` shows `trigger: Children = none`, items trailing block `{[ … ]}`.
Design (Kit3): "For choosing a value use Select instead"; trigger Button|IconButton; align start|end default end; below the trigger flipping up near the bottom; compact: sheet from the bottom with larger rows; items may be `'separator'`.
Mismatches: design has a `'separator'` item, code has none (MenuGroup draws a line); design `align` two values, code `Align` five (non-Start → End); design trigger Button|IconButton, code any node.

## menuItem
Code (`actions/menu-item/menu-item.tsx`):
- react-aria `MenuItem`, `onAction=press`, `isDisabled=disabled`, `textValue=label`; icon (if any), label `flex-1`, shortcut in `Keyboard` (mono, caption size, secondary ink) at end. Focused (`data-focused`) tinted; disabled opacity 45%; danger → `text-danger-menu-text`. Shortcut is display only (no key binding anywhere in menu code).
- `press` is required (`action()` not optional).
- Uses: `ista/kitchen/actions.ista:51-62` (shortcut "R", danger, disabled), `ista/showcase/purchase/requests-list.ista:99`.
Design (Kit3): `{ label, icon?, onSelect, danger?, disabled?, shortcut? }`, example "⌘E".
Mismatches: none.

## menuGroup
Code (`actions/menu-group/menu-group.tsx`): react-aria `MenuSection`, `mt-1 border-t pt-1`, `first:mt-0 first:border-t-0 first:pt-0`; optional `Header` (mono, uppercase, micro size 10.5, tracking). No title → just the line.
Design: `{ group: label, items }`; nothing more.
Mismatches: none.

## alert
Code (`feedback/alert/alert.tsx`, `values/tone/tone.ts`, `tone-icons.ts`):
- Wrapper `div.@container` → alert measures its own width. Box `rounded-lg border px-4 py-3.5` in tone wash+border; tone icon (Neutral and Info → Info icon, Success CircleCheck, Warning TriangleAlert, Danger CircleX); title `font-semibold text-base` in tone text colour; children below, `[&_p]:text-row!` forces text to 13.5 px (`--text-row`, `styles/theme.css:72`). Action in `flex gap-2`, at end beside text from `@regular`, below when compact (`flex-col @regular:flex-row`). `dismiss` non-null → `CloseButton` label "Dismiss" at top end. `role=alert` for Danger and Warning, else `role=status`.
- `dismiss` is an action only; pressing runs it, nothing hides the alert (`feedback.test.ista`: dismiss only takes a press when given). Kitchen hides via `computed` + state (`ista/kitchen/feedback.ista:56-62`).
- Defaults: tone Info. Action is a named `action:` parameter (`Children`), children trailing block.
Design (Kit6): tone info|success|warning|danger, "Icon comes from tone", title required one line, children one or two sentences, action "Size sm, secondary or ghost", dismissible "Adds a close button. Not for danger.", "Full width of its container. The action moves under the text in compact." Toast is for "just happened".
Mismatches: design tones exclude Neutral, code accepts it; design "not for danger", code allows dismiss on any tone; design action restricted to Button sm secondary/ghost, code takes any nodes; design `dismissible` boolean, code `dismiss` action.

## progress
Code (`feedback/progress/progress.tsx`, `feedback/track.tsx`):
- react-aria `ProgressBar`, `aria-label = label ?? 'Progress'`, `maxValue = max(100, value)`, valueLabel `${value}%`. Header line (label medium ink-1, percentage tabular secondary) only if label or value present. `Track`: h-1.5 rounded bar; fill width clamped to 0–100; `value` null → static segment from 30% to 65% (no animation in code). Fill colour = tone fill. Value `Int?` unbounded, so label can read 104%.
- Test (`progress.test.tsx`): 104 → text "104%", style width 100%, `aria-valuetext` "104%"; null → no "%". Tone there is chosen by the test, not derived.
Design (Kit6): value 0–100, none → indeterminate, label above with % at end, tone default|success|danger ("danger for over-limit"), example "104% · over limit".
Mismatches: design tones default|success|danger, code all five `Tone`s (Neutral default); design value 0–100, code any Int (shows as given); design implies an indeterminate bar, code's is static.

## spinner
Code (`feedback/spinner/spinner.tsx`): `span role=status inline-flex gap-2 text-sm text-ink-2`; `LoaderCircle` `animate-spin motion-reduce:animate-none`, sizes Sm 14 / Md 20 / Lg 28; label shown beside it, else `sr-only` "Loading". Also `SpinnerRing` reused by loading `Button`.
`loading` exists on Button, Card, Collection, List, Table schemas.
Design (Kit6): size sm|md 14/20; label beside, always read by screen readers; "Prefer the loading prop of Button, Table, List or Card".
Mismatches: code adds Lg (28).

## tooltip
Code (`overlays/tooltip/tooltip.tsx`, `tooltip-frame.tsx`):
- react-aria `TooltipTrigger delay=500`; children wrapped in `Focusable` `span.inline-flex rounded-sm` with focus ring (unless the child is already focusable, only for IconButton's own use). Tooltip: `max-w-60` (240), ink bg, canvas text, text-xs, medium, fade in; react-aria gives Escape-hide and long-press on touch (banner). Never holds an action (content is a string).
- Schema banner (old): "over the one component it holds: a Badge or a Text … An IconButton never sits in one: its label is its hint."
- Uses: `ista/kitchen/feedback.ista:83-84` (a badge and an iconButton), `ista/showcase/settings/settings-view.ista:163`, `ista/showcase/people/people.ista:136-137` (iconButton inside tooltip: two nested tooltips, since iconButton already has `TooltipFrame`).
Design (Kit3): content "One short sentence, no actions"; children IconButton|Badge|Text, "Must be focusable or readable on its own"; touch long press; "Only for extra detail; anything needed to finish a task goes in help text or on the screen."
Mismatches: design lists IconButton as a child, code's own banner says never (it has its label as tooltip) while showcase/kitchen wrap one anyway; code accepts any component.

## dialog
Code (`overlays/dialog/dialog.tsx`, `dialog-frame.tsx`):
- `ModalOverlay isDismissable`, open = `open.value`; closing (Escape, close button `slot=close`, outside press) → `open.edit(false)`. Scrim `--scrim`, fade-in. Modal: `sm:max-h-[85dvh]`, widths `sm:max-w-100/140/200` = 400/560/800 for Sm/Md/Lg; `max-sm` (<640 px window) full screen, no radius, footer `mt-auto`; a body-final `[data-actions]` row also `mt-auto` below sm.
- Inner `Dialog` carries `@container` → header/body/actions read the dialog's width. Footer `ActionsRow` default (End, overflow 3): stacked under 520, hence always for Sm (≤400).
- Header: `TitledHeader` with title as `Heading slot=title` (section heading size), description in secondary ink (`text-row`), `CloseButton` "Close". Body `overflow-y-auto px-6`. 
- Focus: `useFocusFirstField` focuses the first `input`/`textarea` (not hidden/disabled) in the body once drawn, if focus is still on the dialog itself (`role=dialog`).
- Closed: renders nothing, but children still encoded and events taken (`overlays.test.ista` header); `dialog.test.tsx`: closed → no dialog role.
- `actions` is a named `nested()` param, `children` trailing. `description` nullable, size default Md.
- Uses: `ista/kitchen/feedback.ista:89`, `ista/showcase/purchase/requests-list.ista:149`.
Design (Kit6): title question/task, description, open+onClose, size sm|md|lg 400/560/800, actions "One primary or one danger", children scroll, header/actions stay; compact fills the screen, actions stick to the bottom; rule: no dialog on top of a dialog, long multi-step tasks get their own Page.
Mismatches: design `onClose` prop, code `open` bind set to false; "one primary or danger" and "no dialog on a dialog" aren't enforced in code; compact is decided by the window (640 px), not a container size, matching kit-design.md §2's note for dialogs.
