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
- **Why zod and a generator** rather than hand-written ista structs plus hand-typed React props: the props are the wire format between two languages; one declaration checked by both compilers beats two kept equal by a test.

### Type mapping (the generator's whole contract, owned by `uikit/kit/`)
One table in `kit/types.ts` maps each schema type to its ista type and its wire/TS type; `props.ts` derives React's types from the wire column, never from `z.infer`.

| schema | ista | wire (istalang/json) → TS |
|---|---|---|
| `z.string()` | `String` | `string` |
| `int()` (kit helper) | `Int` | `bigint` |
| `z.boolean()` | `Bool` | `boolean` |
| `z.array(x)` | `Array<X>` | `readonly X[]` |
| kit enum (`tone`) | generated `enum Tone` | `{ _type: 'Neutral' \| … }` |
| `istaType('PersonId', '/lib/contract/people')` | that type, imported | its TS type, given in the same call: `istaType('PersonId', '/lib/contract/people', ts: 'string')` |
| `x.optional()` | `Reactive<X>?` (never `Reactive<X?>`, see probe 2) | `X \| null` |
| `x.default(v)` | constructor default `v` | `X` |

The platform types drawings with these; it does not parse them at run time (the drawing comes from the view's own code).

## 2. ista: the struct is the component
The generator (`uikit/kit/generate.ts`) writes, per component, `uikit/<component>/<component>.gen.ista`, through `istalang/formatter` as FormBuilder's generator does, and nothing else. Generated files are committed, as FormBuilder's `*.gen.ista` are; a test regenerates them and fails on any difference.

```ista
struct Button<E> { label: Reactive<String>, tone: Reactive<Tone>, checks: Reactive<Bool>, press: Action<E> }
fn toJson<E>(self: Button<E>) -> Json: encodeComponent("Button", self)
fn handle<E>(self: Button<E>, path: Array<String>, value: Json) -> Handled<E>: handleComponent(self, path, value)
fn button<E>(label: Reactive<String>, press: Action<E>, tone: Reactive<Tone> = Neutral, checks: Reactive<Bool> = true) -> Node<E>:
  Button{label, tone, checks, press}
```

- The constructor: required props positional, defaults after, `children` last as `fn() -> Children<Node<E>>` so `card("Leave") {[ … ]}` stays; it flattens children (`Children<T> = None | T | Array<Children<T>>`).
- **Call-site changes** (the only ones): a button takes one `press: Action<E>` — `button("Send", call: f, callArg: x)` becomes `button("Send", press: call(f, x))`, `respond: x` becomes `press: respond(x)` (9 sites in leave and views-test-app); `table(columns) {[ … ]}` takes `tableRow {[ cells ]}` children instead of a rows lambda.
- A component is generic over `E` (what its view responds) only when it has an `action()` or `children()` prop; otherwise its constructor gives `Node<Never>`.

Hand-written kernel (`uikit/kit/*.ista`), generic, written once:
- `trait Component<E> extends Inert { toJson, handle }`, `type Node<E> = any(Component<E>)`; a `Computed<C>` of a component is one (evaluated when encoded or handled).
- `trait Drawn { drawn }` (encoding; non-generic so the encoder needs no `E`), `trait Prop<E> extends Drawn { handle }`, met by `Reactive<T>` (value), `Bind<T>` (value; an edit at its path sets the state field), `Action<E>` (encodes `true`; a press at its path gives its `Act`), `Array<Node<E>>` (each child; an index segment routes to the child).
- `encodeComponent<C: { [_]: Drawn }>(name, self)`: `_type` plus each field's `drawn`; `Reactive<T>?` has its own overload. `handleComponent`: the field the path's first segment names handles the rest.
- `Action<E>` built by `respond(value: Reactive<E>)` or `call(fn: ista async fn(Viewer, X) -> R, arg: Reactive<X>)`; read when pressed (today's `Act`).
- **`when` is the one hand-written component** (kernel, ~10 lines): while not shown it encodes as `{_type: "When", shown: false, children: []}`, evaluates no child (so no child's computeds or queries) and refuses every event below it. Generic encoding can't gate that.
- Reactive core (`Reactive`, `State`, `Bind`, `computed`, `query`, `Scope`) and `mount` move from appkit into `uikit/kit/`.
- `mount.input` no longer refuses a press while an input shows an error (the gate is React's, §4); mount.test.ista's refusal tests for it are removed on purpose.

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
  button/       button.schema.ts  button.gen.ista  button.tsx  button.test.tsx
  text-field/ …  one folder per component
```
- `uikit` is an ista package linked as `/lib/uikit`; appkit and apps import components from it.
- `hosted-app:check`/`hosted-app:test` also cover `uikit/` (they loop over `ista/<pkg>` today).
- Removed: `ista/appkit/components/`, `ista/appkit/reactive/` (moved), `ista/contract/screen.ista`, `platform/components/`.

## 6. Components moved (the 16 existing nodes)
TextField, DateField, NumberField, Toggle, Button, Badge, Stat, PersonName, Text, Card, Section, Table, TableRow, Row, Column from schemas; When (was Fragment) hand-written in the kernel (§2), with a React view like any other.

## 7. Docs
`docs/arch/architecture.md` (hosted-app: the component format moves from contract/ to uikit/) and the hosted-app README folder map are updated.
