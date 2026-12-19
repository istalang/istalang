---
description: uikit-schema plan — process and phases
status: active
last_updated: 2026-12-19
---
# uikit-schema plan

Process (P1, done): one structural phase, forked, with review then QA; its phase review sees the whole diff, so the merge review is skipped. One phase because generator, kernel and the moved components only work together; new standardized components come as later tasks/phases.

Design: `design.md`. Proof of the kernel: `research/encoder-probe.md`.

## P1 · Schema, generator and the 16 components moved
Scope: design.md §1–§7 in full; old component code removed in the same phase. Commits: the pure move of reactive/ and mount into uikit/kit first, then kernel, generator and components, then the deletions.

Acceptance:
- Every component in design.md §6 but `when` has a schema, a committed generated `.gen.ista` and a React view in its own folder; no other hand-written ista per component. A test regenerates and diffs.
- `ista/appkit/components/`, `ista/contract/screen.ista`, `platform/components/` are gone; `grep -r "draw(" ista/` finds no component drawing.
- Leave and the test apps behave as before: their slow tests (`show.slow.test.ts`, `app.slow.test.tsx`) and the React view tests pass, changed only for the drawing's shape, event paths and the call-site changes of design.md §2.
- Kernel ista tests (successor of mount.test.ista): event routing through children, a computed component, `when` hidden (no child evaluated, events refused), refusals; `hosted-app:check`/`test` run them.
- A `checks` button is disabled in React while an input in its pane shows an error (test).
- Deleting a schema's prop fails the build both in ista (a view still passing it) and in TS (its React view); a component missing from the renderer table fails typecheck.
- architecture.md and the hosted-app README describe the new layout; `npm run verify` passes.

## The full kit (P2–P4)

Process: two sequential structural phases first, P2a (machinery and contracts, today's looks kept) then P2c (chysta's look and every shared React frame), since every later phase builds on them and kit-design.md §4's contracts must exist before parallel work. Then P2b and four P3 partitions run in parallel, each in its own worktree, coding only against §4's contracts and frames; they add only their own lines to the registries and icon list, which the lead merges; P2b alone touches the kernel and view-instance. P4 last. Every phase gets review and QA; the merge review is mandatory. Design: `kit-design.md`; spec: `research/kit-catalog.md`. Proofs: `research/encoder-probe.md`, `research/async-handler-probe.md`.

## P2a · Kit machinery, contracts and renames
Scope: kit-design.md §1's structural parts (Tone, Option, value binds, no validation: `checks`/`Blocked`/derived errors removed, inputs take `error`, clamps), §2 (prop groups, `nested` prop kind replacing children, Table row keys and selection slot, toast extern with `refused` moved to it, the no-literals lint rule), §4's ista contracts as signatures (`run`, `modal`, `confirm`, `confirmed` declared; their bodies P2b's), lucide and react-aria installed. The shipped components renamed and reshaped to their kit props with today's styling: TextInput and TextArea (from TextField), NumberInput, DatePicker, Switch and Checkbox (from Toggle), Button (variant, size, icon, loading), Badge, Stat, Text, Card, Section, Row, Stack (from Column), Table and its rows, Avatar (PersonName folded in), When. Leave, the test apps and their tests migrated.
Acceptance:
- Each of `label`, `help`, `required`, `error` is declared once, in `fieldProps`.
- A nested prop that isn't the trailing block routes events (`/actions/0/press`) and its inputs appear in `textOf`.
- A NumberInput clamps to min/max; a TextInput stops at maxLength (React tests); no validation code remains (grep `Blocked`, `checks`).
- A refused input reaches the browser's toast extern as Danger.
- The lint rule fails on a hex colour in a component (test).
- Leave and the test apps behave as before; their slow tests pass.

## P2c · chysta's look and the shared frames
Scope: kit-design.md §1's styles (chysta's copies, token roles), container queries, and §4's React frames: Field, Overlay, DialogFrame, ActionsRow, Pagination, EmptyState, and the Menu and MenuItem components; the P2a components restyled onto them.
Acceptance:
- No literal in any component (the P2a lint rule passes over every one).
- Page body, Section, Card, Dialog and Grid cells set the size-class container (React test on the class/attribute; real widths checked by the human on the dev server).
- Each frame has a React test; Table uses Pagination, EmptyState and Menu from the frames.

