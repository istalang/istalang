---
description: the second round of review (2026-11-20) — proposal 6 with its decisions and plan, and the split into proposals 6, 19 and 20 — each finding explained with what is done, what was applied and the human's two choices; read for why proposal 6 and its plan changed on 2026-11-20
owner: tech-lead
status: archived
applies_to: istalang
last_verified: 2026-11-20
last_updated: 2026-11-23
tags: [review, proposal-6, proposal-19, proposal-20, familiar-forms]
---

# Second review

Historical review of the 2026-11-20 plan. Use the [post-P21 revalidation](revalidation.md) and [current batch plan](plan.md) for implementation.

Two fresh reviewers read the uncommitted docs. One read proposal 6, its decisions and its plan. The
other checked the split into proposals 6, 19 and 20 against the last commit. Their raw reports are
`research-raw/second-review-p6.md` and `research-raw/second-review-split.md`.

**The split lost nothing.** Every rule, decision, behaviour row, spec change, note and review
finding at the last commit exists after it, in the right proposal, and every reference resolves.

**Already done**, from your message:

- Proposal 20's rule on what may start a deferred call's operand is approved and recorded.
- Proposal 12 now matches: an early exit teaches the rest of the block (a new decision superseding
  "facts end with their bindings"); its facts hold in proposal 19's region; its parameters are one
  tuple (proposal 20); item names are no keys, and a mapped tuple keeps the names of the tuple it
  maps. The open issue about two regions for one test (X1 in `docs/review/proposal-issues-2026-11-19.md`)
  is marked resolved.
- The plan fixes no number of batches at once.

**Moved out:** the findings on proposals 19 and 20 are open items in `../narrowing/review-findings.md`
and `../trailing-lambdas/review-findings.md`, to settle when those proposals are planned.

**Your two choices** are first. Everything after them was applied once you approved.

**Applied 2026-11-20:** choice 1 (A), choice 2 and items 1–19, to the proposal, its plan, research
and decisions record. Item 10 and Rule 3 follow the type-algebra decision that the number
conversion is a step in checking literals, with literal types joining before values are built
(`../type-algebra/decisions.md`). Choice 2 is answered by proposal 21 (type algebra), implemented
before every other proposal: `holder()` takes no type argument, and its uses decide its mark.
Item 19's records are acceptance criteria of the batches that build them, since
`docs/arch/architecture.md` and `docs/reuse/` describe code that exists.

## Your choice 1: where a primitive's functions live

Proposal 6 declares `String` in `strings` and `Int` and `Float` in `math`, so `s.trim()` needs no
import. But it doesn't move the functions the prelude already has for them: `s.length`, `s.at(i)`,
`s.includes(x)`, `toString` and the operators stay in the prelude, beside `strings`' `trim` and
`split`. Two problems follow:

- No rule says where the next `String` function goes.
- Trait matching looks for a type's functions in its home module and the trait's. Today a user
  trait `trait Sized { fn length(self: Self) -> Int }` is met by `String` through the prelude's
  `length`, because the prelude is `String`'s home. Once the home is `strings`, that `length` isn't
  found. The research patched it with "also search the prelude", an exception made for this case.

```ista
trait Sized { fn length(self: Self) -> Int }
fn size<T is Sized>(x: T) -> Int: x.length()
size("abc")        # works today; after the move, only if the prelude is searched too
```

- **A. A primitive's functions move to its home:** `String`'s into `strings`, `Int`'s and `Float`'s
  into `math`. Every type then keeps everything about it in one module, and trait matching needs no
  exception. The batch grows: about ten declarations move, with their natives' keys, and the
  prelude and `strings` import each other (the spec allows import cycles).
- B. They stay split. Then the plan states where each kind of function goes, and "the prelude is
  searched for a trait's functions" becomes a general rule, not a fix for primitives.

**Answered: A.**

## Your choice 2: `holder()` in ista code

A mark says what kind of code a function is: simple, live, or ista (durable). A `Holder<M>` keeps
values of mark `M`. A call where nothing fixes `M` settles to simple, and a simple holder can't keep
an ista future. So in ista code the proposal's own example fails, far from where the holder is made:

