---
description: Research for the records group's docs (table, tableRow, list, listItem, descriptionList, descriptionItem, timeline, timelineItem, collection): what the code does, what the design says, mismatches
status: active
last_updated: 2026-12-20
---

# Records research

Paths: kit = `examples/hosted-app/uikit/`; design = `/private/tmp/claude-501/s/178738214624/scratchpad/kit/Kit5-Data.dc.html` (read as `Kit5-Data.txt`), `Kit1-Foundations` (size classes, tones, shared props), `Kit7-Example`. Uses: `examples/hosted-app/ista/kitchen/records.ista`, `ista/showcase/purchase/requests-list.ista`, `ista/showcase/purchase/review.ista`, `ista/leave/balances/team.ista`.

Size classes (`styles/kit.css`): `@regular` from 520 px, `@wide` from 840; compact below 520. `@max-wide:` = below 840, `@max-regular:` = below 520.

## collection (`records/collection/`)
- Code (`collection.tsx`): with no records and loading, `List` draws `LoadingLines` (3 pulsing lines); a table passes `placeholder={false}` and draws its own pulsing cells. No records, not loading: `empty` in a rounded bordered box (nothing when `empty` is empty). `page` given: `Pager` below, even with no records.
- Pager (`navigation/pagination/pagination.tsx`): from 520 the range ("26–50 of 196"; "0 of 0" for total 0; "Page n" when `total` is none) and a window of 3 pages with first/last; under 520 Previous, "n of m", Next. Unknown total: no page count, Next always open. Page past the last shows as the last. `pageSize` clamped to ≥1. `paging()` default pageSize 25.
- `pageSize` never slices records; the view gives that page's records.
- Design (Kit5/Kit6): "Table and List render [Pagination] for you when given pagination"; `loading · empty`: skeleton rows while loading, EmptyState when no rows.

## table (`records/table/table.tsx`, `table-context.ts`)
- Responsive: wide (≥840) every column; `Low` hidden by `@max-wide:hidden!` so below 840 (regular AND compact). Under 520: `thead` hidden, `tbody` flex column of cards (gap 2). From 520: bordered, rounded, overflow-hidden box; head on muted fill (mono, uppercase, wide tracking, `whitespace-nowrap`, h 9.5), hairlines between rows. Never scrolls sideways (design says it too).
- Width classes on `th` only (`Narrow`: `w-0 whitespace-nowrap`, `Wide`: `w-2/5`, `Auto`: none); head hidden in compact so no effect there.
- Align via `textAligns` (`values/align/align.ts`): Start start, Center center, End end (+ `tabular-nums`, table adds), Stretch justify, Baseline start. Design only has start | end.
- Sort: head is a button only when `sortBy !== null` and `sort` bound; `aria-sort` set; arrow (`SortMark`) on the sorted head. Press: same key flips `descending`, other key starts ascending (`sortedBy`). Compact: `CompactSort` ghost Sm button "Sort by <header of sorted column>" + arrow, opens a menu of sortable columns (sorted one marked); drawn only compact (`@regular:hidden`), only with rows, a bound `sort`, ≥1 sortable column. Sort matching no column marks none.
- Selection: `SelectAll` head checkbox ("Select all"; indeterminate when some): selects every row shown (union with ids already selected), or removes just those ids once all shown are selected. Bar above table, only while ≥1 selected: "N selected", `selectionActions` elements, a close button "Clear selection" at the end; bar is dark (ink) fill. Row checkbox "Select <id>".
- Row actions: `rowActions` = any row has actions; then every row and the head get a column (head `aria-label="Actions"`), blank for rows without.
- Loading: `aria-busy`; no rows + loading → head kept, `LoadingRows` (3 rows, one pulsing line per column incl. selection/actions cells; cards when compact); rows + loading → tbody `animate-pulse`. No rows + not loading → no table at all (head gone), only `empty` box. Compact sort menu not drawn when no rows.
- `columns` is `Reactive`, `total`, `pageSize`, `loading` too.
- Design (Kit5): Rule "No inputs inside cells. To edit a row, open it in a Dialog or a page"; "Cells hold small read-only components only"; Kit4: "button for tight spots such as table cells", input label hidden in a table cell. Selection bar: "2 selected / Export / Approve". Wide 1080 / regular 720 low-priority hidden / compact 360 cards; "Never scrolls sideways".
- Used: kitchen/records.ista (columns with Primary/Low/End/Narrow/Wide, sortBy enum, selection, selectionActions, sort, page+total, loading, empty), requests-list.ista (query-fed rows, `pageSize`, Archive in selectionActions, row `press` + `actions`), team.ista (button in cell, `header: ""`).

## tableRow (`table-row.tsx`, `../stretched-press.tsx`)
- Cells matched to `columns[index]`; none → Start align, High priority, no `data-label`, but no head either.
- Press: wired ONLY through the cell of a `Primary` column (`primary && press !== null` → `StretchedPress`: the cell content is a react-aria Button whose `::after` covers the row). Row gets hover fill (`@media(hover:hover)`) whenever `press !== null`, with or without a Primary column. Checkbox and actions cell lifted above (`aboveStretchedPress`). Test `table.test.tsx:116` covers the Primary case only.
- Compact card: relative flex-col card, border, elevated fill; primary cell `order-first`, semibold base, no label, padded `ps-7`/`pe-9` for checkbox (absolute start-3.5/top-3.5) and menu (absolute end-2/top-2); other cells flex baseline `justify-between`, label from header via CSS `attr(data-label)`, value `text-end`.
- Selected: `data-selected` → muted fill (`bg-panel`).
- Actions: `MenuFrame` with `MoreButton` labelled "Row actions" (Sm); `actions` are the MenuItem children.
- Design: `onRowClick` "Whole row is a link; shows a hover state"; `rowActions` "A 'more' button at the end of each row"; `selectable` "Checkbox column".

