# Debts

- [x] `npm run citations` also fails on `docs/reuse/lowering-and-ir.md:50`: `calledContext` is private (not from this task's diff).
- [x] (moved to tracker B916) `test/conformance/08-generics-and-traits/02-traits/never.ista` fails at base too: `use12(xs)` (`T: json.Decodable`, `Array<Never>`) is marked 5101 but not reported (line 111).
- [x] (moved to tracker B917) hosted-app's slow tests build their apps in their hooks in 95–180 s on a loaded machine (main at aa54c69fc: kitchen.drawing 117 s of its 120 s limit), so a full `vitest run examples/hosted-app` times out 10 files; found by p2, pre-existing
- [x] `Handled.Edit(key, "")` puns the empty path as "the whole state" (kit/component.ista `handle(Editable)`, state.ista `set`/`_at`); an edit target deserves its own variant (whole vs field). Pre-existing; p2 rewrote the handle and kept it. Found by p2 review.
- [x] Two fit relations for one context rule: resolution/applying/context-provisions.ts `fitsWithin` judges what the functions around a call provide by `isBelow`, while a function value's and a witness's context fit (fitting/fit/conversions/contexts.ts `contextUnfilled`) use `fitOf`; lowering fits a provided value with `fittedIn` either way, so a provision differing only by a conversion is refused where it would run. Found by p3's expert (zama).
