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
- **Icons:** lucide-react. `values/icon/icon.schema.ts` is one curated list of lucide names, generated as ista `enum Icon` (`values/icon/icon.ista`); `values/icon/icon.tsx` draws one. It grows in the kit, never in an app.
- **Interactive parts** (menus, dialogs, select, date picker, tabs, tooltips, radio/checkbox groups) use react-aria-components, as chysta does.
- **AppShell** is the platform's frame (navigation is the host's), drawn in platform React with the kit's styles; not a schema component. A view's root is a `Page`.
- **One `Tone`** (`Neutral, Info, Success, Warning, Danger`) taken whole by every component with a tone (the kit has five subsets).
- **One `Option`** `{ value: String, label: String, description: String?, icon: Icon? }` for Select, RadioGroup, CheckboxGroup, SegmentedControl, Steps, Tabs (the kit has six shapes); option groups are `{ group, options }`.
- **Every input binds `value`** (Checkbox and Switch too, never `checked`).
- **No `id` prop for tests**: a node's path identifies it. (A table row's `id` is its record's id, which a selection holds: data, not a test handle; React reserves `key` as a prop name.)
- **Select's server search** (`loadOptions`) is a `search: Bind<String>` the view feeds into a `query` that yields its `options`.
- **FileUpload** binds a `String` (`Array<String>` when multiple): its React side uploads the picked file through `kit/files.ts`'s store and binds what the store returns. The store is faked (a data URL / object key), one seam to replace later.
- **No validation in the kit.** Inputs and forms are presentational: an input takes an optional `error: String?` shown under it and nothing decides it but the view's code. `min`/`max` clamp a number or date input, `maxLength` stops typing at the limit; no `required` logic (a `required` prop only draws the mark). `Form` is a layout: its children (fields, Sections, Separators) in 1–2 columns, an `actions` slot, and `errors: Array<String>` (form-wide messages) shown above; no `onSubmit`, no `validate`. A form's buttons are ordinary buttons whose actions `calls` the process. P1's checks gate (`checks`, `Blocked`, React-derived errors) is removed.
- **`confirm` is a wrapper, not a prop:** `press: confirmed("Delete this?", call(remove, id))` works for every pressable.
- Kept as in the kit though overlapping: Breadcrumbs beside Page.back, standalone Pagination, Spinner beside `loading`, Checkbox beside Switch, SegmentedControl beside Tabs.

## 2. Shared machinery (one home each)
- **Shared types** in `values/<name>/`: `tone`, `size` (a control's size and a container's gap), `span`, `align`, `icon`, `option` and `optionGroup` (`enumOf`/`structOf` schemas, their ista generated beside them). **Every input's props** come from `field(value)` (`inputs/field/field.schema.ts`: label, the bound value, help, error, required, disabled, readOnly, span), spread into its schema. A component never re-declares one.
- **Slots are children:** one prop kind, `nested()`, for every prop holding components (Page.actions, Page.status, Card.actions, Card.footer, Section.actions, Dialog.actions, EmptyState.action, Alert.action, Menu.trigger, …), `nested({ trailing: true })` for the one taken as the trailing block. Each is `Array<Node<E>>` in ista, encoded and routed alike (`/actions/0/press`); the renderer has one path for all of them (text, events). Constructors take the non-trailing ones as named parameters.
- **Field frame** (`inputs/field/field.tsx`): one React `Field` (label with required mark, control, help replaced by error) wraps every input; `LabelledControl` for a control drawn before its own label (checkbox, switch); `fixed(frame)` (disabled or read only); `inputLine` an input's text line. Inputs supply only their control. **Titled containers** draw their header with `layout/titled-header.tsx` `TitledHeader`.
- **Size classes** are CSS container queries (`compact` < 520 ≤ `regular` < 840 ≤ `wide`) set on Page body, Section, Card, Dialog and Grid cells; no prop, no JS.
- **Rows and items are children,** each closing over its own record: a row's press is its own Action. Table rows have an `id: String`, their record's, so selection binds an `Array<String>` of ids; the bulk-action bar is the Table's `selectionActions` slot, shown while a selection exists.
- **Toast** (`kit/toast.ista`): `toast(message, tone = Neutral, duration = ToastDuration.Short)` over the extern `showToast(message, tone, duration)`, bound only by the browser's host from the page's externs (`platform/web/toasts.ts` `toastsOf`, which shows it at once, one-shot, nothing kept in `Output`, and drops it after its duration but a `Danger` one). View code calls it from a handler (§3). The view instance reports a refused input through it as a `Danger` toast; `Output.refused` is removed. `ToastDuration` is a kit enum (`kit/toast.schema.ts`).
- **No literals:** `kit/style-literals.test.ts` refuses hex/rgb/hsl colours, px lengths and font names in every component file.

