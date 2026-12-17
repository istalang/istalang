# Debts

Found red on main (at 9b2ccdf16) by P1's verify with a cloned `node_modules`, none in P1's diff:

- [ ] lint: `noImportCycles` in `checker/rules/flow/build/{expressions/calls,expressions/literals,loops}.ts` and `useDestructuring` at `expressions/calls.ts:146` (from 87b3e7423)
- [ ] cohesion: `types/type/functions/words-taken.ts` `mayBeFunction` misplaced (used only by `rules/words/`); `rules/lifetimes/summaries/summary-items.ts` 21 exports, its `--max-exports-for …=20` entry decides nothing
- [ ] knip: `InvokedArgument` in `rules/lifetimes/summaries/summary-items.ts` exported unused
- [ ] golden: `16-lifetimes-and-disposal/00-lifetimes-and-disposal/dropped-resolver.ista` frame line 16 recorded, 14 run (source changed by d576dbe21, golden not)
- [ ] `checker/revisions.slow.test.ts`: both "checks only the body edited in std time/time.test.ista" cases check a second body
- [ ] main checkout's `node_modules` lacks `covertable` (package.json pins 3.4.0): typecheck fails there
