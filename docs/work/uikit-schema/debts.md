---
description: debts uikit-schema made or found — each paid before the task is done
status: active
last_updated: 2026-12-19
---
# Debts

- [x] `overlays/tooltip/tooltip.tsx` fails `biome ci` (`noUselessFragments` on the fragment around its children), on the task branch since p3a; found by p3b, not fixed there (not its file); paid on the task branch by the lead.
- [x] A modal's view instance, once done (responded or dismissed), stays in its browser's store, idle, until its opener is forgotten (the browser forgets a view with every instance named below it, host/browser/browser.ts). A view opening many modals keeps that many done snapshots in `localStorage`. Paying it needs a way for a browser instance to end one it spawned (the server's `retire` isn't bound there); found in P2b. Paid in P2b: `retire` is bound in the browser too (a parent ends what it spawned, with what that spawned), and a modal's opener retires it once answered.
- [x] `shows(value)` gives any bind-taking component a value it refuses to edit, but the drawing doesn't say so: an input (the kit test's `numberInput("Twice", shows(…))`) draws editable, takes typing, then is refused. Safe today only for Steps with `revisit` off. Pay by having the renderer know a shown bind (draws read-only), or by limiting `shows` to components that never offer edits on their own; found by the p4 review. Paid in p4: `shows` limited by contract to components offering no edit (state.ista, kit-design §4); an input shown read-only takes `readOnly: true`.
- [x] An input's `error` is `Reactive<String>?`, so an error that comes and goes (`State<String?>`) can't be passed: reason.ista rebuilds the whole field in a `computed` to change it. The first real form hit it, so the next ones will too. Pay with `error: Reactive<String?>` across the inputs (one prop kind, the schema's), or by stating that a refusal belongs in the form's `errors`; found by the p4 review. Paid in p4: every nullable reactive prop is `Reactive<T?> = none` (generate.ts, component.ista's overloads); reason.ista uses `error: missing`.
