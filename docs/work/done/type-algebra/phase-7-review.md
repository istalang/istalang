---
description: review of proposal 21's phase 7 (inference — "not yet", B124, use-site inference, B142), round 13 over 6ceaccd7 (approve), round 12 over 94aa5afa and c9fa9af1 (approve), round 11 over 7fe1bc28, round 10 over 45ec94d3, round 9 over 5eec20c2 and 0243fb00 on 0af82bea, round 8 over 6ba40533 (approve), round 7 over 5d6292dd..b6deabd7, round 6 over c7c29a00 and 3215a5c7 on f72d8dc1 (approve), round 5 over aff416eb..8ed23d64, round 4 over 3aa7488b (approve with debt), round 3 over 8adf548e, round 2 over the fix f37f0079 (base aa4433ef), round 1 over c3ee2407..fa31b1f7 — read before fixing phase 7 or reviewing its fix
owner: reviewer
status: active
applies_to: istalang
last_verified: 2026-11-21
last_updated: 2026-11-21
tags: [review, proposal-21, type-algebra, phase-7]
---

# Phase 7 review — inference

## Round 13: 6ceaccd7

```
REVIEW: phase 7, round 13
VERDICT: approve
```

**Round 12's nit is resolved.** A judged set of uses settles with the local's own `Settling`:
- `conflictingUses` takes a `JudgedLocal` (`variable`, `settling`, `fitting`), and
  `apartOnlyPastBudget` reads the same one.
- `Inference.settlesOn` runs the settling through `CallVariables.settlingFor`, and `system/uses.ts`
  passes it to `settleOne`.
- The fresh system's parameter is the local's variable itself, so the settling is asked with the
  key it was made for.

Every probe from rounds 1–12 gives the same result. `open-locals.test.ts`, `settled-records.test.ts`
and `question-budget.test.ts` pass: 313, plus the one expected failure that cites B158.

### QUALITY — must fix

None.

### ARCHITECTURE DOC

Accurate.

## Round 12: 94aa5afa, c9fa9af1

```
REVIEW: phase 7, round 12
VERDICT: approve
```

The probes were run with `ista check` on the worktree's `dist`, which holds `c9fa9af1`.

| Item | Status | How |
| --- | --- | --- |
| R11-1. An unnamed fix still possible | **resolved** | The node is required on `Scopes.settledNow` and `choosing`, so a fix with no choice to name no longer compiles. Every path passes one: `bodySite` and `UseSite.settled`, `CallApplication.node`, `Taking.site`, `reportedFit`. `st(xs[0])` for `fn st<T is Stringable>(y: T)`, then `xs.push(none)`, names `st(xs[0])` as the choice, and is a test. |
| Q101. Two definitions of "one type" | **resolved** | `haveOneType` and its join are gone. `conflictingUses` asks `Inference.settlesOn`, which adds the uses as bounds through a fresh system's store, by its own agreement rules, then calls `settleOne` (`system/uses.ts`). `ti(xs[0])` then `ts(xs[0])` is now 5310 naming `ti(xs[0])`, and is a test. The tracker row is removed. |

Every probe from rounds 1–11 gives the same result. 3200 pushes check in 1.5 s. Each judgement
builds a throwaway `Inference`, so the locals' own store is never touched. `infer.ts` and
`system/index.ts` pass the line rule (Biome counts code lines).

### QUALITY — must fix

None.

### Nit, not blocking

`conflicting-uses.ts`' `settles` settles with `settlesFreely`, not with the local's own `Settling`
(a mark's least allowed, a call's default), which the body's settling uses. For a type argument
with no default they agree. Pass the settling from `OpenLocals` if a mark's conflicting uses ever
report oddly.

### ARCHITECTURE DOC

Accurate. docs/reuse names `settlesOn`.

## Round 11: 7fe1bc28

```
REVIEW: phase 7, round 11
VERDICT: changes required (R11-1, small)
```

The probes were run with `ista check` on the worktree's `dist`, which holds `7fe1bc28`.

| Round 10 | Status | How |
| --- | --- | --- |
| R10-1. A choice's fix named as the first use | **resolved where a site is passed** | A choice made now fixes with an equal bound marked `chosen` at its node (`fixedBound`, role `chosen`). `conflictingUses` names it: "where a choice made now settled it as Int", with a note at the choice. This holds for `xs[0] + 1`, `xs.sum()`, `xs.nope()` and `xs[0].nope()`. One path passes no site (R11-1). |
| R10-2. Does a failed choice keep its fix? | **resolved, (a)** | A choice keeps what it settled even where it then fails. `settledTentatively` and `settledApart` are gone, and `decisions.md` records it beside A1. A typo now gives 5214, then a true 5310 naming the typo as the choice that settled the type. |

Every earlier probe gives the same result.

### QUALITY — must fix

R11-1. **Make illegal states unrepresentable: an unnamed fix is still possible, and one path makes
it.** `settledNow` and `choosing` take `site?` as optional. `UseSite.settled`
(`contexts/use-site.ts:70`), the path an instantiation's constrained type arguments settle by
(`Settling.chosenNow`), calls `scopes.settledNow(type)` with no site. So R10-1's false message
survives there:

```ista
fn st<T is Stringable>(y: T) -> Int: 1
let xs = []
xs.push(1)
st(xs[0])          # T chooses its witness now: the item type is fixed as Int, unnamed
xs.push(none)      # 5310: "gives None, where an earlier use gave Int: no one type allows both", note at push(1)
```

Fix: make `site` required on `settledNow` and `choosing`, so the compiler rejects a fix with no
choice to name. Pass the call's node through `UseSite`: `bodySite` is built where the call is
known. Add the program above as a test.

### ARCHITECTURE DOC

Accurate. `decisions.md` records the choice made now keeping its fix.

## Round 10: 45ec94d3

```
REVIEW: phase 7, round 10
VERDICT: changes required (R10-1; R10-2 is a decision to make)
```

The probes were run with `ista check` on the worktree's `dist`, which holds `45ec94d3`.

