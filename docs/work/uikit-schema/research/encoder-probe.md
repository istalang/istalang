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
