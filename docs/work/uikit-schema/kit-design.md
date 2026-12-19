---
description: final state of the full uikit (49 kit components on chysta's tokens, async handlers and modals) — read before adding or changing a uikit component
status: active
applies_to: examples/hosted-app
last_updated: 2026-12-19
---
# The full kit

Builds on design.md (schema → generated ista, kernel, renderer). **The component spec is `research/kit-catalog.md`** (the design kit's pages, verbatim); this file states only where we depart from it and the shared machinery. Where the catalog and this file disagree, this file wins.

## 1. Departures from the kit (decided with the human)
- **Looks:** chysta's tokens, not the kit's colours and fonts. `uikit/styles/` holds verbatim copies of chysta's `tokens.css`, `theme.css`, `motion.css` and its brand `brand.css` (source: `wisdomise/chysta/packages/libs/shared-components/src/styles/`, `packages/libs/brand/generated/brand.css`), each with a "copied from" banner, edited never; the page imports them as chysta's `page.css` does. Kit roles map to tokens: primary action → `accent`; tones → `status-*`/`success-*`/`warning-*`/`danger-*`; text → `ink-1..4`; borders → `hairline*`; surfaces → `canvas`/`panel`/`surface-container*`; floating shadow → `shadow-popover`/`shadow-dialog`. No hex value in a component.
- **Icons:** lucide-react. `kit/icon.ts` is one curated list of lucide names, generated as ista `enum Icon`; it grows in the kit, never in an app.
- **Interactive parts** (menus, dialogs, select, date picker, tabs, tooltips, radio/checkbox groups) use react-aria-components, as chysta does.
- **AppShell** is the platform's frame (navigation is the host's), drawn in platform React with the kit's styles; not a schema component. A view's root is a `Page`.
- **One `Tone`** (`Neutral, Info, Success, Warning, Danger`) taken whole by every component with a tone (the kit has five subsets).
- **One `Option`** `{ value: String, label: String, description: String?, icon: Icon? }` for Select, RadioGroup, CheckboxGroup, SegmentedControl, Steps, Tabs (the kit has six shapes); option groups are `{ group, options }`.
- **Every input binds `value`** (Checkbox and Switch too, never `checked`).
- **No `id` prop**: a node's path identifies it.
- **Select's server search** (`loadOptions`) is a `search: Bind<String>` the view feeds into a `query` that yields its `options`.
- **FileUpload** binds a `String` (`Array<String>` when multiple): its React side uploads the picked file through `kit/files.ts`'s store and binds what the store returns. The store is faked (a data URL / object key), one seam to replace later.
- Kept as in the kit though overlapping: Breadcrumbs beside Page.back, standalone Pagination, Spinner beside `loading`, Checkbox beside Switch, SegmentedControl beside Tabs.

## 2. Shared machinery (one home each)
- **Prop groups** in `kit/`: `fieldProps` (label, help, required, disabled, readOnly, span) spread into every input's schema; `tone`, `option`, `icon`, `span`, `size` schemas. A component never re-declares one.
- **Slots:** besides the one trailing `children()`, a schema may declare named `slot()` props (Page.actions, Page.status, Card.actions, Card.footer, Section.actions, Dialog.actions, EmptyState.action, Alert.action, Menu.trigger, …), each `Array<Node<E>>` in ista, encoded and routed like children (`/actions/0/press`). Constructors take slots as named parameters.
- **Field frame:** one React `Field` (label with required mark, control, help replaced by error) wraps every input; inputs supply only their control.
- **Validation and the checks gate** stay React's (design.md §4). `Form` scopes the gate: its submit buttons are blocked while one of its fields shows an error; after a failed submit it shows the error summary linking to fields. A button outside any Form keeps today's pane-wide gate.
- **Size classes** are CSS container queries (`compact` < 520 ≤ `regular` < 840 ≤ `wide`) set on Page body, Section, Card, Dialog and Grid cells; no prop, no JS.
- **Actions with an argument:** a row or item press carries its key: `Action<E>` built by `respond`/`call`/`run` may take the pressed item's key (`press(row)`), routed as `/children/3/press`.
- **Toast:** `toast(message, tone, action?)` called from view code (a handler, §3) appends to the view's `Output.toasts`; the renderer shows and expires them.

## 3. Async handlers and modals
- **`run(handler)`** builds an `Action<E>` from an `async` lambda written in the view's setup beside its `state()` calls. It may set states, call/query its process, and `await`.
- **The view instance runs a pressed handler as a task of its own** (`start`, spec §16), so its receive loop keeps serving inputs; it sends an `Output` after each step of the task that changed a state.
- **`await modal(view, props) -> E?`** spawns a child view instance in the same browser, as `show` spawns views from processes; the platform draws it as a Dialog over its parent's pane. Its `respond` resolves the await; closing it gives `none`. Its calls and queries are forwarded up to the parent view's process.
- **`await confirm(title, description, confirmLabel, danger) -> Bool`** is a kit view shown through `modal`. The `confirm` prop of a pressable is sugar for `run` wrapping `confirm` before its action.
