---
description: kit-checker-gaps design, Ista-apps reports (P2l, `checker/rules/reach`, `/std/runtime` job serving, codegen start keys) — read when building or examining that phase
status: active
last_updated: 2026-12-18
---
# Ista-apps reports (P2l, `checker/rules/reach`, `/std/runtime` job serving, codegen start keys)

Three reports from the ista-apps design (muki, 2026-12-18), repros in `research/repros/i1`, `i2`,
`i5`. Each is root-cause first.

- **I1 · 5607 from a bound alone.** An `ista fn` value of `open<Home>` reaches live code only
  through a call its body makes: a bound (`P: Loads`) whose witness is live is no callee, and a
  requirement reached only inside `runtime.delegate` is no live reach either. `i1` checks clean, and
  so does its variant calling `P.load` through `runtime.delegate`; one calling `P.load` directly
  keeps 5607.
- **I2 · Job serving crash.** A spawned child whose code holds a `runtime.delegate` it never runs
  ends through a host call (`research/repros/i2/host.md` with `job`) as it does without one: no `TypeError` in
  `_serveInstance`, the call answers and the child finishes. Case: the host-level repro as a runtime
  test at the level the crash occurs.
- **I3 · A lambda in an exported constant.** `build --interface --const page` over `i5` keys the
  lambda the constant holds, as `runtime.keyOf`'s doc says: one rule decides which functions an
  exported constant's keys cover, read by both the build and `keyOf`.
