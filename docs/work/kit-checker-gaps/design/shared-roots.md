---
description: kit-checker-gaps design, what every wave-2 phase builds on (shared roots, triage keys) — read before building or examining any wave-2 phase
status: active
last_updated: 2026-12-18
---
# Wave 2 · shared roots

Triage files: `TA` = `research/triage-tracker-b-a.md`, `TB` = `research/triage-tracker-b-b.md`,
`QB` = `research/triage-spec-questions-b.md`; repros under `research/repros/<item>`. Every repro
below was re-run on d2669bae6 (wave 1 merged) and still shows the triage's outcome; anchors were
checked against that base (B106's `scope-protocol.ts`, B908's `BoundStore.handTo`, B450's
`'built'` origin, B259's `cyclic: { standIn: () => [] }`, Qp3c-3's `transients: () =>
checker.inputs.modules()…`, B804's `isTestModulePath(String(declaring))` are where the triage says).
Wave 1 moved two contracts these phases read: lifetimes invocations carry `InvokedArgument.taking`
(P1a), and a struct literal's placeholder gives way through one flag at matching, the bound store,
the scope expectation (`SiblingsTelling`) and settling (P1c).

- **One "may give back" fact** (B202, B87; P2a): what a function value may give back is one fact,
  read wherever the value is called unseen.
- **One "settle now"** (B905, B906, B908, B196; P2b): a local's and a scope's settling share one
  path, `settle-now.ts`, and nothing handed between systems is dropped. P2b owns
  `types/inference/settling/` and `wiring/body/scopes/`; other phases state the hook they need
  (plan.md § Seams).
- **One lambda-mark rule** (B907 and B200, both P2b): a lambda's mark comes from what its body
  calls, then fits the expected mark. One rule, built once (see P2b · S5).
- **One callee closure** (B259, Qp3c-3; P2k): every set closed over callees (reach, expansion,
  any-entries, reduction requirements, a future's transients) is one generalized closure.
- **One producer link** (B235, B236, B238; P2c): every value taking one type links as a producer
  before any settles its default.
- **One emptiness reading of meets** (B170/D15, B176; P2d): an empty meet is reported where it is
  written and spelled as written where instantiation empties it.