**R9-1 is resolved where it was raised.** `methodsFor` looks the receiver up again on
`settledTentatively`, a copy of the locals' system (`OpenLocals.settledApart`), so the probe fixes
nothing. The local is fixed only when the lookup then finds a method, or when nothing decides it yet
(the one 5300). Each case now holds:
- `xs.push(1)`, `xs.nope()`, then `xs.push(none)` gives only the 5214;
- `xs.sum()` for `fn sum(self: Array<Int>)` is found and fixes the item type;
- everything earlier is unchanged, and 3200 pushes take 1.5 s.

### QUALITY — must fix

R10-1. **A 5310 against a type a choice made now fixed names the wrong earlier use, and says
something false.**
- **Why.** `settleNow` fixes a variable with no site (`fixIn`, then `settleAs`). By design
  (`conflicting-uses.ts`' banner) that fix "counts toward both, though neither names it". So the
  report names the first written use instead:

  ```ista
  let xs = []
  xs.push(1)
  const n = xs[0] + 1   # the `+` chooses now: the item type is fixed as Int
  xs.push(none)         # 5310: "This use gives None, where an earlier use gave Int: no one type
                        #  allows both", note at xs.push(1)
  ```

  `push(1)` and `push(none)` do allow one type, `Int?`. What refuses `none` is the `+`. The same
  happens after `xs.sum()` for `fn sum(self: Array<Int>)`.
- **I passed this in round 7.** I listed this very program (k6) as "the right pair". It isn't, and
  I missed it.
- **Fix.** Give a choice's fix the site of the choice: the node `BodyContext.settled` reads, and the
  receiver in `methodsFor`. Then `conflictingUses` can name it as the earlier use, with a message of
  its own ("where `xs[0] + 1` settled it as Int, a choice made now"). Add the program above as a
  test.

R10-2. **No double standards: does a failed choice keep its fix? Two answers now.**
- **The answers.**
  - `methodsFor` (a receiver holding an open local) keeps it only when a method is found.
  - The read seam (`BodyContext.settled`, then `choosing`, then `settledNow`, for a value whose type
    is the open variable itself) fixes before the consumer chooses, and keeps the fix when the
    choice fails.
- **Probe.** `xs.push(1)`, `xs[0].nope()`, `xs.push(none)` still gives the 5214 and then a 5310 at
  `push(none)`. The same holds for any failing choice through the seam: an operator, a pattern,
  `??`.
- **Pick one rule.**
  - (a) **Keep.** A choice made now settles first, whatever follows (A1 read literally). Then
    `methodsFor`'s tentative path is an exception the read seam doesn't share. With R10-1's fix, the
    cascade at least names the failed choice truthfully.
  - (b) **Drop.** A failed choice fixes nothing, per AGENTS' "probes do not mutate". Then the seam
    must settle tentatively and commit once the consumer's choice succeeds. That puts a commit step
    back at each choice site, the per-site shape R2-1 removed.

  I'd take (a), with R10-1's naming, and make `methodsFor` follow it: drop `settledTentatively`. The
  receiver's settling is a choice made now like any other. This is the tech-lead's call, and it
  should be recorded in `decisions.md` beside A1 either way.

### ARCHITECTURE DOC

Accurate. Note the R10-2 decision in `decisions.md` once it is made.

## Round 9: 5eec20c2, 0243fb00, rebased on 0af82bea

```
REVIEW: phase 7, round 9
VERDICT: changes required (R9-1, small)
```

The probes were run with `ista check` on the worktree's `dist`, which holds `0243fb00`.

**Resolved since round 8:**
- **Round 8's note is filed as Q101,** owned by phase 8, with the reason (`infer.ts` is at its size
  limit).
- **QA's R6-1.** `methodsFor` returns the receiver's type as the methods were looked up by. A
  missing member names the settled type (`xs.push(1)`, then `xs[0].length()`, gives
  `Int has no field or method 'length'`), and no 5214 follows a 5300 (`const xs = []`, then
  `xs[0].length()`, gives 5300 alone).

Every earlier probe still gives the same result.

### QUALITY — must fix

R9-1. **AGENTS: "probes do not mutate"; one mistake, reported once.** Where no method is found,
`methodsFor` settles the receiver with `settledNow`, which fixes the local for good. It does so even
when the settled lookup finds nothing too, that is, when the call is a mistake anyway. That fix then
refuses the local's valid later uses:

```ista
let xs = []
xs.push(1)
xs.nope()          # 5214: Array<Int> has no field or method 'nope'   (the one mistake)
xs.push(none)      # 5310: "gives None, where an earlier use gave Int: no one type allows both"
```

Without the typo the program is accepted: `Int` and `None` join to `Int?`. So the second report is
false, and fixing the typo makes it disappear. The settling exists so that a method declared for one
instantiation (`fn sum(self: Array<Int>)`) can be found, and that is a real choice made now.

Fix: settle the receiver tentatively: a mark on the root's store, rolled back when the settled
lookup finds nothing. Keep the fix only when the lookup then finds a method. The report can still
name the tentative type. Add the program above as a test.

### ARCHITECTURE DOC

Accurate.

## Round 8: 6ba40533

```
REVIEW: phase 7, round 8
VERDICT: approve
```

The probes were run with `ista check` on the worktree's `dist`, built with `6ba40533`.

| Round 7 | Status | How |
| --- | --- | --- |
| R7-1. 5310 names the wrong pair past two uses | **resolved** | `wiring/body/conflicting-uses.ts` walks the written uses in code order (`BoundUse`, with its role, from `Inference.usesOf`, refused uses included). The later use is the first that leaves no one type, the earlier the first it can't share one with. The budget check judges the same set. `push(1)`, `push("a")`, `push(2)` now names `push("a")` against `push(1)`, and so does `push(none)` third. Four uses with the conflict in the middle, and a use through a place (`ti(xs[0])` then `push("a")`), name the right pair. |
| Debt: `conflictingUsesNoted` on the root `TypeRules` | **resolved** | Gone from `TypeRules`. It is an `Inference` option, `notesConflictingUses`, passed through `Given` and the system's constructor. `joiningOf` gives the system and the pair check one `Joining`. |
| Question: the second asking's gate | **resolved** | `chosenWithBudgetHolding` gates on the candidates' parameter types too. |