## list / listItem (`list.tsx`, `list-item.tsx`)
- List: `<ul>` in rounded bordered elevated box, `divide-y` hairlines; only drawn when items exist; loading + items → `animate-pulse` (not under reduced motion), `aria-busy`. Then CollectionFoot. Not sortable/selectable.
- ListItem: grid `[auto,1fr,auto,auto]`, px 3.5 py 3. Leading: `leading` children if any, else `icon` on a 32 px rounded tile (muted), else none. Title medium base ink-1, description row-size ink-2 (no truncation class: wraps). `press` → title is the `StretchedPress` button (whole item pressed), chevron (mirrored RTL) at end, hover fill on hover-capable pointers. `trailing` in a span lifted above the stretched press (own controls). Compact: title spans cols 2–3, trailing moves to col 2 (under the title, lined up), leading `row-span-2 self-start` (only when trailing exists). Text rendering of an item = its title.
- Design (Kit5): items `{title, description?, leading?, trailing?, onClick?}`; leading Avatar | icon; trailing Badge | Text | IconButton | Menu; "Trailing content wraps under the title in compact."
- Used: kitchen (icon, avatar leading, badge trailing), Kit5 example "Approve PR-2041 · Laptops / Sara Moradi · 2 h ago / Due today".

## descriptionList / descriptionItem
- Rendered with `Columns` (`layout/grid/columns.tsx`, most 3): steps `1`, `1 → 2 @regular`, `1 → 2 @regular → 3 @wide`; `stepOf` clamps `columns` to 1…3 (below 1 → 1). `dl`, gap-x 6 gap-y 4. Each pair a cell; `span` Full (and Section/Separator) → `col-span-full`.
- Label beside value ONLY when the prop `columns <= 1`: from 520, grid `minmax(8rem,1fr) / 2fr`, gap 4; otherwise (and always in compact) label above (flex-col, gap 1). A `columns: 2` list reduced to 1 in compact keeps label above.
- Item: `dt` small (`text-sm`, ink-3), `dd` row-size ink-1 holding value children. Text rendering "label:".
- Design (Kit5): `columns 1|2|3`, default 2; "3 → 2 → 1 columns. In compact, label sits above value"; value: string, Badge, Link, Avatar + name; `span: "full"` for long text. Kit1 table: DescriptionList "1, label above value" in compact. Kit7: 3 → 2 → 1, "justification keeps the full row".

## timeline / timelineItem
- Timeline: `<ol>`; items given oldest first; `Newest` → `toReversed()`; `Oldest` as given. No loading/empty/paging; empty draws an empty list. Same at every width.
- Item: `li`; dot 24 px circle in tone's wash/text colours; with `icon` the icon (14 px) in it, else a small filled dot (tone fill); a 2 px line from the dot down joins to the next event, none after the last. Title medium base; `<time dateTime=time>` at the end of the title row (`flex-wrap justify-between`, so wraps under when narrow), `Intl.DateTimeFormat(locale, {dateStyle:'medium', timeStyle:'short'})`, locale from react-aria `useLocale`, viewer's time zone; invalid date → time string as written. Line under: `[actor name, description]` joined " · "; actor name = `Profiles` context (platform's name; falls back to the id); no line when both none. Text rendering "title (time)".
- Design (Kit5): items `{title, description?, time, actor?, tone?, icon?}`; `order` newest|oldest default newest; example "Reza Karimi · "Fine, within the hardware budget."". Kit1 tones: neutral no judgement; info something happening; success done and good; warning needs attention soon; danger failed or destructive. Timeline takes tone (Kit1 line 132).
- Used: kitchen (all props), review.ista (`order: TimelineOrder.Oldest`, history from the process).

## Mismatches (design vs code)
1. Table: a `press` on a `tableRow` does nothing without a `Primary` column (hover fill still shows); design says "whole row is a link".
2. ColumnWidth/Align: design has `align` start|end only; code has Start/Center/End/Stretch/Baseline. Design `width` "Relative, never in pixels" — code matches (Narrow shrink-to-content, Wide 2/5).
3. Table `Low` hiding: matches design (hidden in regular, and compact cards show only primary + high), but the table.tsx banner says "regular, a Low column hides" which omits that it is below 840, i.e. also compact.
4. DescriptionList: design/Kit1 say a compact box puts label above value, and code does, but code also puts the label BESIDE the value from 520 px when `columns: 1` (not in the design).
5. Selection bar: design shows "2 selected" with actions; code adds a "Clear selection" button, and the select-all head checkbox is not in the design's props.
6. Table `sort`/`selection`/`page` are binds the view owns (design: `sort · onSortChange`, `selectable` boolean, `pagination` object); no `rowKey`: ids come from each `tableRow.id`.
7. ListItem: design has `leading` as Avatar | icon and `onClick`; code has separate `icon` plus `leading` (leading outranks) and `press`.
8. Design "no inputs inside cells" is not enforced by code; a button in a cell is used (team.ista, Kit4 allows).
9. Design Kit1: `loading` "Shows the component's own loading state"; code: list's placeholder lines vs table's pulsing cell rows differ by component (as described).
