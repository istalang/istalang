---
description: expert verdict on 5230 lost through closure returns and structs of handles (B918-B920), with the prototype's cost — read before fixing those bugs
owner: tech-lead
status: active
applies_to: compiler/checker lifetimes
last_verified: 2026-12-22
last_updated: 2026-12-22
tags: [lifetimes, copies, research]
---

[request #166962] context-params-miruze -> context-params-nigeva: VERDICT: checker hole, pre-existing. NOT fixed, nothing committed: closing it is not a minimal fix, so it needs your/human's decision. Keep the `clone` in forms.ista.

NOT A REGRESSION: rules/lifetimes and rules/copies are identical at 35ff7ebe5 and HEAD. The old 5230 came with a relation to FormBuilder's own transient (`validate`: `result reachedBy view`). The migration removed the transient. The handle relation (`result reachedBy self`) was already there.

PROOF (HEAD's dist): each shape below checks clean, then a test build fails with "copied an array another holder shares, no `clone`".

ROOT CAUSE, two links; the failing test needs both:
1. A function a closure captured is not a "function input" (`InvokedInput` = parameter | witness, lifetimes/input.ts). So in `Using{…} { body() }`, or any `fn(): body()`, the call is code nobody sees, and the summary loses what `body()` returns. Contexts are irrelevant: a plain nested closure misses too. A direct `body()` is fine.
2. `resultReadsState` (analysis/grains/nodes.ts) counts `reachedBy` as a state read only if the argument's type IS a handle. A struct holding handles (Form, Source, Computed) is missed when the write is unseen (wait, stored callback), with no closure at all: `fn read(self: Wrapped) -> Order: self.box->order`.
3. Same family, not covered by my prototype: a function value's result used in the same body: `call(fn(): b->order)`, `f()`, `(s.f)()`.

PROTOTYPE of 1+2 (scratch only): 5230 is back on the forms library, but
- the test then gets 6 reports, not 1;
- std + examples, clean today, get about 60 new sites (std, FormBuilder, uikit, showcase, appkit). I did not triage which are needless; expect many, as reactive cells are replaced, never changed in place;
- link 1 adds a 5180 on `Form.validate`'s `self` that looks false and is unresolved. Link 1 alone does not fix the test.
I ran no existing lifetimes/copies tests on it.

RULED OUT: relating an unseen call's result to the function value it called (no effect on the demand).

DECISION NEEDED:
A (recommended): file 1, 2, 3 in tracker.md (last id there is B917) as a separate checker task. For P6, mark the separation-messages case `it.fails` with the bug id: it stays honest and goes red when fixed. I would not re-point it at another edit, that hides the hole. I can then add the `#@ known-bug` conformance module once you give me ids.
B: do it now in P6: finish links 1+2, resolve the 5180, add/triage the ~60 clones (also grows the FormBuilder bundle, already over its size limit).

PLAN MUST ASSUME: 5230 does not protect values returned through `tracked`/`untracked` or read from Source/Computed across a wait. Clones there are the author's job, and the checker being silent is no evidence that one is unneeded.

FILES in /private/tmp/claude-501/s/792263702522/scratchpad (temporary, copy what you keep):
/private/tmp/claude-501/s/792263702522/scratchpad/prototype.patch
/private/tmp/claude-501/s/792263702522/scratchpad/shapes (one program per shape)
/private/tmp/claude-501/s/792263702522/scratchpad/shapes.sh and /private/tmp/claude-501/s/792263702522/scratchpad/shapes2.sh (HEAD vs prototype)
/private/tmp/claude-501/s/792263702522/scratchpad/corpusA-v1.txt (the new sites)
