# Brief: size "unguided result inference" (option A) for try/catch (opus scout)

Why: the human approved a std `try { work } catch fn(e): …` (docs/work/exit-outcomes/design.md).
`try` is generic over its work's result, so the work block has no expected result type, and a block
ending in a bare `Ok(…)` fails: `try { Ok(parse(s)? + 1) }` gives 5107 ("'Ok' is a variant, and no
enum type is expected here"); `Result.Ok(…)` settles `E` to the default `Error` before the `?` exits
are seen. The human approved option A: a lambda or function with no declared result infers it from
all its exits together (tail, each `return`, each `?`, which the approved G2 adds as producers:
`Result<Never, E>` for an Err exit, `None` for a none exit), and a bare variant whose enum is
unambiguous (`Ok`/`Err` of `Result`) resolves there. The tech-lead is writing the plan and needs
this sized. Report evidence and a cost estimate, not code. Read report-inference.md first (same
folder): it traces `ReturnScope`, `openAgreement`, 5107 and G2.

Repo /Users/arash/Projects/istalang; scratch programs under test/zz-*.ista (delete after), run
`node dist/cli/main.js check|run`.
1. Where 5107 is decided (bare variant, no expected enum) and what §5.3 says; what changes if a
   bare variant resolves when its name belongs to exactly one visible enum (or only when the
   expected type is an open result variable). Ambiguity risks: user enums with an `Ok`/`Err`
   variant, imports, shadowing, other prelude enums.
2. How an unguided body (const lambda, `runAny<T>(Fn<(),T>)` argument, local fn, top-level fn
   without `->`) could get one open result variable bounded by every producer before defaults
   apply (what `openAgreement` does for call-guided lambdas), so `Result.Ok(x)` + a `?` Err exit
   infers `Result<X, E>`. Where defaults (`E = Error`) are applied today and whether they can wait.
3. Interactions: recursion (a function calling itself without `->`), generic functions, overload
   resolution reading an inferred result, the editor (hover/inlay types), incremental checking.
4. Cost: files, rough lines, risk; and whether G2 and A are one change or two.

Write docs/work/exit-outcomes/research-raw/report-unguided.md with front-matter; if the write is
refused, return the full report in your reply.
