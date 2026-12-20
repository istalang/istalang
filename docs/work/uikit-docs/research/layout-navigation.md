---
description: Raw findings behind the help text of layout (card, grid, page, row, section, separator, stack) and navigation (link, pagination, steps, tabs, tabPanel, breadcrumbs, breadcrumb) components
status: active
last_updated: 2026-12-20
---

# layout + navigation: code vs design

Sources: `examples/hosted-app/uikit/<folder>/<name>.tsx` (+ `layout/columns.tsx`, `layout/children.ts`, `layout/titled-header.tsx`, `actions/actions-row.tsx`, `values/option/option.tsx`, `content/heading/heading.tsx`, `feedback/loading-lines.tsx`, `styles/kit.css`), the design at `/private/tmp/claude-501/s/178738214624/scratchpad/kit/Kit1-Foundations.txt`, `Kit2-Layout.txt`, `Kit3-Actions.txt`, `Kit5-Data.txt`, `Kit6-Feedback.txt`, usage in `examples/hosted-app/ista/kitchen/navigation.ista`, `showcase/{purchase/review,settings/settings-view,onboarding,overview,people}.ista`.

Size classes (`styles/kit.css`, `kit/styling/size-class.ts`): `@regular:` ≥ 520 px, `@wide:` ≥ 840 px, measured on the nearest ANCESTOR `@container`. A box that sets `@container` (Page body, Section, Card, Grid cell, Breadcrumbs/Steps `nav`) never queries itself: its own `@regular:` classes read the box around it. So Card padding, Page padding/header, Grid columns, Pagination and Section/Page heading sizes follow the box the component sits in; a card's *content* reads the card's own width.

