---
status: done
---
PHASE p2d — done

SHIPPED:
- Seam (refactor, own commit): `checker.fieldNamesOf`, a struct's field names without typing a
  field; struct-ness tests (patterns, literals, field reads) read it.
- T7 · B100, B101 (D33): a default is typed with only the earlier parameters it reads declared
  (`parametersRead`). `x->f` reads through `linkedValueOf`, a field its default is typing now
  standing alone, and a read of that field goes through its own entry (`Layouts.fieldNamed`), so
  `b100` checks (two defaulted fields reading each other through `->`/`?->` too) and a default
  reading itself, `is`/`match` on its own struct included, is 5112 at the field, naming it and
  suggesting its type. The duplicate 5112 a parameter-type cycle gave is gone (one report, at the
  parameter). §5.2 and spec-decisions D33 state the line (reads per field; whole-type judgments
  need every field typed).
- T1 · B139 (D14): an unreduced type `match` is known by the union of its cases' types
  (`knownCasesOf`'s `match` case); unknown where a case names its own alias, holds an unbounded
  `infer`, or while any type `match` resolves (`TypeMatchQueries.resolving`), so recursive
  aliases still report 5106. §4.6 states it.
- T2 · B902, Qp4d-1 (D21): a covariant meet pattern collects each part (`inclusion.ts`), so
  `infer-beside-fixed-and` checks; a top-level union case with `infer` beside fixed members is 5892
  with the `match (T,)` hint. §4.6 states it.
- T3 · B170 (D15), B176: a written meet no instantiation fills is 5147 where written, spelled as
  written (`Int & String`, `U & { y: String }` under `U: { x: Int }`), through an `inhabited`
  noted check; a meet written as a condition stays the condition's 5834. A meet an instantiation
  empties prints as written: `Expected Int & (Int,), found Int`. §4.2 states both.
- T4 · B242 (D20): `{ [P in K]: Int }` over a member parameter `K` is 5135 at `K`. §8.1 states it.
- Sweep: the `Counter` regression now reports two 5112s (struct check cycle, field typing cycle),
  as `Looping` does.
- T5 · B257: on an open part, `case true`/`case false` cover a later `case Bool` (5401), as over
  `Int | Bool`. B700: a bare generic alias in a refutable pattern is 5416 before member selection.
- T6 · B600: `struct{...s, x: 5}` for `s: S` under a shape reads the shape's fields as `S["x"]`:
  checks under `x: exactly Int`, 5840 under `x: Int`.
- Conformance: new field-defaults-typed-alone, unreduced-match-bounds,
  invalid-unreduced-match-bounds, invalid-infer-beside-fixed, invalid-empty-meets; known-bug
  markers dropped (B600, B700, B902); cases added to invalid-field-defaults,
  invalid-default-cycles, invalid-member-parameters, unreachable-cases; markers updated where the
  new rules now report (meet-writes, meets-and-differences, invalid-infer-constraints,
  invalid-recursive-names, instantiation).

DEVIATED:
- b139d (a string template over an unreduced match's bound) stays 5060, as a template over any
  `T: Int | String` does; b139c's `f` was a repro error (`length` is a method).
- T3's suggested holding meet is not in the message; 5147 is new (no existing code fit).
- T4: a member-bounded associated type (`[F in K.Key]`, associated-types.ista) still keys a mapped
  struct (§5.2 says so); only member type parameters are 5135.
- T5/B700: irrefutable destructuring (`const P{a} = p`) still reports 5416 through
  `otherTypeNamed`, the selection check covering refutable patterns.
- design.md § P2d updated on this branch to what was built.
PLAN IMPACT: none
DEFERRED: none
DEBT FILED: debts.md — the 5421/5401 cascade after a D33 cycle (`match t` on its own struct).
QA:           <pending>
REVIEW:       <pending>
RISK: `TypeMatchQueries.resolving` decides when an unreduced use is unknown; a recursive-alias
  shape it misses would loop or lose a 5106. FormBuilder's two tsc slow tests fail in worktrees for
  lack of `node_modules/typescript` (environment, not this phase).