Every probe from rounds 1–7 still gives the same result, and 3200 pushes check in 1.5 s.

### QUALITY — must fix

None.

### Note, not blocking

**DRY: `haveOneType` restates settling's decision, simplified, and the two can disagree.** It
answers "one type" where the lower bounds join and the join fits every upper bound, and "yes" where
there are no lower bounds. Settling (`settle.ts`) has more steps: the upper-bound step and the
default. With two incomparable upper bounds and nothing flowing in, settling fails while
`haveOneType` says yes. No pair is then found, and the report falls back to 5300:

```ista
let xs = []
ti(xs[0])        # fn ti(n: Int)
ts(xs[0])        # fn ts(s: String)
                 # 5300 at the [], not 5310 naming ti(xs[0])
```

Low: rare, and 5300's advice to annotate still works. Asking `settleOne` over the prefix, as
settling itself does, would keep one definition of "one type". Fold it in if this file is touched
again.

### ARCHITECTURE DOC

Accurate. docs/reuse names `conflictingUses`, `usesOf` and `notesConflictingUses`.

## Round 7: 5d6292dd, 31cad192, b6deabd7

```
REVIEW: phase 7, round 7
VERDICT: changes required (R7-1, small)
```

The probes were run with `ista check` on the worktree's `dist`, built with `b6deabd7`.

**Resolved since round 6:**
- **Note 2:** "run now, or once the locals settle" is one `Scopes.settledFor`, used at all four
  sites.
- **Note 1:** `budgetHolding`'s TSDoc says the second asking errs toward the ordinary report.
- **Note 3:** the `.orig` files are gone.
- **B155, for two uses.** A use that the earlier ones refuse is noted, not refused. The local
  settles to nothing, and 5310 is reported at that use, naming the earlier one. Each of these is
  now 5310 with the right pair:
  - `xs.push("a")` then `const m: Int? = xs[0]`;
  - `xs.push(1)`, `xs[0] + 1`, then `xs.push(none)`;
  - `xs.push("a")` then `takes(xs[0])` for `fn takes(n: Int)`.
- **b6deabd7.** A choice among several, and the clash check, are asked again with the budget
  holding where the arguments are past the measure.

Every earlier probe still passes, and 3200 pushes check in 1.5 s.

### QUALITY — must fix

R7-1. **Rule 3's diagnosis names the wrong uses once there are more than two.**
`#reportUnsettled` reports at the latest use and names the first (`usesOf`, then `[first]` and
`.at(-1)`). Neither has to be part of the conflict:

```ista
let xs = []
xs.push(1)
xs.push("a")      # the mistake
xs.push(2)        # 5310: "This use gives Int, where an earlier use gave Int: no one type allows both"
```
```ista
xs.push(1)
xs.push("a")
xs.push(none)     # 5310: "gives None, where an earlier use gave Int", though Int and None join to Int?
```

The message is false, and the line it points at isn't the one to change. Lower bounds don't refuse
one another as they are added, so `refused` never notes the culprit: the conflict only shows when
settling fails. `#apartOnlyPastBudget(first.type, latest.type)` reads the same wrong pair. My
earlier rounds tested only two uses and missed this.

