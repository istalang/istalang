# Debts

- `npm run citations` also fails on `docs/reuse/lowering-and-ir.md:50`: `calledContext` is private (not from this task's diff).
- `test/conformance/08-generics-and-traits/02-traits/never.ista` fails at base too: `use12(xs)` (`T: json.Decodable`, `Array<Never>`) is marked 5101 but not reported (line 111).
