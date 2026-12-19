---
description: Visual and behavioural mismatches between the hosted-app kitchen (Layout, Content, Actions, Records, Purchase request pages) and the uikit design (Kit1-Kit7), found by driving the dev server in Chrome at 375, 768, 960 and 1280 px windows.
status: active
last_updated: 2026-12-20
---

# Kitchen visual QA, part A

Pages: Layout, Content, Actions, Records, Purchase request. Nothing was fixed. Accepted departures (colours, fonts, radii, lucide icons, no validation, AppShell) are not listed as issues except where they cause one.

Screenshots: `/private/tmp/claude-501/s/178738214624/scratchpad/qa-a/` (`<page>-<window>-s<n>.png` are 900 px slices top to bottom of each page; `-full.png` the whole page). Design renders: `/private/tmp/claude-501/s/178738214624/scratchpad/kit/Kit<N>-*-<n>.png`. Cited as "Kit N" below. Short names below are relative to those two folders.

How widths read: the window is not the container. The shell sidebar (232 px, always full) plus `main` padding plus Page padding leave the Page's content box at: 375 window = 311 px, 768 = 440, 960 = 616 (page 664), 1280 = 920. Size classes are measured on the container, so 768 behaves as compact and 960 as regular.

## Reported by the human, confirmed

- **ListItem** (Records, all widths): hover background is square and pokes out of the list's rounded border at the first and last row (visible top corners at 1280). The `ul` has `rounded-lg border` but no `overflow-hidden`. Design Kit 5 `.uk-list{border-radius:12px;overflow:hidden}`. `records-1280-listitem-hover.png`.
- **SegmentedControl** (Choices and uploads, 1280 and 375; not one of my four pages): `grid w-full auto-cols-fr` makes the track 920 px wide at 1280 (311 at 375) with equal cells. Design Kit 1 size table: natural width at wide and regular, stretches only at compact (`.uk-seg{display:inline-flex}`). `choices-and-uploads-1280-s0.png`.
- **Size classes never reach wide** (every page): the Grid/DescriptionList/Table only turn "wide" when the window is at least 1200 px. Measured Layout page: window 1136 gives page 840 and 2 columns; 1200 gives 3 and 4 columns. So on any window under 1200 (every laptop at default zoom with the sidebar) a `columns: 3` Grid shows 2, tables hide Low columns, DescriptionList shows 2. Cause is the chrome counted before the container: 232 sidebar + 2 x 32 `main` padding + 2 x 32 Page padding = 360 px off a 840 threshold. Design Kit 1: wide is a 840+ container, "desktop pages". Also at a 768 window the content box is 440 (compact: 1 column, table as cards) where Kit 7 shows regular (768 with a 64 px rail). Measured Page content box / grid columns (Layout page `columns: 3` and `columns: 4`) by window: 375 = 311 / 1, 600 = 520 / 2, 768 = 440 / 1, 900 = 556 / 2, 1024 = 680 / 2, 1100 = 756 / 2, 1136 = 776 / 2, 1200 = 840 / 3 and 4, 1280 = 920 / 3 and 4, 1440 = 1080 / 3 and 4.
- **Clickable Card** (Layout, all widths): the card is a `<button>` that shrinks to its content. At 1280 it is 34 px wide, text overflows it ("The / whole / card / is / one / target" one word per line, "Press anywhere" spills outside the border); at 768 and 375 the same 34 px sliver. Design Kit 2: `.uk-card.click` is a full-width card with a hover border. `layout-1280-s0.png`, `layout-768-s1.png`, `layout-375-s1.png`, `layout-1280-card-press-toast.png` (press does fire the toast).
- **Steps** (Purchase request, 1280 and 960): no connector line between steps; the four steps are only floating circles and labels. Design Kit 7 and Kit 6 draw a line running between the circles (finished segments dark). `purchase-request-1280-s0.png`, `purchase-1280-steps-2x.png`.

## Layout

