# Brief: two inference gaps a std `try`/`catch` hits (opus scout)

Why: the human is designing `try { work } catch fn(e): { … }` as a plain std function (design:
docs/work/exit-outcomes/design.md, "Chosen" section). Prototypes on main hit two checker gaps that
are generic, not try-specific. The tech-lead must tell the human what fixing each means. Report
evidence (paths, spec lines, repro outputs, cost estimate), not a design.

Repo: /Users/arash/Projects/istalang. Build dist (`npm run build`), put scratch programs under
`test/zz-*.ista` (delete after) and run `node dist/cli/main.js check|run <file>`.

1. **Overloads with a lambda argument.** Two overloads `fn try<T, E>(work: Fn<(), Result<T, E>>)`
   and `fn try<T>(work: Fn<(), T?>)`: `try { parse(s) }` and `try { find(s) }` give 5100 (can't
   infer), while each overload alone infers. Find where overload resolution meets lambda arguments
   (docs/reuse/calls-and-resolution.md first), why it fails, what spec §6.3/§8.1 say should happen,
   whether tracker rows cover it (B227 and others in docs/work/tracker.md), how peers behave
   (Kotlin, Swift, C#, TypeScript overloads with a lambda whose return type decides), and the
   smallest generic fix with its cost (files, lines, risk).
   Also: an async overload `fn try<T, K>(work: Fn<(), Future<T, K>, K>)` beside a sync
   `fn try<T>(work: Fn<(), T>)` — does a block containing `await` pick the async one?
2. **`?` exits and a lambda's inferred result.** §12 infers a result from returns and the tail only,
   so `try { Ok(parse(s)? + 1) }` can't infer the error type (5107/5100). The human wants `?` exits
   to join the inferred result (as TypeScript infers from every return). Find where the inferred
   result is computed and where `?` checks its exit against it; what changes if `?` exits join
   (a lambda, a local fn, a top-level fn without `->`); interactions: an optional `?` and a Result
   `?` in one body (today: 5437 in a function declared `-> Result`), `?` on a `Future`, nested
   lambdas; spec sentences to change; cost.

Write the report to docs/work/exit-outcomes/research-raw/report-inference.md with front-matter (as
the other reports there). If file writes are refused, return the full report in your reply.