Fix: in code order, the later use is the first whose bound leaves the uses so far without one type,
the same steps settling takes over a prefix. The earlier use named is one it can't share a type
with (the first lower bound it doesn't join with, or the upper bound it breaks). Add a test with
three uses, the conflicting one in the middle.

### QUALITY — filed as debt

These are to be filed with the phase's commits.

1. **Proposed tracker row (Q).** "Caller policies ride the root `TypeRules` as optional booleans:
   `budgetHolds` (read by fitting through `holdsNow`/`rulesOut`) and `conflictingUsesNoted`. The
   second is an inference policy, read only by `types/inference/binding.ts`, and reaches it through
   the `fitting` passed to `choose`/`Inference`. A rank-1 interface imported nearly everywhere now
   names 'a body's local' (Stable dependencies; SRP; Clean Dev E on behaviour-selecting booleans).
   Make it an `Inference` option (`Given` → `takenBy` → `Inference`, set by `OpenLocals` and the
   failed choice asked again), so `TypeRules` keeps only what types mean. If a third policy appears,
   gather them into one named object rather than add a flag. Size: easy. Depends on: none. From:
   proposal 21 phase 7 review, round 7, 2026-11-21."

### CORRECTNESS

1. **R7-1's programs.**
2. **Question.** `chosenWithBudgetHolding` skips the second asking where the arguments' types are
   within the measure, "as every question about them then is". But a question's measure is taken
   over every type it reads, and a candidate's parameter type is one of them. I couldn't produce a
   wrong choice from it: a shallow argument against a deep parameter is decided before the algebra
   is asked, so `r(5)` for `r(x: Deep | Int)` and `r(x: Int?)` is the same 5003 as with a shallow
   type. Either gate on the parameter types too, or state why a shallow argument suffices.

### ARCHITECTURE DOC

Accurate. docs/reuse names `settledFor`, the budget and the noting.

## Round 6: c7c29a00, 3215a5c7, rebased on f72d8dc1

```
REVIEW: phase 7, round 6
VERDICT: approve
```

The probes were run with `ista check` on the worktree's `dist`, built after `c7c29a00`. `3215a5c7`
changes only a test and the tracker.

| Round 5 | Status | How |
| --- | --- | --- |
| R5-1. "Too large" read from a global counter | **resolved** | `budgetsSpent` and `watchingBudget` are gone. The budget is now a caller's policy on the rules seam (`TypeRules.budgetHolds`, set by `budgetHolding`), read only where an answer becomes a choice (`holdsNow`, `rulesOut`), never by the algebra, whose cached answers are the same either way. A failed fit or choice is asked once more with the budget holding: success gives 5381, failure the ordinary report, built from the second choice's reasons. `h(d, 5)` and `(d, 5)` into `(Deep - (Int, Int), String)` are now 5001 at the decidable mismatch, while `h(d, "a")`, a repeated `takes(d)` and fits in either order stay 5381. No cache of fitting, inference or the algebra is keyed in a way the copied rules could fill with a granted yes. |
| R5-2. A written element settling the local | **resolved** | `writtenInto` only bounds. An assignment's fits are recorded once the locals settle (`recordWritten`), so `m["a"] = 1` then `m["b"] = none`, and `xs[0] = 1` then `xs[0] = none`, join to `Int?`, as their `setIndex` spelling and `push` do. |

Every probe from rounds 1–5 passes on the rebased branch. 3200 pushes check in 1.5 s. B158 is filed
and the pattern-budget row is an `it.fails` that cites it, an honest pin rather than a skip.

### QUALITY — must fix

None.

### QUALITY — filed as debt

None.

### Notes, none blocking

1. **The second asking reaches only the rules it is given.** What the conformance search does
   through the checker's own rules (`instantiationsIn(checker)`, captured when the checker is built)
   still counts a budget answer as no. So a failure decided only by a budget question met in there
   reports the ordinary mismatch rather than 5381. That errs on the safe side: never a wrong "too
   large". Worth a line in `budgetHolding`'s TSDoc.
2. **DRY, small.** "Run now, or once the locals settle with types solved" is written out at four
   sites:
   - `assignments.ts` `recordWritten`;
   - `call-kinds.ts`, twice;
   - `collection-functions.ts`.

   Each follows the same shape: `holdsOpen` over some types, then `whenLocalsSettle(work)`, else
   `work(identity)`. One `Scopes` helper taking the types and the work would hold it. Fold it in if
   the code is touched again.
3. **The worktree has two untracked leftovers from QA's patch,**
   `wiring/body/open-locals.test.ts.orig` and `question-budget.test.ts.orig`. Delete them; don't
   commit them.

### ARCHITECTURE DOC

Accurate. `type-rules.ts`' banner states the budget policy, and docs/reuse is updated.

## Round 5: aff416eb, d75883bf, 8ed23d64

```
REVIEW: phase 7, round 5
VERDICT: changes required (R5-1 is structural, R5-2 is small)
```

The probes were run with `ista check` on the worktree's `dist`, built after `8ed23d64`.

**Round 4's debt is resolved.** `decisions.md` records A1–A4 and the body-level system, with the
reason, and B155 is filed with the text proposed.

### QUALITY — must fix

R5-1. **Local reasoning; no punning: "too large" is read from a module-level counter, not from the
answer.**
- **How it works.** `algebra/questions.ts` keeps `let budgetsSpent = 0`, a module global
  incremented on every `budgetAnswer`. `watchingBudget` diffs it around `choose(…)`
  (`applied-call.ts`) and `fitOf(…)` (`reported-fits.ts`). At the same time `rulesOut` folds
  `budget` into `no`, so the answer that knew why is gone by the time the choice fails, and the
  reason is rebuilt from the side channel.
- **What it gets wrong.** The counter says a question ran out somewhere during the choice, not that
  the choice failed because of it. So a decidable mismatch is reported as "too large":

  ```ista
  type Deep = (Int, (Int, … 120 levels …))
  fn h(x: Deep - (Int, Int), y: String) -> Int: 1
  h(d, 5)          # 5381 "too large", while 5 → String fails whatever x's question answers
  const pair: (Deep - (Int, Int), String) = (d, 5)    # 5381, likewise
  ```

  A user who simplifies `Deep` as told still gets an error, a different one. The same holds for a
  budget answer met in a rolled-back probe of another candidate, or in work the choice triggers
  lazily (a callee's signature, a variance): it is counted against this call.
- **Rule 2 already says how.** A computed type "decides early only where every type it could become
  gives the same answer". A failure is "too large" only where granting the budgeted questions would
  have made the choice succeed.
- **Fix.** The policy is applied where `rulesOut` is applied, in the consumers, not in the
  algebra's cache. So make the budget policy a parameter of the fitting rules (`budget` counts as
  no, or as yes). When a fit or a choice fails, decide it once more with budget answers granted:
  - success means 5381;
  - failure means the ordinary report.

  This deletes `budgetsSpent` and `watchingBudget`. The re-run costs something only on a failure
  path that met a budget, which is rare by construction.

R5-2. **No double standards; Rule 3: a written element settles the local at the write.**
`BodyScopes.writtenInto` bounds and then `settleNow`s both sides. d75883bf now defers the
write-back's `setIndex`, and A4 rewrites the records, so nothing needs the type at the write any
more. Yet the second write still meets a type the first one fixed:

```ista
let m = [:]
m["a"] = 1
m["b"] = none        # 5001: Expected Int, found None
```
```ista
let m = [:]
m.setIndex("a", 1)
m.setIndex("b", none)   # accepted: Map<String, Int?>
```

The same holds for `xs[0] = 1` then `xs[0] = none`, while `push` joins. `m[k] = v` is sugar for
`setIndex` (§3.3, §8.4), so its two spellings bound differently. B153's commit message says the
write "bounds the local rather than settling it first", but only a single write is tested. Fix:
`writtenInto` only bounds. Add a test with two writes whose values join.

### QUALITY — filed as debt

None.

### CORRECTNESS

1. **R5-1's and R5-2's programs.**
2. **The rest holds.** A repeated or cached question reports 5381 alike each time: `takes(d)`
   twice, two fits in one body, and fits in two functions in either order. A fit or choice within
   the budget is decided as before (`h(d, "a")` is 5381, as it should be). The map's write-back runs
   (`m["a"] = 1`, `m["b"] = 2`, `m.size()` runs and prints 2).

### ARCHITECTURE DOC

Accurate. `decisions.md` now carries the phase's design choices, pointing at design 6.2 for the
per-block original.

## Round 4: the fix 3aa7488b

```
REVIEW: phase 7, round 4
VERDICT: approve with debt
```

The probes were run with `ista check` on the worktree's `dist`, rebuilt after `3aa7488b`.

| Round 3 | Status | How |
| --- | --- | --- |
| R3-1. A destructuring target outside the seam | **resolved** | `takeTargets` (`walk/taking.ts`), which every destructuring goes through, settles the value through `scopes.choosing` at its one entry. `const (n, s) = xs[0]`, `for (n, s) in xs`, `(n, s) = xs[0]` and a nested `const ((n, s), m) = xs[0]` all pass, as typed. |
| R3-2. Every type argument settled at a constrained call | **resolved** | `settledWhereConstrained` settles only the arguments and the substitution entries of constrained parameters. `tag(1, xs)`, then `xs.push("a")`, is accepted, and a test pins it. |
| Correctness 2. Two diagnoses for one conflict | **resolved** | `settleNow` reports through `#reportUnsettled`. A choice made on a conflicting local gives 5310 at the later use, the same as settling at the body's end, and a test compares the two. |
| Round 2's correctness 2, the later use not naming the earlier | **open, low**: debt | See below. |

All of rounds 1–3's probes pass again, a lambda reading an open local's element included. 3200
pushes check in 1.7 s, against 0.9 s typed.

### QUALITY — must fix

None.

### QUALITY — filed as debt

These are to be filed with the phase's commits, since this review commits nothing.

1. **Tracker row, proposed (B):** "Rule 3's 'an error at the later use, naming the earlier one'
   holds only for uses whose bounds can't settle together (5310). Where the lower bounds join and an
   upper bound then refuses the join, or where a choice made now fixed the type, the later use gets a
   plain 5001 naming nothing. `xs.push("a")` then `const m: Int? = xs[0]`, or `xs.push(1)`,
   `xs[0] + 1`, then `xs.push(none)`. The refit of a use could carry the variable's first use as a
   related location. Size: easy. Depends on: none. From: proposal 21 phase 7 review, round 4,
   2026-11-21."
2. **`decisions.md`.** The tech-lead's A1–A4, and settling once the body is checked rather than at
   a block's end, are still recorded only in hcom. Add them beside decision A, so the merge review
   reads one design (round 1's table: the body-level system, `closed()` and the receiver's equality
   still differ from design 6.2).

### CORRECTNESS

Nothing new.

### ARCHITECTURE DOC

Accurate. Debt item 2 covers the design record.

## Round 3: the fix 8adf548e

```
REVIEW: phase 7, round 3
VERDICT: changes required (two small fixes: R3-1 and R3-2)
```

The probes were run with `ista check` on the worktree's `dist`, rebuilt after `8adf548e`.

| Round 2 | Status | How |
| --- | --- | --- |
| R2-1. A choice made now, construct by construct | **resolved, with one residual (R3-1)** | One read seam now: `BodyContext.settled` is `choosing(suspended(expression))`, and `choosing` settles a value whose type is an open variable itself. `??` and the pattern walk call `choosing`, and a place reads through `placeType`, so a write bounds rather than settles. The six per-site guards are gone. `xs[0] ?? 0`, `xs[0]!`, `match xs[0]` with `case none`, `is`, members, chains, a conversion, `sort()`'s trait and a constrained generic call all pass, matching their typed twins. |
| Correctness 2. The later use doesn't name the earlier | **open, low** | Unchanged. `xs.push(1)`, `xs[0] + 1`, then `xs.push(none)` gives a plain 5001 at the push. |
| Correctness 3. B153 stale | **resolved** | The row now says what happens: 5300 for a map entry, while an array element bounds. |
| Question: two ways records settle; tables with no settle | **resolved** | `record-settling.ts`' banner says why a scope's records settle one by one and the locals' records table by table. `body-records.ts` says why `fits` and `fieldPasses` need no settle. |

### QUALITY — must fix

R3-1. **Contain complexity: the last construct outside the seam.** A destructuring target still
takes apart a value whose type is an open variable without settling it first. One unit,
`constructs/patterns/targets.ts`, serves all three forms below:

```ista
let xs = []
xs.push((1, "a"))
const (n, s) = xs[0]      # 5202: This takes apart 2 values, but the value is T
for (n, s) in xs: …       # 5202, the same
(n, s) = xs[0]            # 5202, the same
```

With `Array<(Int, String)>` written, each is accepted. How many values a target takes apart is a
choice made now, like the pattern walk's. Take the value apart through `scopes.choosing`, as
`walk/index.ts` does.

R3-2. **Rule 2: only a choice made now settles.** `settledWhereConstrained` (`complete.ts`) settles
every type argument, and every substitution entry, once any one parameter has a constraint. So an
unconstrained argument holding an open local settles at a call that chooses no witness for it:

```ista
fn tag<T is Stringable, U>(x: T, ys: Array<U>) -> Int: 1
let xs = []
tag(1, xs)       # U chooses nothing, yet `xs`'s item settles here
xs.push("a")     # reported: 5300 at the [] above
```

Without `is Stringable` on `T` the program is accepted. Settle only the arguments, and the
substitution entries, of the parameters whose constraints choose witnesses.

### CORRECTNESS

1. **R3-1's and R3-2's programs.**
2. **One reason for "couldn't settle", two diagnoses** (DRY).
   - `settleNow` reports every variable it couldn't settle as undecided: 5300, "needs an expected
     type".
   - Settling at the end of the body tells conflicting uses (5310, naming the earlier use) from
     none (5300), through `#reportUnsettled`.
   - So the same conflict gets two messages, depending on whether a choice came first. After
     `xs.push(Box { v: none })` and `xs.push(Box { v: 2 })`, `xs.length()` gives 5310 at the second
     push, while `xs[0].v ?? 0` gives 5300 at the `[]`, whose type was decided twice, not never.

   Have `settleNow` report through `#reportUnsettled`.
3. The round 2 item above, which is low.

### ARCHITECTURE DOC

As in round 2: A1–A4 and the body-level settling belong in `decisions.md`. Otherwise the docs are
accurate.

## Round 2: the fix f37f0079

```
REVIEW: phase 7, round 2
VERDICT: changes required (finding 2's residual: three constructs still refuse valid code)
```

The probes were run with `ista check` on the worktree's `dist`, built after `f37f0079`. The
tech-lead's decisions A1–A4 are taken as given.

| Round 1 | Status | How |
| --- | --- | --- |
| 1. Facts read through the generic instantiation | **resolved** | Following A4, each table now says how its records settle (`Passes.table(settles)`), and `settleRecords` writes them all again once, through `settlingBy`. That reuses the instantiation's per-kind steps with no layout (`substitutedThen(identity)`). `checkedSettled`, `composedSubstitution` and Q100 are gone. The sweep reads every fact table of every function, over `runPrograms` plus a program that reaches lambdas, loops, targets and literals. |
| 2. A choice made now doesn't settle first | **partly resolved** | `settledNow`, with A1's 5300 for a variable nothing decides yet, fixes every round 1 probe: a member, an operator, `is`, a field, an overload. But it is still called construct by construct, and three constructs are missed (finding R2-1). |
| 3. The error type as "not yet" | **resolved** | Meaning 9 is decided by the inputs (`unsolved`), never by an error result. Meaning 11 is documented as a mistake that 5135 reports. A3 covers the fallback. `OpenLocals` reads `root.unsettled()`, not `kind === 'error'`. |
| 4. Calls' type arguments narrowed to marks | **resolved** | Following A2, `let xs = make()` for `fn make<T>() -> Array<T>` is open, and §7.1 says so. |
| 5. Wiring reaching past `Inference` | **resolved** | `Inference.system` and the public `view` are gone. The system is a folder (`system/`: `index`, `fixing`, `rules`, `solution`), and wiring calls `Inference` methods (`handBackTo`, `isBoundedIn`, `unsettled`, `settleAs`). |
| 6. "A use" read from a site's presence | **resolved** | A bound records its site (`bound(found, expected, site)`), and uses are taken in code order (`usesOf`). |
| 7. Speed cubic in the uses | **resolved** | 3200 pushes now take 1.5 s, against 0.78 s with the type written; 800 take 0.65 s against 0.58 s. Growth is roughly linear. |
| Correctness 2–3, nit | **resolved** | The sweep covers every table; `relatedThroughProposed` has its `NotYet` case; `substitute` has its TSDoc back. |

### QUALITY — must fix

R2-1. **Contain complexity (one coordinator).** Round 1's finding 2 is still open in its structural
form. Every construct that makes a choice must remember to settle first, and three don't:

- **The sites that remember:**
  - the overload choice (`applied-call.ts:102`);
  - member lookup (`calls.ts:431`);
  - a chain's target (`optionals.ts:75`);
  - the pattern walk (`walk/index.ts:86`);
  - `==` (`decided-conditions.ts:59`);
  - a written element (`reported-fits.ts`, `writtenInto`).

  Each repeats `holdsOpen(…) ? settledNow(…) : …`, two of them also narrowed by
  `kind === 'variable'`.
- **What is missed.** Each line below is refused, while its typed twin (`let xs: Array<Int?> = []`,
  or `Array<String?>`) is accepted:

  ```ista
  let xs = []
  xs.push(none)
  xs.push(2)
  xs[0] ?? 0            # 5406: '??' works on an optional, but this is T
  xs[0]!                # 5406: '!' works on an optional, but this is T
  match xs[0]:
    case none: 0
    case n: n           # 5001: Expected Int, found Int?
  ```

  `checkNullish` reads `whole` from `context.expression(node.left)` and never settles it. The unwrap
  is the same. The match settles the subject's parts but computes what remains after `case none`
  from the unsettled `T`.
- **Fix.** Put `settledNow` inside the read every one of these already makes. `optionals.ts` calls
  `context.settled(step.target)` on the line just above its guard, so `BodyContext.settled`, or a
  `settledNow` it applies to what it returns, would let no construct forget. The per-site guards
  then go, and `settledNow` already returns a type that holds nothing open unchanged, so the
  `holdsOpen` pre-checks are redundant anyway.
- **Cost if unfixed.** This round found three forgotten constructs. Every future construct is
  another chance.

### QUALITY — filed as debt

None new.

### CORRECTNESS

1. **R2-1's three programs.**
2. **The later use doesn't always name the earlier one** (Rule 3: "an error at the later use,
   naming the earlier one"). Where the lower bounds join and an upper bound then refuses the join,
   or where a choice made now fixed the type, the later use gets a plain 5001 and names nothing:
   - `xs.push("a")` then `const m: Int? = xs[0]` gives `5001: Expected Int?, found String` at
     `xs[0]`;
   - `xs.push(1)`, `const n = xs[0] + 1`, then `xs.push(none)` gives
     `5001: Expected Int, found None` at the push.

   Both are at the later use. Only 5310 relates the earlier one. Low cost: the refit could carry
   the variable's first use as a related location.
3. **B153 is stale, and two writes disagree.**
   - **The tracker row** says `m["a"] = 1` reports 5303. Since `writtenInto`, an array element write
     bounds the local (`xs[0] = 1` is accepted), while the same write into a map still doesn't. It
     now reports 5300 at the literal, even where the result type is written:

     ```ista
     fn f() -> Map<String, Int>:
       let m = [:]
       m["a"] = 1   # 5300 at the [:] above
       m
     ```
   - **No double standards.** One construct, `x[k] = v`, bounds an open local for arrays and not
     for maps. Either fold the map's write-back `setIndex` (`implicit.ts`) into `writtenInto` now
     (easy), or update B153's text to say so.

**Question.** Records now settle two ways: `Scopes.recorded`, per record, when a constraint scope
solves, and `Passes.settleRecords`, per table, when the body's locals settle. Their timings differ
(statement and body), so both may be right. If so, `passes.ts`' banner should say why both exist,
so a third doesn't follow. Likewise, `fits` and `fieldPasses` hold types but declare no settle. That
holds only because every fit holding an open variable waits in `fitsLater`, and one line at the
table should say so.

### ARCHITECTURE DOC

- `architecture.md` and docs/reuse match the code.
- Design 6.2's rows in round 1's table: the record rewrite is now as the design says. The body-level
  system, `closed()` and the receiver's equality still differ.
- A1–A4 and the body-level settling belong in `decisions.md`, so the merge review reads one design.

## Round 1

```
REVIEW: phase 7
VERDICT: changes required
```

This review is a second opinion, not an instruction. Check each finding against the code yourself
and decide for yourself. The probes below were run with `ista check` on the worktree's `dist`, which
was built after `fa31b1f7`.

**What holds.**
- B124 is fixed where it belongs. Notes go on the store's undo log (`MatchNotes(log)`,
  `BoundStore.logged`), and a fast-check property shows that a rollback restores the bounds and the
  notes alike, whatever came before the mark.
