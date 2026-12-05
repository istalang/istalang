# Brief: how a call ends, in the compiler and runtime (opus scout)

Why: the human wants a low-level Istalang construct, like Go's defer/recover, that lets cleanup code
see HOW its function finished: returned a value (a `Result`'s `Err` included), was cancelled
(disposed at an await, §16), etc. Panics freeze the instance and run no cleanup (§12), by design. The
tech-lead must design this without a use-case-specific compiler hack, building on what exists. You
gather the evidence the design rests on. Report evidence (paths, signatures, short quotes,
"not found"), not designs.

Questions (repo /Users/arash/Projects/istalang; read docs/arch/architecture.md, codegen.md,
runtime.md, docs/reuse/lowering-and-ir.md first):
1. `onExit`/`Deferred` (src/stdlib/lifetimes/lifetimes.ista): how is a Deferred released at block
   exit — what lowering/codegen emits at a block's normal end, `return`, `break`/`continue`, a `?`
   early return, and on disposal at an await (cancellation)? Order relative to computing the return
   value: is the return value already computed when a block's locals are released? Can cleanup code
   running at release see it?
2. `worker.disposing()` (§16 "Graceful disposal"): how is "the function's own name gives the
   current call's context" implemented end to end (checker rule, lowering, IR, codegen, runtime
   state per call)? What per-call state exists at runtime (a frame/context record)? Could another
   method on that call context be added the same way, and what would it cost (files touched)?
3. Cancellation path: when a call is disposed at an await, exactly what runs (runtime/run, codegen),
   in what order: locals released, Deferreds called, the call's future disposed? Is there one place
   that knows "this call is ending because of disposal"?
4. Return path: is there one place per function where every exit (tail, `return`, `?`) converges
   in the IR/codegen, where the result value is known before locals release?
5. Panics: confirm no cleanup runs; where is that enforced?
6. Spec text: list every spec sentence (docs/spec) about onExit, Deferred, disposing(), cleanup,
   and block release order, with file:line.
Also flag, as a byproduct, duplication or awkward seams you pass in this area (clean-dev B.3).

Write the report to docs/work/exit-outcomes/research-raw/report-internals.md (front-matter as in
docs/work/done/tracker-triage/research-raw/*.md), then reply with a 10-line summary.