- **Card, loading state** (Layout, all widths): `loading: true` only sets `aria-busy`; the card looks identical to a normal one and still shows its content ("..." text). Kit 1 shared props: loading "shows the component's own loading state". `layout-1280-s0.png` (card "Loading").
- **Card in Grid** (Layout, 1280/960): cards in one grid row keep their own heights; the Muted card is about 90 px tall beside the Default card at about 187, bottoms ragged. Design grids of cards (Kit 5 Stat row) have equal-height cards. `layout-1280-s0.png`.
- **Section, collapsible** (Layout, all widths): the title is a bare button with no chevron, no change on open and no visible focus cue; nothing says it can be opened. Design Kit 2 (Section, "Collapsible, closed"): chevron to the left of the title that turns when open. `layout-1280-s0.png`, `layout-1280-collapsible-open.png`.
- **Sections nested** (Layout, Content, Actions, Records, all widths): every shelf is a Section holding Sections (e.g. "Section" then "A section with actions"), both rendered as the same 16 px semibold title, so there is no parent/child hierarchy between them. Kit 2 nesting rule: a Section holds a Form, Grid, Card, Table or Stack, never a Section. `layout-1280-s0.png`.
- **Page header actions, count** (Layout, 1280): four actions (Share, Export, Archive, Publish) all show inline. Kit 2 Page.actions: "More than 3 fold into a 'More' menu". Ambiguous whether the primary counts; reported, not resolved. `layout-1280-s0.png`.
- **AppShell consequence** (all pages, 375): the platform sidebar becomes a 690 px tall block of links above every page before any content (nothing is a top bar with a menu). Accepted departure, noted because it hides content below the fold. `layout-375-s0.png`.

## Content