- Q90 is resolved. `VariableSite` is a union of its own, so "no site" is a variant rather than the
  parameter reused as a site.
- `CallSystem` is renamed `ConstraintSystem`, in the code and in docs/reuse.
- The rows `phases.md` lists pass as corpus programs (`local-uses.ista`, `invalid-local-uses.ista`).
- A receiver takes an open argument as it is (`bindBetween` under `receiver`). This matches §8.1:
  the receiver gives the type exactly.
- Q100 and B149 are filed honestly, and `architecture.md` describes what was built.

### QUALITY — must fix

1. **No double standards; contracts carry semantics, never layout.** The facts of a body with open
   locals are read through a generic function's instantiation, so the checker's own contract has
   two representations.
   - **Where.** `checkedSettled` (`wiring/body/facts/index.ts`) reads every fact through
     `instantiationBy(settled)`. That instantiation exists so lowering can read one instance of a
     generic body (§8.1). Each type passes through `concrete`, which is
     `unfolded(withoutDifferences(substitute(…)))`, and each fit through `substitutedFit` (Q99's
     patch).
   - **What goes wrong.** A body with no open local gets its facts as recorded. A body with one gets
     them laid out: recursion unfolded, and, once phases 3b and 6 merge, differences stripped.
     - Read from the code path, not probed: with `type L = (Int, L)?`, the type `typeOf(l)` gives
    for `fn f(l: L)` is `L`. Add
       `let xs = []` and `xs.push(1)` to the same function and it is the unfolded `(Int, L)?`.
     - After 3b, a hover on `const b: Int - 0 = 5` shows `Int` in any function that also holds an
       open local.
   - **What the view leaves out.** The tables read as checked (`resolved`, `functionValues`,
     `valueCalls`, `candidatesAt`) still hold the variables. Only a reader who applies
     `body.substitution` itself sees them settled, and the record sweep does exactly that before it
     asserts anything. The rules `#finished` runs read the raw records after settling (for example
     `rules/testing.ts:78`, `call.typeArguments[0]`), so they still see `$T`.
   - **The same choice causes Q100**: the view holds the checker across revisions.
   - **Fix.** Design 6.2's rewrite of the records. `Scopes.recorded` already writes a record again
     once its scope solves. Let it cover the open locals too, and route every table through it
     (declared types already go through it). There is then one way a variable leaves the facts, the
     records are settled and unlaid-out, and `checkedSettled`, `composedSubstitution` and Q100 are
     deleted.
   - **Cost if unfixed.** Every reader of a `CheckedBody` (hovers, the rules, tools, phase 6's
     pattern facts) sees two representations, depending on a local somewhere in the function.

