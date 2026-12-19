---
description: decisions the lead made on the human's behalf during uikit-schema's autopilot — read to review them
status: active
last_updated: 2026-12-19
---
# Decisions made on autopilot

## Action builders renamed `responds` / `calls`
- **Question:** handler effects `respond(value)` / `call(fn, arg)` clash with the action builders of the same names and parameters (ista can't overload on result type).
- **Decided:** builders are `responds(x)` / `calls(fn, arg)` (`button("Send", calls(sendRequest, request))`); handlers use `respond` / `await call`. (Approved by the lead just before autopilot; recorded here.)
- **Alternatives:** keep builders, handlers write `await perform(call(f, x))` (longer in every handler).
- **Shows in:** kit-design.md §4, every button call site.

## P2a's debts paid inside the task
- **Question:** P2a's reviewer filed Q253 (two hand-rolled observable stores) and Q254 (three optional-prop witness pairs) in tracker.md; the task's rule is that no debt outlives it.
- **Decided:** P2c pays Q253 (it owns the toast UI and touches platform/web), P2b pays Q254 (it owns kit/component.ista's neighbours). Each ticks its row.
- **Alternatives:** a cleanup phase at the end (more branch overhead); leaving them in tracker.md (breaks the rule).
- **Shows in:** P2c and P2b reports.

## Q255: children rules stay untyped
- **Question:** P3a's reviewer: schemas can't state which components a slot holds, nor Link's `href` xor `press`. Narrow slot types (`nested({ of })`) or leave the rules to apps?
- **Decided:** leave them to apps, documented in kit-design §1 and each schema's banner (the human dropped all validation logic from the kit; same spirit).
- **Alternatives:** `nested({ of: [...] })` generating `Array<Button<E>>` etc. — breaks `Computed<C>` children and costs generator code.
- **Shows in:** kit-design.md §1; tracker row removed.

## Q256: one columns frame, built by P3b
- **Question:** Grid (P3a), Form (P3b) and DescriptionList (P3c) each restate "columns reduced by size class" and the full-span cell.
- **Decided:** P3b, still running and owning Form, updates from the task branch and extracts one frame (columns → classes, span read once) that all three draw through.
- **Alternatives:** a cleanup phase after P3 (branch overhead); P4 (mixes cleanup into the example).
- **Shows in:** P3b's report.

## P2b's modal-instance debt paid in P2b
- **Question:** a done modal's view instance stays idle in its browser's store until its opener is forgotten (no browser-side `retire`).
- **Decided:** P2b's dev binds the end of a browser-spawned instance and pays it before merging (it holds the context; a later phase would re-learn it).
- **Alternatives:** carry it to P4 (unrelated scope); a cleanup phase (overhead).
- **Shows in:** P2b's report and its debts.md line.

## "A handler awaits a query" read as awaiting a call
- **Question:** P2b's acceptance said a handler awaits a query; queries are reactive state a view draws, not an awaitable effect.
- **Decided:** a handler awaits `call(fn, arg)`, which runs any function its view is served (query functions included); no separate awaitable query.
- **Alternatives:** an `await ask(query)` effect duplicating `call` (no double standards).
- **Shows in:** appkit views/handlers.ista; P2b's tests.

## Select: creatable implies searchable
- **Question:** P3b QA: a `creatable` Select of ≤ 8 options draws no text box, so nothing can be created.
- **Decided:** `creatable` implies searchable (as `loadOptions` does in the catalog).
- **Alternatives:** ignore `creatable` unless searchable (a silent no-op prop).
- **Shows in:** list-picker.tsx's one searchable decision.

## Sections and Separators span a Form's or Grid's whole row
- **Question:** P3b QA: the catalog allows Section and Separator in a 2-column Form but gives them no `span`.
- **Decided:** a Section or Separator in a Form or Grid always takes the whole row, drawn so by the one `Columns` frame; no `span` prop added to them.
- **Alternatives:** a `span` prop on every component (more surface for a case with one answer).
- **Shows in:** layout/grid/columns.tsx.

## Select and FileUpload split in two
- **Question:** `select` is an ista keyword, so a `select(...)` constructor can't exist.
- **Decided:** SingleSelect + MultiSelect (one React picker), FileUpload + MultiFileUpload; the single/multiple choice is the component, not a flag.
- **Alternatives:** rename to `picker(...)` with a `multiple` flag (a flag changing the bind's type).
- **Shows in:** inputs/choices/select/, inputs/upload/.

## Display-only binds: `shows(reactive)` instead of changing Steps
- **Question:** P4: Steps.current is a `Bind<Int>`; K7 shows a process stage it doesn't own. Mirror it into a state, or split Steps into `current: Reactive<Int>` + `pick: Bind<Int>?`?
- **Decided:** a generic read-only bind `shows(value: Reactive<T>) -> Bind<T>` in the kit (edits refused); Steps unchanged.
- **Alternatives:** mirroring into a state (derive-don't-mirror violation); two props for one value on Steps.
- **Shows in:** uikit/kit/state.ista, the K7 view.

## P4's two kit debts paid in P4
- **`shows()` on inputs:** limited by contract to components that offer no edit themselves; an input shown read-only uses `readOnly: true`. Alternative (renderer detects a shown bind) changes the bind's wire shape for one case.
- **`error` that comes and goes:** every input's `error` becomes `Reactive<String?>` (default none), so a `State<String?>` drives it. Alternative (refusals only in the form's `errors`) would leave field errors unusable for live checks.

## A cleanup phase P5 after the merge review
- **Question:** the merge review found duplicated leaf UI pieces across partitions, two copies of the parent lifecycle, hand-mirrored protocol TS, and filed two debts.
- **Decided:** all of it is fixed in a new structural phase P5 (review yes, QA skipped: the hosted-app suite covers behaviour), then the merge reviewer rechecks.
- **Alternatives:** fix in the task worktree myself (too large for the lead's context); defer to todo.md (no debt may outlive the task).
- **Shows in:** plan.md § P5.
