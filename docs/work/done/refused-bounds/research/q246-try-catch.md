---
description: Q246 raw research — root cause of the 25 `try {…} catch` failures (class 6) the E4 callee/receiver-joining prototype left, the two mechanisms behind them, the prototype fixes that clear them, and what they mean for the design's "settle now" rule; read before implementing Q246's joining or its settle-now step
status: active
last_updated: 2026-12-16
---
# Q246: class 6 (`try {…} catch`) under joining — raw findings

Evidence only. E4 (`q246-callee-receiver-joining.md` §3) reproduced in a scratch worktree of `61e4e578b`, quick
tier: 27 failures = the 25 class-6 tests + `invalid-settling.ista` (class 5) + the environmental FormBuilder
generator test, as the research reported. Repros checked with `ista check` from a scratch folder.

Verdict: class 6 is **two mechanisms, neither a contradiction of joining**. One is a pre-existing inference bug the
joined callee exposes (a plain call already hits it on main); the other is the E4 settle-now step not doing what
settling does. Fixing both clears all 25.

## 1. Futures: a member variable refuses an open variable (20 of 25 tests)

`live async fn b1() -> Int: await try { await lengthLater("") } catch fn e: 0`.

- The joined callee reads as `Tried<Future<Int, Live>, M', "future">`. `W'` is already fixed at the `try` call's
  join (`ConstraintScope.#reducedFirst` judges the work lambda, then fixes what `RowOf<W'>` waits on), so the row
  is **reduced**: the third argument is the literal `"future"` carrying its alias's written form (`alias`), which
  the printer shows as `RowOf<Future<Int, Live>>`. `RowOf` is a red herring. E4 does not even settle this callee
  now (nominal, no computed type left).
- `M'` is `try`'s `M: Persistence`, still open: nothing but the scope's final solve bounds it.
- The future rows are `K async fn op_call<…, K in Persistence>(esc self: Tried<Future<T, K>, K, "future">, …)`:
  `K` is a **member parameter**. The receiver match relates `M'` to `K'` (`VariableBinding.between` →
  `equal(K', M')`) → `#filling` → `settling/fillings.ts` `fillingOf`: `isOneMember(Live | Ista, M')` is false (a
  bare variable within `Persistence` is not "one member"), so it fills nothing and the match fails. Every row
  fails → `reportUnmade` → `abandon` → re-chosen with solved types → 5002 (the handler lambda abandoned prints
  `sendable fn(?) -> ?`; with no lambda in the way it is 5380).
- The Result/optional rows (`ctl`: `try { parsed("") } catch fn e: 0`) use `M: Persistence`, not `in`, so `K'`
  relates to `M'` freely: why they pass. `const t = try {…}` then `t catch …` passes because the local's
  initializer scope settles `M'` to `Live` first.
- **Pre-existing, not Q246's**: the plain call fails on main (refused-bounds HEAD, unpatched):
  `await op_call(try { await lengthLater("") }, fn(): catch fn e: 0)` → 5380. A toy without `try`:
  `struct Box<W, M: Persistence>`, `K async fn op_call<T, K in Persistence>(esc self: Box<Future<T, K>, K>, x: Int)`,
  `await box { await lengthLater("") }(1)` → 5380 under joining, clean when settled alone; same with
  `K: Persistence` in place of `K in` → clean. Joining only makes the receiver choose as its plain call does
  (§6.2), which surfaces it.
- Generic code is consistent with this: `M fn g<T, M: Persistence>(b: Box<T, M>) -> T: run(b, 1)` with
  `K fn run<T, K in Persistence>` is 5001 on main, rightly (`M` may be `Never`). The bug is only for a
  *variable*, which hasn't settled yet.

**Fix (design terms): a member variable given an open variable whose own bound holds members of its union alone
is filled by that variable; being one member is then a fact of what it settles to.** Prototype (in `fillingOf`):

```ts
given.kind === 'variable' && withinMembers(union, given, fitting)  // → { kind: 'fills', type: given }
function withinMembers(union: Type, given: Type, fitting: Fitting): boolean {
  const bound = openTypeBoundOf(given, fitting);
  return bound !== undefined && membersOf(bound).every((member) => isOneMember(union, member, fitting));
}
```

- The unrestricted form (any bare variable fills) cleared the same 20 but broke `clashes.test.ts`
  (`<S in "a" | "b">(a: S)` vs `<T: Stringable>(a: T)` became order-dependent): a variable that may settle
  outside the union must still be refused. The restricted form passes it.
- Not verified: the report when such a variable settles to `Never` (no member) — the existing completion check
  (`reportNotOneMember` / 5613) is expected to catch it; worth a conformance case.
- Fits the design; independent of joining, so it can land first (own tracker line), with the plain-call repro
  above as its conformance test (§8.1 member parameters).

Side observation, not in the suite: a non-async toy, `box { l() }(1)` with `live fn l()` and
`K fn op_call<T, K in Persistence>(self: Box<T, K>, …)`, still gives 5613 with this fix; its plain call
`run(box { l() }, 1)` gives 5613 on main too. The block lambda is judged `sendable fn() -> Int` (mark taken from
the open expected `M'`, not from calling `l`), so `M'` settles `Never`. Separate pre-existing issue (lambda mark
inference under an open expected mark); not part of class 6.

## 2. Result rows with a bare variant in the work: settle-now ≠ settle (5 of 25 tests)