2. **Contain complexity (one coordinator); DRY of a guard.** Rule 2's "a choice made now first
   settles what it waits on" is missing, so valid Rule 3 programs are refused with messages naming
   type variables.
   - **How it is handled now.** Open locals are deferred construct by construct:
     - `fitsLater`;
     - `judgedCall` and `checkCallKind` (`holdsOpen`, then `whenLocalsSettle`);
     - `await`'s `exactly`;
     - `escapes`.

     Every other construct reads the variable as a rigid type parameter, as these probes show:

     ```ista
     let xs = []
     xs.push("ab")
     xs[0].length()      # 5214: T has no field or method 'length'
     ```
     ```ista
     let xs = []
     xs.push(1)
     if xs[0] is Int: …  # 5001: Expected T, found Int (the proposal's own Rule 2 example)
     ```
     ```ista
     let xs = []
     for x in xs:
       return x + 1      # 5016: '+' isn't defined for T and Int
     xs.push(2)
     ```
     ```ista
     let m = [:]
     m.setIndex("a", 1)
     m["a"] ?? 0         # 5406: '??' works on an optional, but this is V
     ```

     On main, each of these was 5300 ("write the type") at the literal, an error the user could act
     on. Now each is a wrong error far from the literal.
   - **"Not yet" changes nothing.** All four deferred `true`s now return `NotYet`, but the answer
     never leaves `ConstraintSystem`: five call sites turn it back into `true` with `!isNo(…)`
     (`exact`, `entersAny`, `#equal`, and two in `equal.ts`). No caller tells `pending` from
     `budget`, and nothing reports "too large". The acceptance criterion holds to the letter, but
     behaviour is unchanged.
   - **Fix.** One seam where a construct reads a part's type to make a choice: member lookup,
     operator choice, a pattern's subject, `?.`/`??`, iteration. `BodyContext.settled`, which 13
     files already use, is the natural one. The seam fixes the open-locals variables the type
     mentions, through `fixVariable` (`fixing.ts` already exists for this), and then proceeds. A
     variable still open is 5300 at its literal. Most per-construct `holdsOpen` guards then go.
   - **Cost if unfixed.** Every construct written from now on must remember the guard, and a
     forgotten one refuses valid code with a message about a `T` the user never wrote.