- **Text, markdown** (Content, all widths): `text("Body text ... **Markdown** is read here.")` shows the asterisks literally ("**Markdown**"). The kitchen sample says markdown is read. The same literal `**PR-2041**` shows in every Records table row. `content-1280-s0.png`, `records-1280-s0.png`.
- **Code, inline** (Content, all widths): `code("npm run dev")` is `display:block`, a 920 px wide full-row bar. Design Kit 3: inline chip, `#EDF1F7` radius 5, padding 1px 6px, sitting in a sentence. `content-1280-s0.png`.
- **Code, inline font** (Content, all widths): inline code is Inter 13 px; the block form uses the monospace font. Kit 1: Code is the mono family in both forms. `content-1280-s0.png`.
- **Type scale** (Content and all pages): measured 1280: h1 28, h2 16, h3 13.5, Text 14, Text sm 13, Caption 12, Stat value 24; 375: h1 20. Design Kit 1: h1 32 (26 compact), h2 21 (19), h3 15.5, Text 15, sm 13.5, Caption 11, Stat 28. Heading 2 and 3 are 16 and 13.5 beside 14 px body, so there is almost no heading hierarchy. `content-1280-s0.png`.
- **Heading 3 smaller than body** (Content, all widths): "Heading level 3" is 13.5 px semibold, smaller than 14 px body text. Kit 1: h3 15.5 above Text 15. `content-1280-s0.png`.
- **Caption** (Content, all widths): Inter 12 px uppercase with 1.2 px tracking; Kit 1 says IBM Plex Mono 11 with .14em. Font is an accepted departure; reported only as part of the same type-scale gap.
- **Text lines clamp** (Content, 1280): clamps with an ellipsis, and the full text is the native `title` attribute (an OS tooltip, not the kit's dark tooltip). Kit 3: "the full text shows in a tooltip" (Kit 3 tooltip is the dark pill). `content-1280-s0.png`.
- **Stat** (Content, all widths): label above value is fine, but the value is 24 px (28 in the design) and the change arrow sits on the value's baseline-top rather than the baseline. Samples are bare, not in Cards (Kit 5 puts each in a Card; sample choice, not kit). `content-1280-stat-2x.png`.
- **AvatarGroup** (Content, all widths): overlapping circles have no separating ring, so "S" is cut by "A" and "A" by "+1" with only a hairline between them. Kit 5: white ring between overlapped avatars. `content-1280-avatars-2x.png`.

## Actions

- **Button, secondary** (Actions, Layout, Purchase request, all widths): secondary renders as a solid navy filled button with white text; the amber primary beside it no longer stands out. Design Kit 3: secondary is white with a 1 px border; only primary is filled. The K7 rule "Download PDF stays secondary" renders as the heaviest control on the page. `actions-1280-s0.png`, `purchase-request-1280-s0.png`.
- **Button, ghost** (Actions, 1280): ghost has a visible border and white fill. Design Kit 3: ghost is transparent, no border (text only). `actions-1280-s0.png`.
- **Button, danger** (Actions, 1280): outlined red with red text. Design Kit 3: solid red fill with white text ("Delete request"). `actions-1280-s0.png`.
- **IconButton shape** (Actions, Layout, all widths): not square: Edit 53 x 40, Copy 51 x 40, Settings (sm) 44 x 32. Kit 3: 40 or 32 px square. Ghost IconButton also carries a border (see ghost). `actions-1280-s0.png`.
- **Control height, compact** (Actions, 375): Primary 40, Small 32. Kit 1: compact 44, sm 40 for touch. `actions-375-s1.png`.
- **Menu trigger** (Actions, all widths): the trigger button spans the whole row (920 px at 1280, 311 at 375). Kit 3: natural width (Menu's trigger is a Button or IconButton). `actions-1280-s0.png`, `actions-1280-menu-open.png`.
- **Menu, compact** (Actions, 375): the menu opens as a small dropdown popover over the content, anchored to the trigger. Kit 3 / Kit 1: compact is a sheet from the bottom with larger rows. Rows are 36 px at every width. `actions-375-menu-open.png`.
- **Menu, minimum width** (Actions, 1280): popover is 186 px wide; Kit 3 specifies min-width 200. `actions-1280-menu-open.png`.
- **Actions row, More position** (Actions, 1280 and 375): the "More" button is first in the row (before Cancel), while the folded button (Archive) was fourth. Kit 3 does not say where More sits; the row reads Cancel, Save draft, Preview, Publish with a leading ellipsis. Reported, not resolved. `actions-1280-s0.png`.
- **Confirm dialog, compact** (Actions, press Danger at 375): full-screen sheet is blank except the title and the two buttons at the top, right-aligned on one row (Cancel, Confirm). Kit 6 Dialog compact: full-screen sheet, actions stick to the bottom, stacked with the primary on top. At 1280 the dialog is centred and fine. `actions-375-danger-confirm.png`, `actions-1280-danger-confirm.png`.

## Records

- **Table box** (Records, Purchase request, 1280/960): no outer border, no rounded corners, no header fill; rows float on the page background. Kit 5 `.uk-table`: 1 px border, radius 12, white body, header row `#F4F7FA` 38 px tall. `records-1280-s0.png`, `purchase-request-1280-s0.png`.
- **Table header rule** (Records, 1280): the header's bottom border stops over the checkbox column and the actions column (gaps at 296-336 and 1164-1216 px) because those `th` cells carry no border. `records-1280-s0.png`.
- **Table select-all** (Records, 1280): `selection` shows a checkbox per row but none in the header; `th` is an empty "Selected" cell. Kit 5 header has a select-all checkbox. `records-1280-s0.png`.
- **Table, end-aligned columns** (Records "Amount"; Purchase request "Qty", "Unit price", "Total", 1280/960): headers are right-aligned but the cell values are left-aligned (the Text paragraph's own `text-start` wins over the cell's `text-end`). Header and value sit 40 to 100 px apart. Kit 5: `.uk-table .end{text-align:end;tabular}`. `purchase-1280-table-2x.png`, `records-1280-s0.png`.
- **Table, compact cards show Low columns** (Purchase request 768/375; Records 768/375): Category and Unit price (priority Low) appear as label/value pairs in each card. Kit 5 compact card: the primary column as title and the high-priority columns as pairs (Qty, Total only in Kit 7). Low columns are hidden only in the regular band. `purchase-request-768-s1.png`, `purchase-request-375-s2.png`.
- **Table, compact card layout** (Records 768/375): the row checkbox sits alone on a line under the title, the "..." menu top right; label and value on a line are not baseline aligned (label rides about 6 px above the value). There is no way to sort at compact (sortable headers vanish). Kit 5 compact card has title and chevron, then aligned pairs. `records-768-s0.png`, `records-375-s1.png`.
- **TableRow press** (Records, 1280): a pressable row works with the mouse (toast "Pressed PR-2042") but is not a focus stop: tabbing goes checkbox, row-actions button, next row's checkbox. The `tr` has no role or tabindex. Kit 5: "Whole row is a link". `records-1280-s0.png`.
- **Table loading and empty** (Records, all widths): loading is three full-width grey bars under a header row, not per-column skeleton cells; empty keeps the header row above the EmptyState and has no box. Kit 5 Table states: skeleton cells in a bordered table; empty is a bordered box with only the EmptyState. `records-1280-s0.png`.
- **Pagination** (Records, 1280): page 1 shows `1 2 ... 8`; Kit 5 shows `1 2 3 ... 8`. Page 2 shows `1 2 3 ... 8`. Minor. `records-1280-selected.png`, `records-1280-rowmenu.png`.
- **Selection bar** (Records, 1280): "2 selected" bar is a pale strip with "Clear" text button; Kit 5 is a dark bar with a close x. Selected rows are amber-tinted (Kit 5 `#F7F9FC`). Colour tokens, listed as a low item. `records-1280-selected.png`.
- **ListItem, pressable** (Records, all widths): no trailing chevron on a clickable item ("Monthly report"), so it does not read as a link. Kit 5 List: chevron on clickable rows. `records-1280-listitem-hover.png`.
- **ListItem, compact trailing** (Records, 768 and 375): the "Admin" badge wraps under the row, aligned to the avatar's left edge, not to the title text. Kit 5 compact: trailing wraps under the title. `records-768-s1.png`, `records-375-s2.png`.
- **Timeline** (Records, 1280): the time is a muted line under the title ("Dec 3, 2026, 1:15 PM"), not right-aligned on the title row; the actor is joined to the time ("Ali . Dec 2, 2026, 5:00 PM"). Kit 5 Timeline: time at the end of the title row, actor and description on the second line. `records-1280-s1.png`.

## Purchase request

- **Steps, compact** (Purchase request, 768 and 375): shows "Team lead" then "Step 2 of 4" on two lines over the bar. Kit 7 compact: the current name at the start and "Step 2 of 4" at the end of one row. `purchase-request-375-s1.png`.
- **Form, field labels** (Purchase request, all widths): labels ("Decision", "Also notify", "Comment") are 11.5 px. Kit 1: Label Inter 600 13.5. Smaller than the 14 px body and the radio labels beside them. `purchase-request-1280-s1.png`.
- **Select field chrome** (Purchase request, all widths): the "Also notify" Select is a borderless pale fill 38 px tall, while the Comment TextArea beside it is white with a border. Kit 4: every input shares one frame (white, border, 40 px). `purchase-request-1280-s1.png`.
- **RadioGroup, orientation auto** (Purchase request, 960 and 375): "Approve / Send back" on one row and "Reject" wrapped alone. Kit 4: side by side when the labels fit, stacked otherwise; here it wraps. `purchase-request-960-s1.png`, `purchase-request-375-s2.png`.
- **K7 content differences** (Purchase request, all widths; the app's data, not the kit): subtitle has no "by Sara", dates are raw ISO and totals unformatted ("8640"), History shows only "Submitted" (no "Waiting for you . now"), no TextArea placeholder, summary has no Needed-by formatting. `purchase-request-1280-s0.png`.

## Checked and matching

These match the design, listed so they are not re-tested: Actions compact stack (primary on top, full width), button hover and focus ring, IconButton tooltip, loading and disabled states, DescriptionList 3 to 2 to 1 columns with the Full span row, Alert, Page header at wide and compact (actions beside, then below the title), Form 2 to 1 columns, Row wrap, Stack gaps, Separator (label, vertical), Switch with `when`, Badge tones, Avatar sizes, EmptyState, toast placement, no horizontal overflow at 375 (scroll width equals the window on every page).

## Notes

- Items marked "Reported, not resolved" are ambiguities in the design, not decisions.