## P2b · Async handlers and modals
Scope: kit-design.md §3, the bodies of §4's ista contracts. First, extend the async probe to a write made before the handler's await being drawn on its own (unproved: the probe only woke at the handler's end).
Acceptance:
- A `run` handler sets a state, awaits a query, sets another; each change is drawn while it runs, and an edit made during the await is served (test).
- `await modal(view, props)` shows the child as a DialogFrame over the parent's pane; its respond resolves the await; closing gives `none`; its call reaches the parent view's process through the one parent protocol.
- `confirmed(question, action)` performs `action` only on yes.
- Reloading the page while a modal is open keeps the parent's state.

## P3a · Layout, text and actions
Scope: Page, Grid, Separator, Heading, Caption, Link, Code, IconButton, Actions (on ActionsRow), Tooltip, per the catalog and kit-design.md.
Acceptance: each component's catalog props, variants, states and children rules are in its schema (as amended by kit-design §1); a React test per component; Page and Actions fold past 3 into More.

## P3b · Inputs and form
Scope: Form (layout: columns 1–2, actions, errors), Select (single, multiple, searchable, creatable, server search via a query), RadioGroup, CheckboxGroup, SegmentedControl, FileUpload (faked store).
Acceptance: as P3a's; Select's search reaches a view query and redraws its options; FileUpload binds the store's string.

## P3c · Data
Scope: List, DescriptionList, AvatarGroup, Timeline.
Acceptance: as P3a's.

## P3d · Feedback and navigation
Scope: Alert, Progress, Spinner, Steps, Tabs and TabPanel, Dialog (the component, bound to `open`, on DialogFrame), Breadcrumbs, the browser toast host.
Acceptance: as P3a's; a Dialog closes through its bind; Tabs selects by bind; toasts expire (short 4 s, long 8 s; danger stays until closed).

## P4 · The K7 example
Scope: the catalog's purchase-review screen (§3) as a view in views-test-app, with a process behind it (approve; reject with a reason asked in a `modal`).
Acceptance: it renders with the catalog's components and nesting; reject asks for a reason in a modal and the process receives it; the human checks it at 375, 768 and 1280 px on the dev server.

## P5 · Merge-review cleanup
Added on autopilot after the merge review (nuhe, r31): structural, no behaviour change. Scope: every must-fix, correctness, integration and doc point of the merge review, and both debts it filed:
- one parent-side child lifecycle in parent.ista (start and end a child; show.ista and handlers.ista use it);
- one owner for each leaf piece: `CloseButton`, one overflow trigger, the Spinner part (Button, uploader), `OptionLabel` for every option drawn (Steps, Tabs, SegmentedControl), the choice row, a list-toggle helper, `justifies` in values/justify, `focusRing` and `elementsOf` imported, DialogFrame on `TitledHeader`, one `clamp`;
- `paging()` prop group spread by Pagination and collections;
- group tests moved beside their groups, phase names dropped;
- `Column.width` drawn; `Priority`/`Sort`/`Column` renamed `ColumnPriority`/`TableSort`/`TableColumn`;
- screen protocol (Output, Covering, Input) and the toast extern key derived from the generator (no hand-written TS mirror);
- design.md §5, tsm.json's comment, kit-design §4 (leaf-piece owners) brought up to date.
Acceptance: the merge reviewer re-approves; grep finds one definition for each item above; all checks and the hosted-app suite pass. Review: yes. QA: no, the hosted-app suite covers behaviour and the change is structural.