`fn a() -> Int | Bool: try { Ok(parsed("")? + 1) } catch fn e: true` (also `try { Ok(1) } …`,
`try { Ok<Int, String>(1) } …`; `try-catch.ista` l.70/73, `try-catch-forms.test.ista`).

- The work lambda's tail `Ok(…)` is a bare variant call: a **placeholder** of the outer scope (`postponed.ts`),
  its expectation the bare variable `W'`. So `#isReady` is false (head unknown), and `#reducedFirst` leaves
  `RowOf<W'>` an unreduced `match` computed type at the join.
- E4 settles the callee now (it holds a computed type). `settledNow` → `#judgeGiving` judges *ready* placeholders
  only → `Ok(…)` stays unjudged → `fixIn` can't fix `W'` (its only bound waits on it), fixes `M'` to `Never` →
  `Tried<W', Never, RowOf<W'>>`. `op_call` lookup: the `"result"` and `"optional"` rows both fit an unreduced
  `RowOf<W'>` → **several** (5003) → `reportUnmade` abandons → the final 5002 with `Result<Never, String>` is a
  cascade of the abandonment, not an ordering fix to `Never` as the earlier note guessed.
- Judging `Ok(…)` anyway (as settling's `#judgeAll` would: ready first, else via `fixToward`, else one waiting
  on no other, else the first) fixes `Ok(1)` / `Ok<Int, String>(1)` but not the `?` case: `fixIn` →
  `fixVariable(W')` → `settledBefore` fixes `Ok`'s `E'` **first, alone, with no bounds → its default `Error`**.
  `E'` learns `String` only from the lambda's **open agreement** (`open-agreement.ts`): the tail `Result<T', E'>`
  and the `?` exit `Result<Never, String>` are both lowers of the agreement's result variable, linked through
  one shared instance, which only a joint solve reads. Result: 5405 "'?' would return an Err of String from a
  function whose Result holds Error", `W'` unsettled, 5003/5002.
- Base (callee settled alone) runs `#judgeAll` then `solveJointly`, so it gets `W = Result<Int, String>`.

**Fix (design terms): settling now settles the part as settling the scope would, restricted to what the part
waits on** — both halves needed (each alone leaves `a` failing):

1. judge every placeholder giving what the part waits on, in settling's order (`#readyOf` with its `fixToward`,
   else one waiting on no other, else the first), not only ready ones;
2. fix the part's variables and their `settledBefore` closure to what solving every variable together gives
   (prototype: `solve` a copy of the scope's system — locals' held variables left open — then `fixAs` each
   variable of the closure whose solution is closed), not variable by variable through `fixVariable`.

Equivalently: what settling the callee alone gave it on main, computed only when the call needs it. Prototype:

```ts
// ConstraintScope.settledNow
this.#judgeGiving(type); this.#judgeAllGiving(type);   // ready first, else #readyOf / no-other / first
root.fixJointly(type, this.#settlingOf(), this.#locals?.held() ?? new Set(), site);
root.fixIn(type, this.#settlingOf(), site);
```

## 3. Prototype runs (quick tier, failures excluding the environmental generator test)

| run | change over E4 | failing | notes |
| --- | --- | --- | --- |
| E4 | — | 26 | 25 class 6 + `invalid-settling.ista` (class 5) |
| A | any bare variable fills a member variable | 5 | the 5 §2 tests + `invalid-settling` + `clashes.test.ts` (new, order-dependent clash) |
| A+B+C | A, §2 step 1, §2 step 2 | 3 | `invalid-settling`, `invalid-send-sets.ista` (new), `clashes.test.ts` |
| A2+B+C | §1's restricted filling, §2 steps 1–2 | **2** | `invalid-settling.ista` l.156, `invalid-send-sets.ista` l.112 |

The 2 left are one shape, class 5: `mkNoDefault()()` (`fn mkNoDefault<M: Persistence>() -> Fn<(), Int, M>`, and
the `S: Captures` twin). Nothing bounds the variable; base reports the marked 5100 `Can't infer`. E4's `fixIn`
left it open (→ extra 5606); the joint solve's error-settle fixes it silently (→ 5100 lost). The design's step 3
("reports and settles to the error type one nothing bounds, 5300 / 5100, as locals do") is exactly the missing
piece; not prototyped.

## 4. What this means for the design (`design.md` § Every callee and receiver joins its call)

- Joining stands: no class-6 test needs a callee read alone.
- Add a prerequisite, independent of joining: §1's member-variable filling rule. It fixes the plain-call form on
  main too.
- Reword settle-now steps 1–2: step 1 judges every placeholder the part waits on in settling's order (bare
  variant calls and other non-lambda placeholders included, ready or not), step 2 fixes the part to the joint
  solution, not "each by §8.1's steps". A per-variable fix commits a default before a deferred relation (open
  agreement of a lambda's producers, its `?` exits) reaches the variable. The "one home" serving locals too
  should use the joint form; whether `locals.settledNow` (`OpenLocals.settleNow`, also per-variable `fixIn`) has
  the same latent gap was not checked.
- Trigger: the `a` case is an **ambiguous** lookup (`several`), not "finds no member" or "can't be called as is".
  The design's trigger list needs "the callee's or receiver's type holds a computed type its scope still holds"
  (E4's condition), or "a lookup the open type leaves ambiguous".
- Class 5's `mkNoDefault()()` needs step 3 as designed.

Prototype edits were made in a throwaway worktree (env-gated, `FIXA2`/`FIXB`/`FIXC`) and are not kept.
