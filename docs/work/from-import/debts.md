# Debts

- [ ] Pre-existing, red on main too: `test/conformance/08-generics-and-traits/02-traits/never.ista` expects 5101 at `use12(xs)` (a `json.Decodable` bound over `Array<Never>`), which the checker no longer reports. Not touched by this task; for the human to decide.
- [ ] Pre-existing, red on main too: `examples/FormBuilder/src/styling.test.ts` can't load `lightningcss.darwin-arm64.node` (native binary missing from the installed `node_modules`). Environment, not code.
- [ ] Pre-existing on main: `npm run cohesion` reports 2 wide files (`declared-witness.ts`, `alias-uses.ts`) and 1 unneeded `--contract` entry (`entry-parameters.ts`); no file of this task is among them.