```ista
const hold = holder()          # a simple holder: nothing fixed its mark
hold start(job)                # error 5616: an ista future in a simple holder
```

**Your direction:** the mark is decided where the holder is used, `hold start(job)`, never taken
from the code around it. A function value is simple data, so simple or live code may hold an ista
function and pass it on, to a `delegate` for one.

**What that takes.** Today a call's mark is settled when the call is checked, so `holder()` is
simple, live or ista right there. Deciding it later means the local `hold` keeps its mark open until
its scope ends, and each use adds what it needs:

```ista
const hold = holder()          # mark open
hold start(job)                # start(job) is ista code, so the holder is at least ista
hold onExit log(x)             # asks for no more than simple
```

The mark chosen is the least that every use allows; nothing asking for one leaves it simple; uses no
single mark allows are an error at the later one, naming the earlier. A lambda's mark is already
decided by what its body does (§6.4): this decides a value's mark by what is done with it.

**Question 2a: how general.**
- **A. One rule in the marks chapter:** any local whose type has a mark nothing fixed at its
  declaration keeps it open, and its uses in its scope decide it. `holder()` is its first user.
- B. `Holder` alone.

**Question 2b: where it goes.** It changes how every such call settles, and the checker settles
marks per call today, so it needs research of its own.
- **A. A proposal of its own.** Proposal 6 doesn't wait for it: until it lands, ista code writes
  `holder<"ista">()`, which works today and becomes unnecessary after.
- B. Inside proposal 6's lifetimes batch, which then grows and waits for that research.

**My recommendations: 2a A, 2b A.**

**Answered:** by proposal 21, which decides any type argument a local's declaration didn't fix by
its uses (2a, more general than A), and lands before proposal 6 (2b, neither option: nothing waits
and no `holder<"ista">()` is written).

## Proposal 6

1. **One way into the compiler for what it needs from the standard library.** Two batches each need
   a function from the std at compile time: regex literals check their pattern, and literal types
   need `Decimal`'s one normal form. Every compile result is cached on the `Program`, so a function
   handed in beside it would break that caching. **Applied:** the plan specifies one required
   member of the program's options holding both functions. The first batch to land creates it, and
   the second adds its function.
2. **Where `holder`, `start` and `onExit` are visible.** Today `holder` needs
   `import holder from 'lifetimes'`, `start` doesn't exist, and `onExit` is `defer` renamed, which
   is in the prelude. The proposal's examples use all three with no import. **Applied:** all
   three live in `lifetimes`, with `Holder` and `Deferred`, and the prelude re-exports them with
   `export … from`. No module imports them. Lifetimes then waits for home modules' `export … from`,
   or its 170 migrated `hold` sites would gain imports to remove later.
3. **A regex literal finds `regex` the way a duration finds `time`.** Some modules are loaded in
   every program (prelude, `time`, `json`, `lifetimes`, `testing`), and `time` is the one whose
   types every duration literal has. The proposal instead had a module holding a regex literal load
   `regex`, giving as its reason that the prelude importing it would load `json` everywhere. But
   `json` already loads everywhere. **Applied:** `regex` joins those modules, and the
   loading-by-literal rule and its wrong reason go.
4. **Batches cut by feature, risky work first.** **Applied.**
   - Home modules (`export … from`, primitives' homes) and the literals (operator lines, `"""`,
     regex) are separate features in one batch. They become two batches.
   - Escapes move into the literals batch, which already owns the scanner, so it waits for nothing
     but the rename.
   - Enum constants move from the compiler quick wins into literal types: both edit the same
     constant code.
   - The plan starts the riskiest batches first: home modules (two modules importing each other,
     trait matching), literal types (choosing between `add(Int, Float)` and its kin), literals (the
     scanner reading `/` by context).
