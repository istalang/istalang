# Brief: make try/catch's five rows resolve (opus scout)

Why: a plan review (review-plan-1.md, finding 1) proved design.md's core mechanism fails: two
`op_call` overloads on `Tried<W, M>` — one for `Result<T, E>` work with handler
`Fn<(), Caught<E, U>>`, one for `T?` work with `Fn<(), Caught<None, U>>` — give 5003, because a
`Result` also fits `T?` and the handler parameters are incomparable, so specificity can't choose.
With identical handler types all five rows choose right. The tech-lead must pick between (b) a std
encoding that resolves with today's ranking and (a) a §6.3 ranking rule (e.g. "specificity ignores a
parameter whose argument is a postponed lambda"), and needs a working prototype either way. Read
design.md, review-plan-1.md, report-inference.md §1 first.

Repo /Users/arash/Projects/istalang; scratch programs under test/zz-*.ista (delete after); run
`node dist/cli/main.js check|run`. No source changes.
1. Find, by prototyping, a std encoding where `try { work } catch fn(e): h` (and `catch { h }`)
   resolves for all five rows of design.md's table — `Result<T,E>`, `T?`, `Future<Result<T,E>,K>`,
   `Future<T?,K>`, `Future<T,K>` — with `e` typed exactly per row (probe with `const y: Never = e`)
   and the expression typed `T | U`. Ideas to try: the row decided at `try` time (by `try`'s own
   argument type, not the handler's), a handler parameter type identical across rows but derived
   from `Tried`'s type arguments, a computed type over the concrete `W` in a signature, a
   per-row struct returned by overloaded internal helpers, anything else. Show each attempt and its
   result.
2. Note what `try { 5 }` (infallible work) and a bare `try { … }` with no catch do under the
   working encoding.
3. If no encoding works, size option (a): where the ranking change goes (`resolution/choosing`),
   spec text, cost, risk, and whether it also fixes B227/Q140.
Write docs/work/exit-outcomes/research-raw/report-rows.md with front-matter; if refused, return it
in full in your reply.
