# Debts

- [ ] `npm run citations` also fails on `docs/reuse/lowering-and-ir.md:50`: `calledContext` is private (not from this task's diff).
- [ ] `test/conformance/08-generics-and-traits/02-traits/never.ista` fails at base too: `use12(xs)` (`T: json.Decodable`, `Array<Never>`) is marked 5101 but not reported (line 111).
- [ ] hosted-app's slow tests build their apps in their hooks in 95–180 s on a loaded machine (main at aa54c69fc: kitchen.drawing 117 s of its 120 s limit), so a full `vitest run examples/hosted-app` times out 10 files; found by p2, pre-existing
- [ ] `Handled.Edit(key, "")` puns the empty path as "the whole state" (kit/component.ista `handle(Editable)`, state.ista `set`/`_at`); an edit target deserves its own variant (whole vs field). Pre-existing; p2 rewrote the handle and kept it. Found by p2 review.
