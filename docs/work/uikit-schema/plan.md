---
description: uikit-schema plan — process and phases
status: active
last_updated: 2026-12-19
---
# uikit-schema plan

Process: one structural phase, forked, with review then QA; its phase review sees the whole diff, so the merge review is skipped. One phase because generator, kernel and the moved components only work together; new standardized components come as later tasks/phases.

Design: `design.md`. Proof of the kernel: `research/encoder-probe.md`.

## P1 · Schema, generator and the 16 components moved
Scope: design.md §1–§7 in full; old component code removed in the same phase. Commits: the pure move of reactive/ and mount into uikit/kit first, then kernel, generator and components, then the deletions.

Acceptance:
- Every component in design.md §6 but `when` has a schema, a committed generated `.gen.ista` and a React view in its own folder; no other hand-written ista per component. A test regenerates and diffs.
- `ista/appkit/components/`, `ista/contract/screen.ista`, `platform/components/` are gone; `grep -r "draw(" ista/` finds no component drawing.
- Leave and the test apps behave as before: their slow tests (`show.slow.test.ts`, `app.slow.test.tsx`) and the React view tests pass, changed only for the drawing's shape, event paths and the call-site changes of design.md §2.
- Kernel ista tests (successor of mount.test.ista): event routing through children, a computed component, `when` hidden (no child evaluated, events refused), refusals; `hosted-app:check`/`test` run them.
- A `checks` button is disabled in React while an input in its pane shows an error (test).
- Deleting a schema's prop fails the build both in ista (a view still passing it) and in TS (its React view); a component missing from the renderer table fails typecheck.
- architecture.md and the hosted-app README describe the new layout; `npm run verify` passes.
