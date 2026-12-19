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

Process: a sequential structural phase (P2) first, since every later phase builds on its styles, prop groups, slots and the redesigned 16. Then P2b and four P3 partitions run in parallel, each in its own worktree: they share only the two registries (`components.ts`, `drawing.tsx`, one line per component), which the lead merges; P2b owns the kernel and view-instance, no P3 touches them. P4 last. Every phase gets review and QA; the merge review is mandatory (parallel work). Design: `kit-design.md`; spec: `research/kit-catalog.md`.

## P2 · Foundations and the 16 redesigned
Scope: kit-design.md §1 (styles, lucide, react-aria, Tone, Option, value binds, AppShell in platform) and §2 (prop groups, slots, Field frame, Form-scoped gate, container queries, actions with an argument, toast). The shipped components redesigned to the catalog: TextInput and TextArea (from TextField), NumberInput, DatePicker, Switch and Checkbox (from Toggle), Button (variant, size, icon, loading, submit), Badge, Stat, Text, Card, Section, Row, Stack (from Column), Table and its rows (columns with priority/align/width; sort, selection and pagination binds; rows stay children), Avatar (PersonName folded in: `person: PersonId`, name from the platform's profiles), When. Leave, the test apps and their tests migrated.
Acceptance:
- No colour, font or spacing literal in any component's React; every one reads chysta's tokens through theme utilities.
- No input, tone, option or field prop declared twice: grep finds each of `label`, `help`, `required` in `fieldProps` only.
- A slot prop routes events (`/actions/0/press`) and renders; a test per kind.
- Container queries switch a Card's padding and a Table's compact form at 519/839 px (React test).
- A failed Form submit shows the error summary; a submit button outside the erroring Form is not blocked (test).
- Leave and the test apps behave as before; their slow tests pass.

## P2b · Async handlers and modals
Scope: kit-design.md §3.
Acceptance:
- A `run` handler sets a state, awaits a query, sets another; each change is drawn while it runs, and inputs keep being served meanwhile (test drives an edit during the await).
- `await modal(view, props)` shows the child as a Dialog over the parent pane; its respond resolves the await; closing gives `none`; its call reaches the parent view's process.
- `confirm` resolves true/false; a pressable's `confirm` prop presses only on yes.
- A reload of the page while a modal is open keeps the parent's state (view state is the instance's).

## P3a · Layout, text and actions
Scope: Page, Grid, Separator, Heading, Caption, Link, Code, IconButton, Actions, Menu (with MenuItem), Tooltip, per the catalog and kit-design.md.
Acceptance: each component's catalog props, variants, states and children rules are in its schema; its React honours its size-class table row; a React test per component; Actions folds past 3 into More, Page past 3 into More, compact stacks.

## P3b · Inputs and form
Scope: Form, Select (single, multiple, searchable, creatable, server search via a query), RadioGroup, CheckboxGroup, SegmentedControl, FileUpload (faked store).
Acceptance: as P3a's; Form columns 1–2 collapse to 1 in compact; Select's search reaches a view query and redraws options; FileUpload binds the store's string.

## P3c · Data
Scope: List, DescriptionList, AvatarGroup, Timeline, EmptyState.
Acceptance: as P3a's; List and DescriptionList follow their compact forms.

## P3d · Feedback and navigation
Scope: Alert, Progress, Spinner, Steps, Tabs and TabPanel, Dialog (a component bound to `open`), Breadcrumbs, Pagination, and the renderer's toasts.
Acceptance: as P3a's; a Dialog closes through its bind; Tabs selects by bind; toasts expire (short 4 s, long 8 s; danger stays).

## P4 · The K7 example
Scope: the catalog's purchase-review screen (§3) as a view in views-test-app, with a process behind it (approve, reject with a reason through `modal`).
Acceptance: it renders at 375, 768 and 1280 px matching the catalog's description at each width (happy-dom with container sizes, plus a dev-server check by the human); reject asks for a reason in a modal and the process receives it.