## Card
- Code: `<section>` (or react-aria `Button` when `press` set), `h-full w-full`, `gap-4`, `border-hairline`, `p-4 @regular:p-6`. Default fill `bg-surface-elevated`, Muted `bg-panel`. Pressable: `hover:border-outline-variant`, focus ring, `onPress`. `loading` → `aria-busy`, children replaced by `LoadingLines` (3 pulsing lines, last 2/3 wide); header and footer still drawn; `press` still works while loading. Header = `TitledHeader` (title as level-3 heading, 15.5 px semibold; description `text-ink-2`; actions in plain `flex gap-2`, not folded). Footer = `ActionsRow` (overflow 3, primary never folded/counted, stacks full width reverse in compact — reads the card's own width since the card is a container), separated by `border-t pt-4`.
- Design: Kit2 Card — padding 24 / 16 compact; "never inside cards"; actions slot "Badge | IconButton | Menu, small things"; clickable card "may not hold other buttons"; muted "Mist fill, side notes".
- Mismatch: design says `onClick · href` make the card a target; code has only `press` (no `href`).
- Not enforced in code (kept as design guidance in `use`): no card in card, no buttons in a pressable card (nested interactive inside the `Button`), actions kinds.

## Grid
- Code: `Columns` with `most=4`; `columnSteps` 1: `grid-cols-1`; 2: `1 @regular:2`; 3: `1 @regular:2 @wide:3`; 4: `1 @regular:2 @wide:4`; columns clamped to 1–4 (`kit/steps.ts`). Cells `min-w-0 @container`; `col-span-full` when node `span._type === 'Full'` or node is `Section`/`Separator`. Gap `gap-2/4/6` for Sm/Md/Lg. The grid box itself is not a container (reads the box around it); its cells are.
- Design: Kit2 Grid — columns 1|2|3|4, gap md|lg, "Measured on the Grid's own container", wide = as set, regular ≤ 2, compact 1; "No uneven column widths".
- Mismatch: design `gap` is md|lg; code also takes Sm (8 px). Design says measured on the Grid's own container; code measures the enclosing box (cells are the containers).
- Span is `Span.Full` (`values/span`), carried by inputs (`field.schema.ts`) and description items.

## Page
- Code: `PageFrame` outer div `mx-auto flex flex-col gap-6 p-4 @regular:p-6 @wide:p-8`, `max-w-300` (1200) / `max-w-180` (720). Header = `TitledHeader buttons`: `flex-col @regular:flex-row`, actions via `ActionsRow` (stacked full width reverse in compact, primary on top; folds past 3 into More; primary never folded). Title `HeadingText` h1: 32 px, 26 px compact. Back: `ChevronLeft` + children above title, `text-sm`. Status: beside title in `flex flex-wrap`. Body `flex flex-col gap-6 @container`. Title `own ?? ListedTitle` (context from platform, `layout/page/listed-title.ts`).
- Design: Kit2 Page — title required (H1), `back {label, href}`, `status Badge`, `actions Button[]` at most one primary, >3 fold into More, `width 'normal'|'narrow'` (narrow 720), padding 32/24/16, compact actions below title full width with primary on top.
- Mismatch: design `title` required; code allows none (listed title). Design `back` is `{label, href}`; code `back` is nested nodes (a `link` or `breadcrumbs`). Design says "At most one primary" (not enforced).

## Row
- Code: `flex flex-wrap|flex-nowrap`, gap Sm/Md/Lg (8/16/24), `align` 5 values → `items-*`, `justify` Start/End/Between → `justify-*` (flex-start/end: follows direction). No responsive rules. Vertical separator = `self-stretch border-s`.
- Design: gap sm|md; align center|start|baseline; justify start|end|between; wrap false "for a single line that may truncate, such as a breadcrumb"; never turns into a column.
- Mismatch: code takes gap Lg and align End/Stretch too. Row itself does no truncation with `wrap: false` (children just stay on one line).

## Section
- Code: `<section class="flex flex-col gap-4 @container">`; header `TitledHeader` (actions plain `flex gap-2`, NEVER folded); title level-2 heading (21 px / 19 compact), group heading (15.5) when nested in another Section (`InSection` context). Collapsible: title becomes `Button` toggle with `aria-expanded`, chevron rotating 90° when open, mirrored closed in RTL; `useState(defaultOpen)` — initial only. Closed → children not rendered (still evaluated in ista: the generated constructor flattens children eagerly, unlike hand-written `when`). Collapsible with no title: no toggle exists; with `defaultOpen: false` it can never open.
- Design: Kit2 Section — "Heading 2", actions "Ghost or secondary, size sm. No primary", "children stacked with 16 px gaps", compact: "two or more actions fold into a More menu"; Kit1 table "Section header: same; two or more fold into More" in compact.
- Mismatch: design folds a Section's actions into More (two or more, compact); code never folds them. Design "No primary inside a Section" not enforced.
- Kit4: "A Section inside a Form titles a group of fields" (Form draws via `Columns`, which gives Section the whole row).

## Separator
- Code: react-aria `Separator`. Horizontal no label: `w-full border-t`. Labelled: flex row, two `flex-1` lines around label (`text-ink-3 text-sm`, `gap-3`). Vertical: `self-stretch border-s`; label ignored. Takes whole row in Grid/Form (`WHOLE_ROW`). Text reading `— label —`.
- Design: Kit2 Separator — label, orientation, "vertical only inside a Row", "prefer the gaps; reach for a line only when space alone is not enough".
- Mismatch: none; code ignores `label` when Vertical (not in design).

## Stack
- Code: `flex flex-col` + gap + `crossAligns[align]` (`items-*`, 5 values). No responsive rules. Page body (24), Section (16), Card (16) already stack children.
- Design: gap sm|md|lg; align stretch|start|center; "Responsive: never changes"; "default container: anything vertical that is not a Page, Section or Card".
- Mismatch: code also takes Align End/Baseline.

## Link
- Code: react-aria `Link`: `inline-flex w-fit gap-0.5 text-ink-2 underline decoration-1 underline-offset-3 hover:text-ink-1`; `href` attr when set; `external` → `target=_blank rel="noopener noreferrer"` + `ArrowUpRight`; `onPress` when `press` set. Text reading `[text]`.
- Design: Kit3 `Link.href | onClick` "href navigates, onClick acts. A Link that acts like a button should be a Button"; `external` "Opens a new tab and adds an arrow icon"; usage `<Text>Read the <Link/>.</Text>`.
- Mismatch: design embeds a Link inside Text; code has no inline mix: Text takes a string only, so a Link is its own block (`w-fit`). The old banner said "a link inside text"; not claimed in the doc. Both `href` and `press` set: both attached, behaviour not documented.

## Pagination
- Code: `Pager` (shared with Table/List via `records/collection/collection.tsx`): `pagingOf` clamps `pageSize ≥ 1`, `total ≥ 0`, page into `[1, last]` (page past end shows as last; state untouched); range `26–50 of 196`, `0 of 0` for empty, `Page n` when `total` none (`last` null). Regular: range `hidden @regular:inline` at start; prev/next chevron buttons (aria-labels "Previous page"/"Next page"), page buttons only when `total` known: `pagesAround` = first, last, window of 3 around current (kept whole at ends) with `…`; current is filled (`bg-ink-1`). Compact: Previous text + chevron, "n of last" (just "n" when unknown), Next; row at start. Previous disabled on page 1, Next disabled on last (always open when unknown). Pressing sets `page` via `edit`.
- Design: Kit6 Pagination `page · onChange` 1-based, `total`, `pageSize 10|25|50` default 25; regular `26–50 of 196 1 2 3 … 8`, compact `Previous 2 of 8 Next`; "Table and List render it for you when given pagination".
- Mismatch: design `pageSize` is 10|25|50; code takes any Int ≥ 1. Design has no unknown-total behaviour.

## Steps
- Code: `at = steps.findIndex(value == current)`; states done/current/failed/upcoming by index vs `at`. Regular (`@regular:flex`): numbered circles (check mark when done), label (`OptionLabel described={false}`: icon + label + count, description NOT drawn), connecting lines (`bg-ink-1` after done, `bg-hairline-strong` after current/failed, `bg-hairline` after upcoming). Compact: `shown.label` + `Step {at+1} of {n}` and a `Track` bar `(at+1)/n`, red when failed; no press in compact. `revisit && index < at` → step is a `Button` calling `current.edit(value)`. No match → `at = -1`: all upcoming; compact shows empty name and "Step 0 of n".
- Design: Kit6 Steps `steps { label, description? }[] 2 to 7`, `current` zero-based number, `status 'default'|'error'`, `onStepClick` "lets the user go back to finished steps"; compact "current name, Step 3 of 4 and a bar". Kit1: Steps · Pagination compact "Step 2 of 4 with a bar".
- Mismatch: design `description` per step; code never draws it (the kitchen app's `description: "Ali approves"` is invisible). Design `current` is a zero-based index; code names the step by value. Design 2–7 steps not enforced. Design `status: error` = code `failed`; `onStepClick` = `revisit`.

## Tabs
- Code: react-aria `Tabs`; `TabList` `flex gap-1 overflow-x-auto border-b`; tab `whitespace-nowrap`, selected has `border-ink-1` underline and semibold; `OptionLabel described={false}` (icon, label, count pill; description not drawn); `onSelectionChange` → `selected.edit(value)`. Children filtered to `TabPanel` nodes with `id == selected`; other children never drawn. `TabPanel`: `flex flex-col gap-4 role=tabpanel`. No compact change.
- Design: Kit6 Tabs `tabs { id, label, badge? }[] 2 to 7`, `value · onChange` "Kept in the URL so links and Back work", `children TabPanel[]`, Kit1: "SegmentedControl · Tabs: natural width / compact: stretches · scrolls sideways".
- Mismatch: design keeps the tab in the URL; code doesn't (state only). Design compact "stretches"; code never stretches, always scrolls when it overflows. Design `badge` = code `count`. 2–7 not enforced.

## TabPanel
- Code: above. Design: Kit6 "TabPanel id matches a tab id". No mismatch.

## Breadcrumbs / Breadcrumb
- Code: Breadcrumbs `nav` `@container`; `ol` (`hidden @regular:flex`, `flex-wrap`, chevron-right between, mirrored in RTL), `aria-current="page"` on last `li`; compact: `children.at(-2)` with chevron-left (`@regular:hidden`); nothing if a single crumb. Breadcrumb: `press` → react-aria `Link` (`text-ink-2`, underline + `text-ink-1` on hover), none → `<span class="text-ink-1">`. Reads as its label.
- Design: Kit6 Breadcrumbs `items {label, href}[]`, "Last item is the current page and is not a link", compact "only the parent, as a back link"; "Page's back prop is usually enough".
- Mismatch: design crumbs navigate by `href`; code crumbs take only a `press` action (no href). Code doesn't force the last crumb to be non-link: it is plain only when it has no `press`. In compact the parent is a link only if it has a `press`.

## Enums
- `CardVariant` (Default/Muted), `PageWidth` (Normal 1200 / Narrow 720: `max-w-300`/`max-w-180`), `Orientation` (Horizontal/Vertical): documented from the above.
