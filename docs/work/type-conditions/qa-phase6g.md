# QA — type-conditions phase 6g (6a191f75a..HEAD)

VERDICT: pass (no violation of decisions 37 or 38 as written; two ambiguities and one spec-sync note)

## VIOLATIONS

None.

## AMBIGUITIES (reported, not resolved)

1. Decision 38 on an open parameter. `fn f<S: Acc | Dev>(s: S) -> Int: s->id` is refused with 5220
   ("`*` and `->` read the value behind a shared struct, and a S isn't one"); so is `S: Acc` and
   `S in Acc` alone, which predates 6g. Decision 38 says "on a union" and "as decision 35's `.` does",
   and decision 35 covers union conditions too. Whether `->` on a type parameter bounded by a shared
   struct (or a union of them) is meant to read is not stated.
   repro:    `codesOf('shared struct Acc { id: Int, owner: String }', 'shared struct Dev { model: String, id: Int }', 'fn f<S: Acc | Dev>(s: S) -> Int: s->id')`
   observed: `[5220]`   expected: depends on the reading (a spec call).
2. `n == 1` on `n: Float | String` / `Float?` narrows nothing (a numeric conversion compares `1.0`);
   `n is 1` does the same, so `==` and `is` agree. Decision 37 says "as `is` does", so this holds; noted
   because the §11.3 text will need to say it.

## SPEC SYNC (phase 7, not a defect now)

The diff changes no file under `docs/spec/`. §11.3 still says "no other comparison narrows" and §10.2's
shared-struct text still says `->` reads one shared struct. Decisions 37 and 38 amend both.

## Checked and passing

- Decision 37: `==`/`!=` narrow like `is`/`is not` for a name, a field path, a tuple position, a nested
  path, a loop element, a comprehension filter, `elif`, `or`, `and`, `not`, early return, `while`, a
  union condition and a `<S: Circle | Rect>` bound; literal on the left too; `none` still works;
  members whose field may hold the literal (`Arc`) stay. 17 `==` bodies report exactly what their `is`
  twins do.
- Not narrowed, as §11.3's "what narrows": a call result, a `&` parameter, an assigned holder.
- `Int | Float` with `n == 1`: the true branch is not narrowed to `1` and runs right, since `1.0 != 1`
  (`f(1.0)` falls to the else, as with `is`).
- A last `elif k == "c"` after `"a"`/`"b"` is warned as decided (5421), as the `is` chain is.
- Decision 38: `x->id` on `Acc | Dev`, with different field types (`Int | String`), with three members,
  through an array element, `x?->id` on an optional union; a member lacking the field 5013; a write is
  refused; `*x` on a union is 5220; a member that is no shared struct is 5220; runs right with fields at
  different positions. `x->kind == "s1"` narrows nothing, with `==` and `is` alike (§11.3: a read through
  a handle doesn't narrow).
- `src/compiler/checker/constructs` and `src/compiler/lowering/flow`: 77 files, 1718 tests pass; biome clean.

## E2E TESTS ADDED

`src/compiler/checker/constructs/declarations/type-parameters/conditions/literal-equality-shared.spec.test.ts`
(49 tests, ~6 s, biome clean).
- 17 pairs: each `==`/`!=` body is checked against its `is`/`is not` twin for identical diagnostics, so a
  later phase that makes one narrow differently from the other fails here; plus a no-mismatch check.
- Members kept, no narrowing through a call or handle, assignment forgets, `Int | Float` runs.
- `->` on unions: reads, union of types, non-shared refusal, no narrowing through a handle, runs.

## UNCOVERED

- AMBIGUITY 1 (open parameter with `->`).

## ROOT CAUSES / DESIGN

- Decision 37 is one mechanism: `equalityOf` reports the value a side is tested for (`tested`), and
  `decided-conditions.ts` builds the same proof `is` builds, replacing the `None`-only path. A later
  change to `is` narrowing therefore reaches `==` without edits, and the pair test guards that.
- The numeric-conversion carve-out lives in `equalityOf` (`nested`, `fits === 'converted'`); it is the
  one place that decides `==` compares values, so §11.3's wording should name that rule, not `Float`.
- Decision 38 sits in `dereference.ts` `valuesBehind`, for `->` and `?->` only (`isLink`); `*x` stays one
  shared struct's. An open parameter never reaches `valuesBehind` (its type isn't a union), which is
  AMBIGUITY 1's cause.

