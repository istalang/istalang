---
status: done
---
PHASE p2d — done

SHIPPED:
- Seam (refactor, own commit): `checker.fieldNamesOf`, a struct's field names without typing a
  field; struct-ness tests (patterns, literals, field reads, meet emptiness) read it.
- T7 · B100, B101 (D33): a default is typed with only the earlier parameters it reads declared
  (`parametersRead`). An `x->` link reads through `linkedValueOf`: while a default of the struct
  types, every field typed by its default stands in the value behind the handle, none typed
  eagerly, and each read goes through that field's own entry (`Layouts.fieldNamed`). So `b100`
  checks, a chain `h → g → f → x` through `->` checks (QA's case, which failed on base too), and a
  default reading itself, `is`/`match` on its own struct included, is 5112 at the field, naming it.
  §5.2 and D33 state the line (reads per field; whole-type judgments need every field typed).
- T1 · B139 (D14): an unreduced type `match` is known by the union of its cases' types
  (`caseBoundsOf` beside `caseTypesOf`, read through `openBoundOf`); a case reaching its alias
  again (`reachedFrom`, the expansion module's transitive reach over `matchUsesIn`), holding an
  unbounded `infer` or typed in error is unknown, and so is a use asked while a type `match`
  resolves (`TypeMatchQueries.resolving`). Recursive aliases keep 5106. §4.6 states it.
- T2 · B902, Qp4d-1 (D21): a covariant meet pattern collects each part (`inclusion.ts`), so
  `infer-beside-fixed-and` checks; a top-level union case with `infer` beside fixed members is 5892
  with the `match (T,)` hint. §4.6 states it.
- T3 · B170 (D15), B176: a written meet no instantiation fills is 5147 where written, spelled as
  written: by the algebra, or a struct part missing what an open part is known to meet
  (`rootGoals.meets` against `knownOf`): `Int & String`, `U & { y: String }` and
  `U & { x: String }` under `U: { x: Int }`, `U & P` under `U: Named`. A meet written as a
  condition stays 5834. A meet an instantiation empties prints `Expected Int & (Int,), found Int`.
  §4.2 states both.
- T4 · B242 (D20): `{ [P in K]: Int }` over a member parameter `K` is 5135 at `K`. §8.1 states it.
- T5 · B257: on an open part, `case true`/`case false` cover a later `case Bool` (5401), as over
  `Int | Bool`. B700: a bare generic alias is 5416, one rule (`bareAliasProblem`) asked before
  member selection and by destructuring.
- T6 · B600: `struct{...s, x: 5}` for `s: S` under a shape reads the shape's fields as `S["x"]`:
  checks under `x: exactly Int`, 5840 under `x: Int`.
- Conformance: new field-defaults-typed-alone, unreduced-match-bounds,
  invalid-unreduced-match-bounds, invalid-infer-beside-fixed, invalid-empty-meets; known-bug
  markers dropped (B600, B700, B902); cases added to invalid-field-defaults,
  invalid-default-cycles, invalid-member-parameters, unreachable-cases; markers updated where the
  new rules report (meet-writes, meets-and-differences, invalid-through-parts,
  invalid-infer-constraints, invalid-recursive-names, instantiation; sweep `Counter`: two 5112s,
  as `Looping`).

DEVIATED:
- b139d (a template over an unreduced match's bound) stays 5060, as over any `T: Int | String`;
  plan.md § P2d still says it checks — the lead's line to change. b139c's `f` was a repro error.
- T3: 5147 is new; its message suggests no holding meet.
- T4: a member-bounded associated type (`[F in K.Key]`) still keys a mapped struct, as §5.2 says.
- `TypeMatchQueries.resolving()` probes every running type match (`anyRunning`); a stand-in for a
  running match and a per-alias probe were tried and broke recursive aliases (reasons beside it).
- design.md § P2d updated on this branch to what was built (to move into design/p2d.md when the
  task branch's split lands here).
PLAN IMPACT: none
DEFERRED: none
DEBT FILED: none open. Paid here, per the lead: the 5401 cascade after a D33 cycle (a comparison
  or literal over a part in error refuses its case, as every other pattern kind does); one cycle,
  one 5112 (`Counter`, `Looping`: reported at the field, `onCycle`); p2d's share of answers steered
  by `running`/`anyRunning`: an entry told an entry around it runs is not kept (entries framework,
  `volatile`), covering `resolving()` and `typingDefaultOf`; `typingDefaults()` stays the lead's.
  b101's remaining 5421 (`a is A{x}`) is genuine: it warns alike with `f`'s type written.
SPEC QUESTION (QA): §8.1 doesn't say whether `{ [P in K | "c"]: Int }`, a union naming a member
  parameter, is "over one"; it is accepted silently today.
QA: (dizu, r51) first pass: fail — "§5.2 Field defaults, D33/T7 — ... A shared struct whose
  defaulted function field reads a second defaulted field, which in turn reads a third, is
  reported as a cycle (5112) although the chain has no cycle." Recheck after 6c168514d: "My one
  violation is fixed. The shared-struct chain (`h → g → f → x`, read through `->`) now checks with
  no 5112 ... All 3867 conformance tests pass." — approve.
REVIEW: (reto, r50) first pass: changes required (reviews/p2d.md, 7 quality findings). Recheck
  · 6c168514d: "VERDICT: approve. Findings 1–7 and the doc nits are resolved ... Left for the lead
  (nits): `plan.md` § P2d still says `b139d` checks (it is 5060, as design.md says);
  `caseBoundsOf` finds uses with `computedTypesIn`, the expansion graph with its private `usesIn`
  — two walkers for one question, either could serve both." The second nit is fixed after the
  approve (`matchUsesIn`, one walker for both).
RISK: an answer kept before a probe is still served inside it (the other direction of reto's risk);
  volatile entries compute again where a type match resolves or a default types (cost unmeasured). FormBuilder's two tsc slow tests fail in
  worktrees for lack of `node_modules/typescript` (environment).

REOPEN (release verify: test/condition-rewrites.test.ts) — done
SHIPPED: bdd9b084f. Cause: p2d's empty-meet check (5147) skipped a meet only where a condition part
  held it directly; `ista fmt` respells `and` as `&`, so `(struct { id: Int }) or Int? and Box<…>`
  became `struct { id: Int } | Int? & Box<…>`, whose meet, nested in the union, drew a 5147 the
  input never did. A meet a condition reads part by part (through `&`, `|`, parentheses, `?`:
  `bareJoins`) is now the condition's, judged whole (5834). Pinned by a case in
  condition-rewrites.test.ts covering both counterexamples (red before, green after). §4.2 and
  design/p2d-type-match.md say so.
QA: dizu (r51) — approve. REVIEW: reto (r50) — approve.
Checks: condition-rewrites.test.ts, test/conformance, src/compiler/checker: 13850 passed.

REOPEN 2 (release verify: editor-corpus rename sweep, 536 failures) — done
SHIPPED:
- f4004eaaf + 9fdb26ca7 (entries framework): a cycle's stand-in, made where first answered, read an
  input while the entry on top was one taken over (replaying, no input log): "An input was read by
  an entry not computing". The input reads a stand-in makes itself, in the frame on top as it
  starts, are now logged by no entry (its reader logs the member, never taken over, whose stand-in
  a later revision makes again); an entry the stand-in computes logs its own (reto's recheck:
  a global switch left such an entry stale across revisions). Both pinned in entries.test.ts.
- 7800dc9d4 revert: with the crash gone, renames gained false 5112s on field-defaults-typed-alone.
  Cause: p2d's debt-3 rule (answers told something runs not kept). The pre-existing
  `typingDefaults()` probe made a default's entry volatile; recomputed later outside typing, it read
  the field entries its first answer fed, a cycle the next revision replayed. Making their readers
  volatile too would keep nothing, so the rule is reverted.
DEBT: debts.md — p2d's share of the running/anyRunning debt is open again, with that evidence.
QA: dizu (r51) — approve. REVIEW: reto (r50) — first changes (the global switch), then approve.
Checks: editor-corpus-1 (1085) and checker revisions (slow) pass; foundation, checker, conformance,
  condition-rewrites: 14011 passed.
RISK: one run of editor-corpus-1's sampled rename ("keeps every diagnostic … sample 1 of 2") failed
  once, its seed lost to a filtered log; four reruns passed. Unreproduced: possibly the open
  ambient-state debt, possibly a pre-existing flake.

REOPEN 3 (D34: a mapped key union naming a member parameter) — done
- c93ab1419 refactor: `namesMemberParameter` split out of `namesOneType` (member-arguments.ts).
- cedafa579 feat: a mapped key union with any member a member parameter is 5135 (resolve.ts
  `memberUnionWritten`); a member-bounded associated type (`K.Key | "x"`) still keys one. §8.1
  states it; conformance case `MappedBeside`.
- 43b5d33b7 fix (reto's changes): 5135 points at the member that decided the report, found through
  `operandsJoinedIn` with a new `unionJoins` (operand-kinds.ts), not a hand-written walk; for a
  mapped key that is the member parameter, never an associated type beside it (`MappedPastKey`).
QA: dizu (r51) — approve: "§8.1 now says a mapped entry over a union naming a member parameter is
  also an error, reported at `K`. `[P in K | "c"]` and `[P in K | L]` over member parameters are
  5135 at the parameter. A literal-only union and a member-bounded associated type (`K.Key`,
  `K.Key | "c"`) still check. b242 and b242b: both still give 5135 at `K`. Conformance: all 3931
  pass."
REVIEW: reto (r50) — first changes ("Duplicate walk … `operandsJoinedIn`"; "The error can point at
  the wrong member … `{ [P in Self.Mode | K]: Int }` points at `Self.Mode`"), then approve.
Checks: conformance 08 and checker declarations (675) pass; tsc and biome clean. The totality sweep
  "never throws on broken programs" timed out once under load (187s of 120s); alone it passes in 47s.
RISK: that sweep runs at ~40% of its limit; it may time out again on a loaded machine.
