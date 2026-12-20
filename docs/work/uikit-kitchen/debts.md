---
description: uikit-kitchen debts filed by reviews — read before changing the platform's Chat page, the kit's React-level surface, its choice inputs or the showcase's enum-backed fields
status: active
applies_to: examples/hosted-app
last_verified: 2026-12-20
last_updated: 2026-12-20
tags: [uikit, platform, showcase, debt]
---
# uikit-kitchen debts

- [x] D1 (p3a review) · The platform drew kit lookalikes: the kit's views take generated nodes, so the platform's Chat page hand-rolled a page header, a heading, an empty state and a badge. Paid in p3a: the kit's frames take React nodes (`PageFrame`, `EmptyStateFrame`, `BadgeFrame`, `HeadingText`), its own views draw through them, and the Chat page draws through them too.

## D2 · Choice inputs bind `String` only, so every enum-backed choice is hand-mapped (p3b review)
The kit's choice inputs (`singleSelect`, `radioGroup`, `segmentedControl`, `tabs`, `checkboxGroup`)
take `Option{value: String}` and bind a `String` state. An app choosing among an enum therefore
writes `key`/`label` getters, an `all` array and a `parse` per enum (showcase: `purchase/request.ista`
`Outcome`; `requests/requests.ista` `Status`), and either parses at the view's edge (purchase) or lets
the string key cross into the process and compares `.key` there (`Shown.status: String?`). Two
answers to one problem in one app, forced by the kit (clean-dev: no-double-standards, step-back:
make illegal states unrepresentable).
Direction: a typed choice (options carrying the value, the input binding `T`), or one helper that
derives options and parsing from an enum's variants; then both pages use it. Possibly a language
gap first (no enum variant names as text): surface it as a spec simplification if so.

- [x] Paid in p5: an option and every choice input are generic in their value `V` (`choiceValue` in the kit's schemas; a `String` by default), which crosses as its JSON and goes back to its state as that JSON, so `Shown.status` is a `Status?` and the review's choice an `Outcome?`, with no key or parse per enum. Each enum keeps its labels (screen text, "In review") and the list of variants it offers, which the language can't list for it.

## D3 · A view that responds nothing can't open as a modal (p3b)

- [x] appkit's `modal` needs a `Decodable` response, and `Never` is none. The showcase's Requests list opens the review through
`reviewInModal` (purchase/requests-list.ista), typed `Node<Status>` only to fit. Direction: `modal`
takes `Node<Never>` views and answers none when they close, or `Never` decodes from nothing. Paid in p5: `Never.fromJson` (std json) reads no value, so `modal` opens a `Node<Never>` view and answers none; `reviewInModal` is gone.

## D4 · The showcase's requests are held per page process (p3b)

- [x] The showcase's requests are held per page process (`ista const`, one value per context),
so the Requests page (and the review it opens) and the Purchase request page each hold their own copy,
and a decision on one page doesn't show on the other. Direction: keep them in an appkit table
(contract/tables), as leave keeps balances, so every page reads one store. Paid in p5: the app's `requests` table, seeded by `init`; the rules (`_found`, `_decideOn`) are pure and tested apart from it, the table through the host.

## D5 · knip: `MenuPage` exported but unused (found in p5)

- [x] `platform/web/shell.tsx` exports the `MenuPage` interface, which nothing imports, so `knip` fails (from p3a's shell). Direction: drop the `export`. Paid in p4 (made local).

## D6 · A table's sort names its column by index (merge review)
`TableSort.column: Int` makes a process that sorts (showcase `purchase/request.ista` `_compared`: `3` is
the amount) know the view's column order: the contract carries layout, not meaning, and reordering the
view's columns silently sorts by the wrong field. Direction: the column's sort key generic in the
table (the `TypeParam` mechanism P5 built for choices), so a process matches on its own enum.

- [x] Paid in p6: a column's `sortBy: K?` and `TableSort<K>{by: K}` (records/table/sort-key.ts); the showcase sorts by its `RequestOrder`, the kitchen by its `SortedBy`.

## D7 · A page that loads nothing still writes props and a load (merge review)
appkit `pages.page` takes `load` always, so kitchen (`shelf.ista` `NoProps`, `shelfPage`) and showcase
(`requests-list.ista` `RequestsProps`) each invent an empty struct and a trivial load. Direction: one
appkit form for a page with no props; both apps use it.

- [x] Paid in p6: appkit's `page(viewer, view, serves)` and `modal(view, title, …)` take a view of no props; the kitchen's `NoProps`/`shelfPage` and the showcase's `RequestsProps`/`ReasonProps` are gone.

## D8 · `Steps` is generic in a value it never reads (merge review)
`Steps<V>` takes `Option<V>` but binds `current: Int`, so `V` is a phantom an app must still pick
(onboarding's `Option<Stage>`). Direction: steps take an option's text only (label, description, icon).

- [x] Paid in p6, the other way round: `current` binds the current step's value `V`, as a picker's choice does, so `V` is read; Onboarding binds its `Stage`, a purchase request its `ApprovalStage` (moving along them through `ordered.ista`).

## D9 · The showcase writes times as ISO text (merge review)
`Request.submitted`, `Happened.time`, `neededBy` are `String`, sorted lexicographically
(`_recent`), written by `time.now().toString()`. Direction: std `time` types in the model, text only
at the screen.

- [x] Paid in p6: `submitted` and `Happened.time` are `Time`s, sorted as times, shown through `dayOf` (dates.ista) or handed to the Timeline as its ISO instant. `neededBy` stays the DatePicker's ISO date text: a picked date has no std type (`DateTime` is a wall-clock reading with a time).
