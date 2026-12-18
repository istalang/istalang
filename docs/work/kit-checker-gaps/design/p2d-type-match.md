---
description: kit-checker-gaps design, Type match and conditions (P2d, `checker/types/algebra`, `resolution/type-matches`, patterns) — read when building or examining that phase
status: active
last_updated: 2026-12-18
---
# Type match and conditions (P2d, `checker/types/algebra`, `resolution/type-matches`, patterns)

- **T7 · B100, B101 (D33; `research/b100-b101-field-reads.md`).** A read of one field never needs the
  others; `is`/`match` judge the whole struct. B99's rule is completed: a default is checked with
  only the earlier parameters it names declared (`parametersRead`), so it never types a parameter
  it doesn't read. `x->f` reads behind the handle through the link's value as a link reads it
  (`linkedValueOf`): a field its default is typing now stands for itself, and a read of that field
  goes through its own entry (`Layouts.fieldNamed`), the cycle a default reading itself is; while a
  default types, every field typed by its default stands in that value, none typed eagerly, so a
  chain `g → f → x` types each alone. B101
  stays a cycle: 5112 is reported at the field (from the defaulted-parameter entry), naming it and
  suggesting its type. `b100` checks; `b101` is 5112 at `f`. Seam first: `fieldNamesOf` (a struct's
  names without typing its fields), as struct-ness tests read it.
- **T1 · B139 (D14).** An unreduced type `match` is known by the union of its cases' types, each
  `infer` at its bound, for fitting and member/template lookup: `openBoundOf`'s `knownCasesOf`
  gains the `match` case, `caseBoundsOf` beside `caseTypesOf` (`types/written/matches/type-match.ts`).
  A case is unknown where its written type reaches its own alias again (a use of it, or of an alias
  whose cases reach it: `TypeMatchQueries.reachedFrom`, the expansion module's transitive reach),
  holds an unbounded `infer`, or is typed in error; and so is every use asked while a type `match`
  resolves (`TypeMatchQueries.resolving`, the entries framework's running probe over the match
  tables, since the matches a use reaches can't be named without reading them; a stand-in for a
  running match was rejected: every member of its cycle would answer it, losing the match itself).
  **[spec] §4.6** replaces "opaque and equal only to the same alias" with the bound. Repros
  `b139`–`b139c` check; `b139d` (a template over the bound) stays 5060, as over `T: Int | String`.
- **T2 · B902, Qp4d-1 (D21) (`resolution/type-matches`).** Root-cause first for B902: an `and` case
  matches when each part matches, bindings unioned (`infer-beside-fixed-and`). Qp4d-1: a top-level
  union case holding `infer` beside fixed members is an error by extending 5892 (which refuses
  `exactly U` for the same distribution reason), with its `match (T,)` hint; no new code. **[spec]
  §4.6** says so.
- **T3 · B170 (D15), B176 (one emptiness reading).** A written meet empty for every
  instantiation is 5147 where written, spelled as its parts are: an `inhabited` `NotedCheck` noted by
  `meetTypeOf` asks the emptiness algebra, then whether a struct part misses what an open part is
  known to meet (`rootGoals.meets` against `knownOf`): a struct value's type is that struct, so
  `U & { y: String }` and `U & { x: String }` under `U: { x: Int }` hold none, nor `U & P` under
  `U: Named` with `P` unnamed. A meet a condition reads part by part (through `&`, `|`, parentheses and `?`, `bareJoins`) is the condition's, judged whole (5834), as `ista fmt` respells `and` as `&`. A meet an
  instantiation empties keeps its written spelling (`typeText` reads the operator spelling off a
  `Never`), so B176 reports `Expected Int & (Int,), found Int`.
- **T4 · B242 (D20).** A mapped entry over a member parameter is 5135 at its `K`, where condition
  resolution (`conditions/resolve.ts` `memberUnionWritten`) refuses any member union naming one
  type; a member-bounded associated type (`[F in K.Key]`) still keys one, as §5.2 has it.
- **T5 · B257, B700 (patterns).** On an open part, a base made of finitely many literals (`Bool`)
  is taken as its literals under the base's key, as a literal there is (`constructors-of.ts`
  `openMemberTaken`), so `case true`/`case false` then `case Bool` warns 5401 as over `Int | Bool`.
  A bare generic alias names no type a pattern can test: one rule (`covers.ts`
  `bareAliasProblem`), asked by selection before any member is selected and by destructuring (an
  `any` part's downcast keeps 5154).
- **T6 · B600.** A spread in a struct literal of an opaque type reads the fields its shape names,
  each `S["x"]` (`structs.ts` `openShapeOf`, §8.6), so an item writing one is judged as a write is
  (5840 under `x: Int`); `update-copy` checks under `x: exactly Int`.