## Follow-up (2bb1c729d, decision 38 as amended)

VERDICT: fail, one violation (a narrowed bound), the rest passes.

### VIOLATIONS

1. Decision 38: "`->` reads through a bound as `.` does". `.` reads a bound that a type test narrowed;
   `->` does not.
   repro:    `codesOf('shared struct S1 { kind: "s1", a: Int }', 'shared struct S2 { b: Int, kind: "s2" }', 'fn f<S: S1 | S2>(s: S) -> Int:\n  if s is S1: s->a else: s->b')`
   (the same with `match s: case S1: s->a case S2: s->b`; at run time it is a compile failure)
   observed: `[5220]`, "'*' and '->' read the value behind a shared struct, and a S & S1 isn't one"
   expected: `[]`, as the `.` twin gives: `struct Ci {kind:"c", r:Float}`, `struct Re {w:Float, kind:"r"}`,
   `fn f<S: Ci | Re>(s: S) -> Float: if s is Ci: s.r else: s.w` reports `[]`.
   Cause (design below): `valuesThrough` reads `openTypeBoundOf(handle)`; a narrowed `S` is the meet
   `S & S1`, whose bound isn't read.
   Not a regression of the acceptance lines (`s->id` under `S: Acc | Dev` works); it is the gap in
   "as `.` does". If narrowing a bound is deferred by the plan, say so and this is a deferral.

### Passing

- `s->id`, `s->owner` under `S: Acc`, `S in Acc`, `S: Acc | Dev`, `S: Acc | Tg` (union of their types,
  `-> Int` refused), `s?->id` on `S?`; a missing field 5013; `*s` 5220; a bound holding a non-shared
  struct or a shape 5220.
- Calls: `Acc`, `Dev`, `Acc | Dev` meet `S: Acc | Dev`; `Tg` is refused (5134).
- Writes: `s->id = 1` under `S: Acc` is accepted and runs (seen by the caller), as on `Acc`; under
  `S: Acc | Dev` it is read-only (5153), as on a union.
- A literal test through `->` narrows nothing, `==` and `is` alike, under a union type and under a
  union bound; a local copy (`const k = s->kind`) narrows.
- Runs: bound and union-bound reads, a union value passed to a union bound, a write through a bound.
- `constructs`, `rules`, `lowering/flow` suites pass; biome clean.

### E2E TESTS ADDED

Extended `.../conditions/literal-equality-shared.spec.test.ts` (now 59 tests, with a `->` through a
bound block: union-of-types, write rules, call conformance, local-copy narrowing, a running write).
Not added: the violation above (a red test; its repro is exact).

### ROOT CAUSES / DESIGN

- The gap is one reader: `dereference.ts` `valuesThrough` asks `openTypeBoundOf(handle)`, which reads an
  open type's bound but not a meet's of an open type and the tested struct; `fieldOf` (`.`) handles that
  case through `boundFieldOf` / `narrowsOpen`. Fixing it in `valuesThrough` per case would add a second
  narrowed-bound reader; the bound lookup `.` uses should be the one both call.
- The opaque-types parametricity change (`valuesBehind` beside `fieldsOf`) is the right home for "a
  parameter read behind a shared struct is used, so not opaque"; no hit found.

### Re-check (cdca36b47)

VERDICT: fail. The checker violation is fixed; lowering now crashes on the same program.

- Fixed: `if s is S1: s->a else: s->b`, `is not`, `match`, early return, a three-member bound and a
  narrowed write under `S: S1 | S2` all report `[]`, as the `.` twin does; `s->kind` after a test reads;
  a literal test through `->` still narrows nothing (`==` and `is`); `*s` after a test is still 5220.

