---
description: probe proving one generic encoder/handler over component structs works in ista today — read before changing the uikit kernel
status: active
last_updated: 2026-12-19
---
# Encoder probe (`ista run research/encoder-probe.ista`)

- `trait Prop { prop, handle }`, met by overloads on `Reactive<T>` (a union alias `T | Computed<T>`), `Bind<T>`, `Action`, `Array<Node>`.
- `fn encodeComponent<C: { [_]: Prop }>(name, self)`: a field loop over a shape-conditioned struct calls `v.prop()` per field; adds `_type`.
- Per component only: `fn toJson(self: Button) -> Json: encodeComponent("Button", self)` and `fn handle(...): handleComponent(self, path, value)`.
- Output: `{"_type":"Card","children":[{"_type":"Button","label":"hi","press":true},{"_type":"Field","label":"x","value":4}],"title":"T"}`.
- `handleComponent` routing `["children","1","value"]` → Bind; `["children","0","press"]` → Action ran: printed `edit k pressed`.
- Not available in the language (why a single generic `draw<C>` with no per-component line is impossible): a struct's name as a value or type (`nameof`); only enum variants carry `_type`.

# Probe 2 (`research/encoder-probe-generic.ista`), after plan review r1
Output: `{"_type":"Table","children":[{"_type":"Button","label":"Go","press":true,"tone":{"_type":"Danger"}},{"_type":"NumberField","label":"n","min":null,"title":null,"value":4}],"columns":["A","B"]} went`
- Generic `E`: `Component<E>`, `Prop<E>`, `handle -> Handled<E>`, `handleComponent<E, C: { [_]: Prop<E> }>` infers `E` from the expected result.
- `Node<Never>` (numberField) fits a `Table<String>`'s children: covariance holds with `handle` returning `Handled<E>`.
- `Reactive<Array<String>>` (columns) and `Array<Node<E>>` (children) pick their own overloads.
- Enum props encode as `{"_type": …}`; none as `null`.
- Encoding needs its own non-generic trait (`Drawn { drawn }`): `encodeComponent<C: { [_]: Encodable }>` fails (`Reactive<T>` and `Array<Node<E>>` aren't `Encodable`), and `Prop<E>` can't be named without an `E` the encoder can't infer. `Prop<E> extends Drawn`.
- Optional props: `Reactive<Int?>` (= `Int | None | Computed<Int?>`) meets no overload; written `Reactive<Int>?` (= `Int | Computed<Int> | None`) it does, with one overload on `Reactive<T>?`. The generator emits optional props as `Reactive<T>?`.
