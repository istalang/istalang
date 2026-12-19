---
description: uikit-schema final state — components declared once as zod schemas, ista structs/constructors/codecs and React types generated from them; read before touching hosted-app's uikit
status: active
applies_to: examples/hosted-app
last_updated: 2026-12-19
---
# UIKit: one schema per component

## 1. Source of truth
Each component is declared once, in `uikit/<component>/<component>.schema.ts`:

```ts
export const button = defineComponent('Button', {
  label: z.string(),
  tone: tone.default('Neutral'),
  checks: z.boolean().default(true),
  press: action(),
});
```

- A prop is **Reactive** unless marked: `bind(T)` (an input's value, `Bind<T>`), `children()` (the trailing block), `action()` (`Action<E>`). At most one `children()` per component.
- Shared value types (`tone`) are declared once in `uikit/kit/` as zod (`z.enum`), generated as ista enums.
- Constraints React enforces are plain props (`required`, `min`, `max`).

## 2. ista: the struct is the component
The generator (`uikit/kit/generate.ts`) writes, per component, `uikit/<component>/<component>.ista` (gitignored), and nothing else:

```ista
struct Button<E> { label: Reactive<String>, tone: Reactive<Tone>, checks: Reactive<Bool>, press: Action<E> }
fn toJson<E>(self: Button<E>) -> Json: encodeComponent("Button", self)
fn handle<E>(self: Button<E>, path: Array<String>, value: Json) -> Handled<E>: handleComponent(self, path, value)
fn button<E>(label: Reactive<String>, press: Action<E>, tone: Reactive<Tone> = Neutral, checks: Reactive<Bool> = true) -> Node<E>:
  Button{label, tone, checks, press}
```

- The constructor keeps today's call syntax: required props positional, defaults after, `children` last as `fn() -> Children<Node<E>>` so `card("Leave") {[ … ]}` stays; it flattens children (`Children<T> = None | T | Array<Children<T>>`).
- A component is generic over `E` (what its view responds) only when it has an `action()` or `children()` prop; otherwise its constructor gives `Node<Never>`.

Hand-written kernel (`uikit/kit/*.ista`), generic, written once:
- `trait Component<E> extends Inert { toJson, handle }`, `type Node<E> = any(Component<E>)`; a `Computed<C>` of a component is one (evaluated when encoded or handled).
- `trait Prop<E> { toJson, handle }` met by `Reactive<T>` (value), `Bind<T>` (value; an edit at its path sets the state field), `Action<E>` (encodes `true`; a press at its path gives its `Act`), `Array<Node<E>>` (each child; an index segment routes to the child).
- `encodeComponent<C: { [_]: Prop<E> }>(name, self)`: `_type` plus each field's `toJson`. `handleComponent`: the field the path's first segment names handles the rest.
- `Action<E>` built by `respond(value: Reactive<E>)` or `call(fn: ista async fn(Viewer, X) -> R, arg: Reactive<X>)`; read when pressed (today's `Act`).
- Reactive core (`Reactive`, `State`, `Bind`, `computed`, `query`, `Scope`) and `mount` move from appkit into `uikit/kit/`.

Proved by `research/encoder-probe.md`.

## 3. The drawing and events (the renderer contract)
- A view's `Output.drawing` is its root component's JSON: a nested tree, each node `{ _type, …props }`, children inline as arrays.
- An `Input.Event(path, value)` names a field path from the root (`/children/1/value`); `mount.input` hands it to `root.handle`, resolved as the tree stands now. Nothing there, or a value not fitting the bind, is refused as today.
- `Input`/`Output` move from `contract/screen.ista` into `uikit/kit/`; `screen.ista` is deleted. `Canvas`, `Pressable`, `drawAll`, every `draw` and the flat path map are gone.

## 4. React
- `uikit/kit/props.ts` derives each component's drawn props from its schema (`z.infer` mapped by prop kind): Reactive → `T`, bind → `{ value: T, edit(v) }`, action → `press()`, children → rendered `ReactNode[]`.
- `uikit/<component>/<component>.tsx` implements it; one `ByType` table keyed by `_type` (platform's `variants.ts`) renders a node, so a missing component fails to compile.
- **Input errors and the `checks` gate live in React:** each input derives its errors from its constraint props and reports them to its pane; a `checks` button is disabled while any input in the pane shows one. The view no longer computes errors; services validate on their side.
- Echo of typed text (`useEcho`) stays as today.

## 5. Layout
```
examples/hosted-app/uikit/
  kit/          schema helpers, generate.ts, props.ts, renderer table, *.ista kernel, package.ista
  button/       button.schema.ts  button.tsx  button.test.tsx  (button.ista generated)
  text-field/ …  one folder per component
```
- `uikit` is an ista package linked as `/lib/uikit`; appkit and apps import components from it.
- The generator runs before build, dev and test (an npm script they depend on); generated files are gitignored.
- Removed: `ista/appkit/components/`, `ista/appkit/reactive/` (moved), `ista/contract/screen.ista`, `platform/components/`.

## 6. Components moved (the 16 existing nodes)
TextField, DateField, NumberField, Toggle, Button, Badge, Stat, PersonName, Text, Card, Section, Table, TableRow, Row, Column, When (was Fragment; `shown` prop, React renders children only while shown).
- `table(columns) {[ … ]}` takes `tableRow {[ cells ]}` children instead of a rows lambda.