## 3. Async handlers and modals
- **`run(handler)`** builds an `Action<E>` from an `async` lambda written in the view's setup beside its `state()` calls. It may set states, call/query its process, and `await`.
- **The view instance runs a pressed handler as a task of its own** (`start`, spec §16), so its receive loop keeps serving inputs; it sends an `Output` after each step of the task that changed a state.
- **`await modal(view, props) -> E?`** spawns a child view instance in the same browser; the platform draws it as the kit's Dialog over its parent's pane. Its `respond` resolves the await; closing it gives `none`. **One parent protocol:** the parent side of show.ista (Started, Ask, Call, Did) is generalized so a process or a view serves it; a view forwards its child's calls and queries to its own process. The child's place names its parent view, so the platform knows the pane it covers.
- **`await confirm(title, description, confirmLabel, danger) -> Bool`** is a kit view shown through `modal`; `confirmed(question, action) -> Action<E>` in `kit/action.ista` builds a `run` that confirms, then performs `action`.
- Proved: `research/async-handler-probe.md` (handler as a task beside the receive loop, its steps waking a redraw).

## 4. Contracts the parallel phases code against (fixed by P2a)
- ista: the action builders are `responds(value)` and `calls(fn, arg)` (P2a: named for the action they make, since the handler effects below take the same parameters and ista can't overload on the result); `run(handler: inert ista async fn() -> Unit) -> Action<E>`; inside a handler, effects are plain calls: `await call(fn, arg) -> R` runs a process function, `respond(value)` answers the code awaiting the view, `await perform(action)` does what an Action does (so `confirmed` is `run { if await confirm(q): await perform(action) }`); `modal<P, R>(view: sendable fn(P) -> Node<R>, props: P) -> R?` (async); `confirm(...) -> Bool` (async); `confirmed<E>(question: String, action: Action<E>) -> Action<E>`; `toast(message, tone, duration)` (`kit/toast.ista`, over the browser's extern `showToast`); prop kinds `value | bind | action | nested`.
- Schema helpers: `kit/props.ts` `bind(value, { optional })`, `action({ optional })`, `nested({ trailing })`; `kit/ista-types.ts` `int`, `enumOf`, `structOf`, `istaType`; `inputs/field/field.schema.ts` `field(value)`; `values/*` `tone`, `size`, `span`, `align`, `icon`, `option`, `optionGroup`.
- React frames (owned by P2c, imported by every partition, never re-made):
  - `inputs/field/field.tsx` `Field`, `LabelledControl`, and `inputs/field/control.ts` `controlClass` (a typed control's look);
  - `overlays/overlay.tsx` `Overlay` (react-aria's popover in the kit's look; `floatingClass` for a floating box that isn't one) and `overlays/dialog-frame.tsx` `DialogFrame` (title, description, close, scrolling body, actions; size Sm/Md/Lg; a full-screen sheet below `sm`);
  - `actions/actions-row.tsx` `ActionsRow` (align, `overflow` folding into More, never the primary; reverse stack when compact), `actions/button/button.tsx` `buttonClass(variant, size)`;
  - `actions/menu/menu.tsx` `MenuFrame` (a menu from any trigger) beside the Menu, MenuItem and MenuGroup components; a Menu's trigger is a Button with no `press` (its press is optional for that);
  - `navigation/pagination/pagination.tsx` `Pager` beside the Pagination component; `content/empty-state/` the EmptyState component a Table or List holds in its `empty` slot;
  - `kit/size-class.ts` `SIZE_CLASS`, set by Page body, Section, Card, Dialog and Grid cells (`@regular:` from 520, `@wide:` from 840, compact below, styles/kit.css);
  - `values/tone/tone.ts` `toneColours` (text, fill, wash, border per tone), the only way a component colours a tone.
- A nested `Child` carries the `node` it draws, so a container may read it (an actions row finds its primary).
- The platform's observable state (a screen's outputs, toasts, the browser's views) is nanostores' atoms, never a hand-rolled listener set.
- Ownership: `values/icon/icon.schema.ts` (+ Icon enum), `components.ts` (`GROUPS`, `TYPES`), `drawing.tsx` (`UIS`), `styles/` belong to the lead after P2c; a partition adds its own lines only (icons it needs, its registry lines). A contract change goes to the lead, who decides and tells every running partition.
