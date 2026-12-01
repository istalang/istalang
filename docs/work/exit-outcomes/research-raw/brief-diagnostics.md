# Brief: a generic declarer-customised diagnostics mechanism (opus scout)

Why: the human decided (plan.md "Decisions" 3–4) that std `try`/`catch` needs (a) a general
`@MustUse` annotation (a bare `try { … }` without `catch` silently does nothing), and (b) a way for
a declaration to customise the diagnostics it causes — like Rust's `#[diagnostic::…]` namespace —
so `RowOf`'s "no case matches" (5170) can say "try needs work that can fail…". The human wants the
compiler side generic from day one, not a one-off for 5170, so it must first be known where else
such customisation applies. Report evidence and a design sketch with options; the tech-lead and
the human decide.

Repo /Users/arash/Projects/istalang (read docs/reuse/diagnostics.md, docs/arch/architecture.md;
spec docs/spec: annotations, §16 must-use, §8 traits, §4.6 type match). Scratch programs under
test/zz-*.ista, deleted after.

1. Peers, verified against official docs (cite URLs): Rust `#[diagnostic::on_unimplemented]`
   (message/label/note, format args), `#[diagnostic::do_not_recommend]`, the namespace's rules
   (unknown attributes warn, never error), `#[must_use = "reason"]`; Scala `@implicitNotFound`,
   `@implicitAmbiguous`; Kotlin `@Deprecated`/`@RequiresOptIn`; Swift `@available(message:)`;
   C# `[Obsolete]`; TypeScript library tricks. What each lets a declarer say, where, with which
   placeholders.
2. Istalang today: how annotations are declared and read (struct-valued annotations like
   `@Suite{…}`, `Holds`, `Keeps`; where the checker reads them); how diagnostics are defined and
   templated (`defineDiagnostics`, catalogs, codes). List the diagnostics a library declarer would
   plausibly want to customise, with code, catalog and where reported: an unmet trait bound (5101
   and kin), no type-`match` case (5170), no overload / no `op_*` takes (5002/5003), must-use
   (5025), deprecated or discouraged use (none today?), others you find. For each: what the
   declaration is (trait, alias, function, struct), what placeholders make sense.
3. Must-use today: where 5025's list (future, Result, disposable, unions, holders) is decided; what
   moving `Result`/`Future` onto a prelude `@MustUse` would delete or keep; how a reason text
   would flow into 5025.
4. A sketch of one generic seam: how a declaration's diagnostic annotation is found at report time
   (by the declaration the diagnostic is "about"), how text with placeholders is rendered, what
   stays fixed (code, span, severity), editor/LSP impact, incremental-checking inputs, cost and
   risk. Note what Rust deliberately left out and why.

Write docs/work/exit-outcomes/research-raw/report-diagnostics.md with front-matter; if refused,
return the full report in your reply.
