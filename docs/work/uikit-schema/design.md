---
description: uikit-schema final state — components declared once as zod schemas, their ista (struct, codec, routing, constructor) generated and committed, their React views typed from the same schemas; read before touching hosted-app's uikit
status: active
applies_to: examples/hosted-app
last_updated: 2026-12-19
---
# UIKit: one schema per component

The full kit built on this (49 components, async handlers, modals): `kit-design.md`.

## 1. Source of truth
Each component is declared once, in `uikit/<group>/<name>/<name>.schema.ts`:

```ts
export const button = defineComponent('Button', {
  label: z.string(),
  press: action(),
  variant: buttonVariant.default({ _type: 'Secondary' }),
});
```

- **Prop kinds** (`kit/props.ts`): a prop is reactive (`Reactive<T>`) unless marked `bind(T)` (an input's value, `Bind<T>`), `action()` (`Action<E>`) or `nested()` (components below it: children or a slot, `Array<Node<E>>`); a bind or an action may be `{ optional: true }` (none by default, `null` drawn). At most one nested prop is `{ trailing: true }`, declared last: the constructor's trailing block; the others are named parameters, empty by default. The constructor takes props without a default first, then those with one, then the block.
- **A prop's zod schema is the schema of its JSON as it crosses** (`istalang/json`): an `Int` is `int()` (`z.bigint()`), an enum `{ _type }`, none `null`. So `z.output` of a prop *is* its wire type; no separate mapping exists on the TS side.
- **ista types beyond the primitives** (`kit/ista-types.ts`, a zod registry): `enumOf(name, values)` and `structOf(name, shape)` for a kit enum or struct, generated in the folder the catalog lists it under; `istaType(name, module, wireSchema)` for a type of another package (`PersonId`).
- **The catalog** (`uikit/components.ts`): every component by group (`actions`, `inputs`, `content`, `layout`) and every kit type by folder (`TYPES`; the shared ones in `values/`). The drawn `Node` union derives from it.
- `handWritten: true` marks a component whose ista is written by hand (`when`).
- **Why zod and a generator** rather than hand-written ista structs plus hand-typed React props: the props are the wire format between two languages; one declaration checked by both compilers beats two kept equal by a test.

### Schema → ista (generate.ts)
| schema | ista |
|---|---|
| `z.string()` / `int()` / `z.boolean()` / `z.array(x)` | `String` / `Int` / `Bool` / `Array<X>` |
| `enumOf` / `istaType` | the named type, imported from its module |
| `x.nullable()` | `Reactive<X>?` (never `Reactive<X?>`: no overload meets it, probe 2), default `none` |
| `x.default(v)` | the constructor's default `v` |

## 2. ista: the struct is the component
`kit/codegen/generate.ts` writes, per component, `<group>/<name>/<name>.ista` (an enum likewise), laid out by `istalang/formatter`, importing the kit as `/pkg/kit/…`. A generated module opens with `HEADER`; a hand-written one has the same path shape, so an import never says how a module was made. Files are committed; `kit/generate.test.ts` fails when one differs or a generated file is left over.

```ista
struct Button<E: Inert>:
  label: Reactive<String>
  press: Action<E>
  variant: Reactive<ButtonVariant>

fn toJson<E: Inert>(self: Button<E>) -> Json: encodeComponent("Button", self)

fn handle<E: Inert>(self: Button<E>, path: Array<String>, value: Json) -> Handled<E>:
  handleComponent(self, path, value)

fn button<E: Inert = Never>(label: Reactive<String>, press: Action<E>, variant: Reactive<ButtonVariant> = ButtonVariant.Secondary) -> Node<E>:
  Button{label, press, variant}
```

- A component is generic in `E` only with an action or nested components; otherwise its constructor gives `Node<Never>`, which fits any tree.
- **Call sites**: a button's press is one `Action<E>`, built by `responds(x)` or `calls(f, x)` (`kit/action.ista`); `table(columns) {[ … ]}` takes `tableRow(id) {[ cells ]}` rows.

Hand-written kit (`uikit/kit/*.ista`), generic, written once:
- `component.ista`: `trait Encoded { toJson }` (encoding, generic in nothing, so a `Computed<C>` of a component encodes with no `E` to infer), `trait Component<E> extends Inert & Encoded { handle }`, `Node<E> = any(Component<E>)`; `trait Drawn { drawn }`, `trait Prop<E> extends Drawn { handle }`, met here (the traits' module, where a witness for a union's members may live) by `Reactive<T>`, `Reactive<T?>`, `Bind<T>`, `Bind<T>?`, `Action<E>?` and `Array<Node<E>>`; `encodeComponent<C: { [_]: Drawn }>` and `handleComponent<E, C: { [_]: Prop<E> }>`; `Children`, `flatten`; `Handled<E> = Edit(key, field) | Press(act) | Refused(why)`.
- `action.ista`: `Act<E>`, `Action<E>` (drawn `true`), `responds`, `calls`, and the handler contracts (kit-design.md §4).
- `state.ista`, `computed.ista`: the reactive core, moved from appkit unchanged; `wire-key.ista`: `wireKey`.
- `mount.ista`: setup once into a scope; `drawing()` encodes the root in the scope; `input(path, value)` splits the field path, has the root handle it, edits the state or gives the press's act. It never judges a value: an input shows the error its view gives it.
- `screen.schema.ts`: `Input`, `Covering`, `Output { drawing: Json }`, generated as ista; `toast.ista`: `toast(message, tone, duration)` over the browser's extern `showToast` (an `externOf` schema), through which the view instance tells a refused input.
- `layout/when/when.ista`: the one hand-written component. Hidden, it encodes through `encodeComponent` with no children (so no child's computeds or queries are evaluated) and refuses every event below it.

Proved by `research/encoder-probe.md`; tested by `kit/mount.test.ista`.

## 3. The drawing and events (the renderer contract)
- `Output.drawing` is the root component's node: `{ _type, …props }`, children nested as arrays.
- `Input.Event(node, value)` names a field path from the root (`/children/1/value`, `/children/2/press`), resolved as the tree stands. Nothing there, or a value not fitting the bind, is refused.

## 4. React
- `kit/wire.ts` `WireOf`/`WireNode`: each prop kind as it crosses (one table keyed by kind). `kit/ui.ts` `DrawnOf`/`Drawn`: each kind as a view is given it, written over `WireOf` (a bind: `{ value, edit }`; an action: a press; children: drawn `Child`ren), an optional bind or action `null` when left out.
- `<group>/<name>/<name>.tsx` exports its `Ui` (`uiOf(schema, { view, text })`): the view and the node read as a line of text (tests).
- `uikit/drawing.tsx`: `UIS`, one `Ui` per catalog component (its type requires every one); `DrawingView` gives each prop by its kind (one table) with its field path; `textOf` reads every nested node, slots too.
- Shared by group: `inputs/field/field.schema.ts` (`field(value)`, every input's props), `inputs/field/field.tsx` (the field frame), `inputs/field/typed-field.tsx` (the typed-text echo), `layout/children.ts`; `kit/style-literals.test.ts` holds every component to no style literal.

## 5. Layout
The final layout is the full kit's (kit-design.md §2 and §4): `uikit/` holds `components.ts` (the catalog: `GROUPS`, `TYPES`, `EXTERNS`), `drawing.tsx` (the renderer), `kit/` (schema helpers, the ista kernel, `codegen/` the generator, `styling/` the style checks and size class), `values/` (shared value types and their looks), one folder per catalog group (`actions/`, `content/`, `feedback/`, `inputs/`, `layout/`, `navigation/`, `overlays/`, `records/`), each component in its own folder (`<name>.schema.ts`, generated `<name>.ista`, `<name>.tsx`, its test), and `styles/` (chysta's tokens).
- Removed: `ista/appkit/components/`, `ista/appkit/reactive/` (moved), `ista/contract/screen.ista`, `platform/components/`.
- `npm run hosted-app:generate`; `hosted-app:check`/`hosted-app:test` cover `uikit/`.

## 6. Docs
`docs/arch/architecture.md` (hosted-app: the uikit) and the hosted-app README folder map describe this.
