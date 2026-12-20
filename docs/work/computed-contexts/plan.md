# computed-contexts

Rewrite hosted-app's kit so making and reading states/computeds is checked by context params
(`design.md`). Evidence: `research/kit-reads.md`.

**Process.** One phase with a reviewer and qa, because the change is one kit's contract and its
callers, and a split would put the kit and its callers on two sides of one contract. A single
phase review sees the whole diff, so the merge review is skipped. The plan is reviewed first, and
that review sizes the user-code noise (`design.md` § Open) before the plan is approved.

## P1 · Kit on context params
- **Kit:**
  - `Setup` and `Reading` contexts replace `_scoped`, `setting`, `_here` and `_track`'s transient.
  - `state`, `query`, `computed` and `bind` take a Setup; reads take a Reading.
  - `mount` drops its `Shared` smuggling, and actions and handlers carry a Reading clause.
- **Callers:**
  - every app and test under `examples/hosted-app` is updated: clauses where needed, and binds
    hoisted out of node computeds;
  - kit docs and `README.md` are updated.
- **Acceptance:**
  - `npm run hosted-app:test` and `hosted-app:check` pass, and so do the slow TS tests in
    `ista/*/*.slow.test.ts`;
  - a new `kit/phases.test` (compile-fail cases) shows each of these is a compile error:
    `state()` inside `computed{}`, `s()` in setup, `c()` in setup, and `computed()` inside a
    computed;
  - the kit has no `transient`, no `setting` flag and no `Shared` in `mount.ista`;
  - a drawing is one Reading (one tick per `drawing()`).
