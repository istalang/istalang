# Brief: can `try`/`catch` with a `Cancelled` failure replace `disposing()`? (opus scout)

Why: the human is designing a std `try { work } catch fn(e): { … }` (docs/work/exit-outcomes/
design.md, "Chosen"). For async work, `e` includes cancellation (`Future<Result<T, E>>` gives
`e: E | Cancelled`). The human wants this to let the language drop `worker.disposing()` (§16
graceful disposal) and its machinery. The tech-lead must tell the human whether that holds and what
it deletes. Report evidence, not a design. Read research-raw/report-internals.md first (it traces
disposing() end to end).

Repo: /Users/arash/Projects/istalang.
1. List every use of `disposing()` (45 in .ista: src/stdlib/prelude/prelude.ista,
   src/stdlib/lifetimes/lifetimes.test.ista, test/corpus/weak-side/*, values/outcome-after-cleanup,
   combined/scope-teardown, concurrency/losers-released) and of the own-call rule. For each, say what
   behaviour it shows and whether `await try { … } catch fn(e): { if e is Cancelled: … }` (the work
   in a lambda, the handler running when the try call is disposed) expresses it, and what differs:
   which call is disposed, ordering against the work's own cleanups, "the disposing case wins" over
   a decided wait (`_disposingOverrides`), resuming in the same segment, a loop that returns from
   its own call on disposal, persistence/snapshots of a pending disposing future.
2. How would the std `try` itself notice its own call's disposal without the user-facing method?
   Is there an existing primitive (`currentCall`, a run primitive, `Executions`) a prelude-private
   extern could use, so the binder's "a function's own name gives its call" rule (4016/4017),
   `declareOwnCall`, `_Call`, warning 5802 could go? List what would be deleted (files, codes,
   spec sentences) and what must stay.
3. Spec: every sentence that would change (§16, §15.4 select, §6.5, cheat sheet).

Write the report to docs/work/exit-outcomes/research-raw/report-disposing.md with front-matter. If
file writes are refused, return the full report in your reply.