VIOLATION
1. Lowering throws `Unreachable: A shared struct.` for a narrowed bound read with `->`, at any
   instantiation I tried (a union value, `S1`, `S2` alone). The `.` twin runs.
   repro:    a test calling `mainGives('String', 'const both: S1 | S2 = new S2{b: 6, kind: "s2"}\n`${f(both)}`', 'shared struct S1 { kind: "s1", a: Int }\nshared struct S2 { b: Int, kind: "s2" }\nfn f<S: S1 | S2>(s: S) -> Int:\n  if s is S1: s->a else: s->b')`
   (same with `match s: case S1: s->a case S2: s->b`; `f(new S2{...})` alone too)
   observed: `Unreachable: A shared struct.` at `lowering/flow/places/parts.ts` `readBehind`'s `fittedBehind`
   (`sharedValueOf(one.type)` is undefined), reached from `partRead`
   expected: `5 6 6` for `f(new S1{kind:"s1", a:5})`, `f(new S2{b:6, kind:"s2"})`, `f(both)`; the `.` twin
   (`struct Ci`/`struct Re`, `s.r`/`s.w`) prints `1.0 2.0`.
   What works: `s->a` in a branch with no narrowing read in the other (`if s is S1: s->a else: 0` runs);
   a union type `s: S1 | S2` narrowed runs; an unnarrowed bound runs.
   Cause (design): the read's handle type, once `S` is instantiated, is the narrowed meet/difference of
   the instantiation (`S & S1`, `S - S1`); `readBehind` unfolds only a union, so a narrowed type that
   doesn't reduce to a member or union of shared structs reaches `sharedValueOf` unresolved. `.` reads such
   types by name; `->` needs the same reduction of the instantiated narrowed type (and a dead branch, `S1 - S1`,
   must not crash, whichever member is passed).

TESTS: `literal-equality-shared.spec.test.ts` gains `->` through a narrowed bound runs (2 cases, `is` and
`match`); both fail now with the repro above, the other 58 pass. They are the net for the fix.

### Re-check 2 (57f187dea)

VERDICT: fail, one remaining crash (a write).

- Fixed: the read crash. `->` reads through a narrowed bound now run for `is`, `is not`, `match`, early
  return, a three-member bound, a shared field (`s->kind`), instantiations at `S1`, `S2` alone and at a
  union value, a call through a union-typed wrapper and a loop over an array of the union (`5 6`, `5 6 9`,
  `11`). My two run tests pass; `conditions` and `lowering/flow` suites pass.

VIOLATION
1. A write through a narrowed bound compiles, then lowering throws when the dead branch is instantiated.
   repro:    `mainGives('String', 'bump(new S2{b: 1, kind: "s2"})\n"ok"', 'shared struct S1 { kind: "s1", a: Int }\nshared struct S2 { b: Int, kind: "s2" }\nfn bump<S: S1 | S2>(s: S):\n  if s is S1: s->a = 7')`
   observed: `Unreachable: A handle holds no shape.` (lowering/flow/places/index.ts `stepped`, from `locate`/`writePlace`)
   expected: `ok`; the checker accepts the program, so lowering must not throw (`bump(new S1{...})` gives 7 and
   the union-typed `fn bump(s: S1 | S2)` form runs for S2).
   Note (ambiguity, not decided): the checker accepts `s->a = 7` through a bound narrowed by `is`, while
   `s->id = 1` under the plain union bound is read-only (5153) and `t.x = 1` through a struct bound is
   refused; whether a narrowed bound's write should be accepted at all isn't stated by decision 38.
   Cause (design): the read path reduces the instantiated narrowed handle type (10-line fix in
   `parts.ts`); the write path (`places/index.ts` `stepped`) still takes the unreduced `S2 & S1`/`Never`
   handle, so the two paths hold two handle readers.

### Re-check 3 (a604faf19)

VERDICT: pass.

- The write crash is fixed: `if s is S1: s->a = 7` under `S: S1 | S2` runs at `S1`, at `S2` (the dead
  branch, `ok`), and at a union value; `s->a += 7` (`12` after both), `inc(&s->a)` (`6`) and a `match` that
  writes in each case (`9`) run too. A single bound (`S: Wq`) writes and passes `&s->a` as before.
- Unnarrowed `s->kind = "s1"` under a union bound is still read-only (5153); a field the narrowed member
  lacks is 5013.
- `&s` of the whole narrowed handle to a `&S1` parameter is refused (5001), as `&t` of a narrowed
  `S: Ci | Re` is, so the two agree.
- `conditions`, `lowering/flow` and `narrowing` suites pass; biome clean.
- Earlier ambiguity stands for the spec text: decision 38 doesn't say a write through a narrowed bound is
  accepted, though the checker accepts it and the two paths now agree.