5. **Structure before behaviour.** Each batch's behaviour rests on a refactor the research found.
   **Applied:** each batch's scope names its structural commit, made first:
   - one reader of a module's exports, replacing seven direct reads (home modules);
   - "a compile-time literal" replacing "a written literal" at about ten places (literal types);
   - `_ =` reusing must-use's definition of holding (lifetimes);
   - one place where a field named in source is resolved (fields).

   That last one matters most. Field lookup runs through seven helpers today, and a privacy check
   called from each would be forgotten by the next one. One resolution that every named use goes
   through, and that alone checks privacy, can't be skipped. Field loops, `keyof` and decoding keep
   their own path, which never checks.
6. **`//` and regex literals.** Proposal 6 removes `//` but keeps `a // b` as an error naming
   `math.div` and `math.floorDiv`. A regex opens at a `/` after an operator. If `//` stopped being
   one token, `a // b` would scan as `a /` followed by a regex. **Applied:** `//` stays one token,
   scanned before any regex decision, and the parser reports the error on it.
7. **Fractional literal types need one form.** `12.50` and `12.5` are one number, but a type keyed
   by its written digits would make them two types. And a test between two such types is decided
   "never equal" when they differ, though two different decimals can round to the same `Float`:

   ```ista
   const p = 0.1
   const q = 0.1000000000000000055511151231257827
   if p == q: …       # decided "always false" and dropped, yet true when run as Floats
   ```

   **Applied:** a fractional literal type's identity is its exact decimal in `Decimal`'s one
   form (the written digits are only how it's spelled), and fractional literal types never decide a
   test.
8. **An alias's defaults.** An alias may write defaults that differ from its target's, but calling
   it calls the target, so they'd be written and never used:
   `@AliasFor{"slice"} fn sub(self: String, start: Int = 1, …)` would run with `slice`'s `start = 0`.
   **Applied:** an alias writes no defaults and takes its target's.
9. **`\0` before a digit.** In C and Python `"\012"` is a newline (octal). Under the proposal it
   would silently be NUL then `"12"`. **Applied:** `\0` followed by a digit is an error.
10. **Joins and unions the rule left open.** **Applied,** as the type-algebra decisions settled
    it: literal types join before values are built, so `[[1], [2.5]]` is an `Array<Array<Float>>`;
    the conversion is a step in checking, never a fit of a built value. A fractional literal where `Float | Decimal` is
    expected takes neither and asks which, as an integer already does.
11. **A backslash in a regex** pairs with the character after it, as in JavaScript, so `\\/` ends
    the literal. **Applied.**
12. **`ista fmt` on a module that fails to check.** **Applied:** it renames only the alias uses
    that resolved, and with no program it renames nothing.
13. **The rename batch changes one behaviour.** `fn add(x: Int, y: Int)` stops clashing with the
    prelude's `+`. **Applied:** that batch carries this row's test, failing before and passing
    after. It leaves `floorDivide` alone, since the operator-semantics batch deletes it.
14. **The behaviour table gets a Rule column**, so each batch knows its rows. **Applied.**
15. **The closing review names its diff:** from the commit the rename starts from to the last
    batch's merge. **Applied.**
16. **How proposals 19 and 20 fit around this plan.** **Applied:** proposal 20 after the rename
    and lifetimes, since its block forms need `onExit` and `start`. Proposal 19 after the compiler
    quick wins, whose `x?` error it turns into a warning, and after literal types, whose "always
    true" message it shares.
17. **Superseded decisions.** The Decisions list keeps history, such as decision 29's
    "`none` prints `""`", unmarked where it stands. **Applied:** each superseded decision says
    "(superseded by N)" in place, and the front-matter is updated.
18. **Small fixes from the split review:** **Applied.**
    - the plan names the second meeting point with proposal 20 (`?` refused inside a deferred call
      counting an optional's `?`);
    - "Lost" stops listing `Map.set`, which doesn't compile today, and lists `defer` once;
    - decision 56 also names decision 20's `g expr` part as moved.
19. **The architecture doc** also records the std seam (1), `regex` among the always-loaded modules
    (3), and the one field-naming point (5), the last in `docs/reuse/`. **Applied** as the acceptance
    of the batches that build them.
