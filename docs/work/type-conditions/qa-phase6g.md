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
