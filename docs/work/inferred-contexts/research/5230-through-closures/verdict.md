---
description: why 5230 is lost through closure returns, structs of handles and called function values (tracker B918–B920), and what a prototype closing two of the three costs — read before fixing those bugs
owner: tech-lead
status: active
applies_to: compiler/checker lifetimes
last_verified: 2026-12-22
last_updated: 2026-12-22
tags: [lifetimes, copies, research]
---

# 5230 lost through closures and structs of handles

A hole of the copy demands that predates inferred contexts, found when FormBuilder moved to
`/std/reactives`: each shape checks clean, then a test build panics with "copied an array another
holder shares, no `clone`". The known-bug modules of
`test/conformance/07-variables-and-references/02-value-semantics-and-handles/` hold one each.

## Causes
1. **B918.** A function a closure captured is no function input (`InvokedInput`: a parameter or a
   witness, `lifetimes/input.ts`). In `Using{…} { body() }`, or any `fn(): body()`, the call is code
   nobody sees, and the summary loses what `body()` returns. Contexts play no part; a direct
   `body()` is seen.
2. **B919.** `resultReadsState` (`analysis/grains/nodes.ts`) counts `reachedBy` as a state read only
   where the argument's type is itself a handle. A struct holding handles (`Form`, `Source`,
   `Computed`) is missed where the write is unseen (a wait, a stored callback), with no closure:
   `fn read(self: Wrapped) -> Order: self.box->order`.
3. **B920.** A function value's result used in the same body: `call(fn(): b->order)`, `f()`,
   `(s.f)()`.

## Prototype of 1 and 2 (`prototype.patch`)
- 5230 is back on the forms library; `separation-messages.test.ts` then gets 6 reports, not 1.
- std and the examples get about 60 new sites, not triaged. Expect many needless ones: reactive
  cells are replaced, never changed in place.
- 1 adds a 5180 on `Form.validate`'s `self` that looks false, unresolved. 1 alone does not fix
  the test.
- The existing lifetimes and copies tests were not run on it.
- Ruled out: relating an unseen call's result to the function value it called, which leaves the
  demand as it was.

## Until fixed
5230 protects no value returned through `tracked` or `untracked`, or read from a `Source` or a
`Computed` across a wait. The `clone` there is the author's to write, and no report is no evidence
that one is unneeded.