3. **One representation per meaning (AGENTS); acceptance criterion 7, last clause.** "The error
   type means only an error" is not implemented, and the phase adds one more reader of the pun.
   - **Untouched:**
     - `openWhileUnsolved` (`program-type-rules.ts`, meaning 9) still reads a rule's error type as
       "open inputs";
     - `struct-keys.ts`' `memberUnionOf` (meaning 11) still answers the error type for "names one
       type, bounds nothing";
     - `MatchNotes.fallbackOf` still gives the error type for an unsettled variable, where
       `phases.md` says `NotYet`.
   - **New:** `OpenLocals.settle` decides "couldn't settle" by `type.kind === 'error'`. A variable
     that met a real error and one that nothing decided are told apart only by the bounds
     `#reportUnsettled` happens to find.
   - **Fix:** as `phases.md` gives it. `OpenLocals` should read "unsettled" from the system's own
     answer, not from the error type.

4. **Clarify before implementing (B.1); the approved plan is a contract (B.2).** Decision A is
   narrowed in silence.
   - **Decision A** (`decisions.md`): "for any local whose type has arguments its declaration didn't
     fix", where open arguments come from "empty literals and from calls no argument decides". The
     rejected option was "B. Marks only".
   - **What the code does:** `unboundIn` leaves only qualifier variables of a call open ("a type
     argument settles where its call is"), and §7.1 is rewritten to match ("or a mark nothing
     fixes"). So a call follows B:

     ```ista
     fn h<T>() -> Array<T>: []
     const xs = h()   # 5100: Can't infer 'T' for 'h'
     xs.push(1)
     ```
   - **Fix:** implement A for a call's type arguments, or have the tech-lead take the narrowing to
     the human and record it in `decisions.md`.

5. **Deep modules / information hiding.** `wiring/body` now drives `ConstraintSystem` past
   `Inference`.
   - **The new surface.** `Inference.system` (a getter), a public `ConstraintSystem.view`, and
     `fixing.ts`' free functions over the system.
   - **Who uses it:**
     - `OpenLocals` calls `system.solve`, `system.boundsOf`, `system.reading.variables()` and
       `scope.system.handBack(…)`;
     - `ConstraintScope` calls `fixToward(root.system, …)` and `unboundIn(…, root.system.reading)`.
   - **Before.** `Inference` was the one API wiring used; now there are three surfaces. The
     extraction to `fixing.ts` reads as being made for the 400-line limit (it took
     `fix`/`fixDefaults`/`expectedChoiceFor` off the class). The rule's own remedy is
     `system/index.ts` with its parts beside it, so the class keeps its surface.
   - **Fix:** what wiring needs (solve leaving variables open, hand back, the unbound variables of
     a type) becomes `Inference` methods. `system` and `view` go private again.

6. **No punning (AGENTS).** Whether a bound is "a use" is read from `bound.by?.site !== undefined`.
   - **Two meanings for one absence.** The comment says a refit's bound has no site. A place read
     into outside any scope (`OpenLocals.bound`, through the root inference, which has no site)
     also has none.
   - **Order.** `first` and `latest` are taken from `[...lower, ...upper]`, so the order is by kind
     of bound, not by code order.
   - **Probe.** `xs.push("a")` then `const m: Int? = xs[0]` gives
     `5001: Expected Int?, found String` at `xs[0]`. Rule 3's error names the earlier use, and this
     one doesn't.
   - **Fix:** a bound records whether it is a use, and where, as data. Design 6.2 says "`Bound`
     gains `site`".

7. **Checking speed (decision A: "no noticeable change in checking speed").** The open-locals path
   grows roughly with the cube of the number of uses of one open local:

   | `xs.push(i)` lines | open `let xs = []` | `let xs: Array<Int> = []` |
   | --- | --- | --- |
   | 800 | 1.05 s | 0.58 s |
   | 1600 | 3.9 s | 0.7 s |
   | 3200 | 24.5 s | 1.7 s |

   Each statement's scope starts as a copy of the root (`adopt`, every bound). On settle it hands
   every held variable's bounds back (`handTo`, then `addLower` against those already there). With
   n distinct fresh literal bounds, that is O(n) work per bound per statement, which fits the
   measurements. Only the variables and bounds the scope touched need to go back: a revision or a
   mark on the copied store would tell them.

### QUALITY — filed as debt

None. Every item above is in the phase's own scope. Q100 and B149 were filed by the phase. Q100
goes away with finding 1.

### CORRECTNESS

1. The probes in findings 2, 4 and 6.
2. **The record sweep is narrower than the acceptance criterion.** `open-locals.test.ts` "a settled
   body" checks `typeOf`, `declaredTypeOf` and calls' type arguments, the last after substituting
   `body.substitution` itself. It runs over `runPrograms` only. Criterion 7 says no fact table
   holds a variable. With finding 1's rewrite, the sweep can read every table as it stands.
3. **`not-yet.test.ts` covers three of the four deferred `NotYet`s.** `relatedThroughProposed`
   (an `any` that several instantiations relate to) has no case.
4. **B142 stays open, and the tracker says so.** Its residual is common, not rare: a span counts
   from its segment, so the `T` of `fn f<T>` and that of `fn g<T>` sit at offset 5 of their headers
   and tie.

**Nit.** `types/parts/substitution.ts`: `composedSubstitution` was inserted between `substitute`
and its TSDoc. `substitute` has lost its doc, and the new function carries two (Readability: a stale
comment).

### ARCHITECTURE DOC

`architecture.md` matches the code: one system per body, settled once the body is checked. The
design of record, `engine-design-v2.md` 6.2, no longer does:

| Design 6.2 | The code |
| --- | --- |
| a block system, closed when the last local holding it leaves scope | one system per body |
| records rewritten on settle | a read-time view (finding 1) |
| `closed()` limited to finished systems | unchanged |
| `matchReceiver` through `BoundStore.relate` | an equality, which is right |

Once findings 1 and 2 settle which way each of these goes, update 6.2 or record the choice in
`decisions.md`, so the merge review reads one design.
