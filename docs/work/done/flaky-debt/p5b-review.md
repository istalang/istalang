---
description: phase review of flaky-debt P5b (cycles), diff f604ac19e..727cb053c. Read before merging P5b or changing its totality guard
owner: tech-lead
status: done
applies_to: istalang
last_verified: 2026-11-30
last_updated: 2026-11-30
tags: [review, flaky-debt, checker]
---

REVIEW: phase P5b (cycles)
VERDICT: changes required (one guard is weaker than its contract; the rest is small)

> This is a second opinion, not an instruction. Check each point yourself and decide.

Overall, the shape is good. A default as a second `BodyOwner` reuses the alias recursion machinery
instead of adding a second one. `alias-standings.ts` came out as its own structural commit. The
implied-constraints rewrite reads the written pattern only (decision 6), which deletes a cycle
instead of guarding it. Design-review findings 3, 5, 6 and 7 were handled as agreed.

## QUALITY — must fix

1. **Contract / one meaning per representation: the "every error type is explained" guard goes
   blank as soon as any error is reported.** `unexplainedErrorTypes` (`check.test-kit.ts`) returns
   `[]` once `diagnostics.some(isError)`. The plan's contract (Contracts table, design review #2)
   is per node: "every error-typed node lies in a reported span or a reported cycle member".
   Almost every `brokenText` input reports some error, so in the broken-program property the guard
   checks nothing beyond "doesn't throw". The same holds for most `selfReadingPositions` cases:
   after the binder change, `P = P`, `P in P | …` and similar give 4002. Yet this guard is the only
   thing justifying the silent `errorType` stand-in now on `resolved types` (G2). That stand-in's
   comment assumes "the declaration's own table reports the cycle". Some tables in the same
   components stand in silently (`#caseTypes`, `#matches`, `kindBoundsTable`), so the assumption
   needs this check to be real.
   *Simplest fix:* scope the guard per top-level declaration, not per module. Flag an error-typed
   node unless an error diagnostic's span overlaps the enclosing top-level declaration's extent.
   That is a few lines with `extentIn`, it stays cheap, and it can fail inside broken programs.
   *Cost if unfixed:* G2 can swallow a cycle silently in any program that has an unrelated error.
   The property can't see it, and lowering meets the error type later (design review #2's chain).

2. **DRY: one rule for "an owner's body", two homes.** `Aliases.#defaultOf` and `#aliasedType`
   (`aliases/index.ts`) each implement recursive → `closed`, irregular → `errorType`, otherwise
   resolve the written body. `bodyNodeOf` already says what an owner's body is. A single
   `#bodyType(owner: BodyOwner)` would be the one home, with `#aliasedType` adding only the
   type-`match` and associated cases. *Cost:* the next change to regularity, for example design
   review #3(b) if regularity is ever relaxed, has to be made twice.

3. **B.7, dead code: `settlingOf`'s `_declaration`** (`types/inference/complete.ts:38`). It went
   unused when `defaultArgument` lost its `declaration`, and three callers still pass it. Remove it.

4. **E, rename when semantics change.** Parameters still say `alias` but are typed `BodyOwner`
   (`recursionOf`, `groupOf`, `closed`, `#bodyOf`, `#irregularReference`, `moduleOf`).
   `ClosingGroup.aliases` (`resolve-type.ts`) now holds defaults. One concept is spelled three
   ways: `BodyOwner`, `TypeAliasDeclaration | TypeParameter` (`struct-rules.ts` `checkFiniteBody`,
   `resolve-type.ts`), and `AliasDeclaration | TypeParameter` (`index.ts`, `reportCycle`). Use
   `BodyOwner` wherever layering allows (`struct-rules.ts` can import it), and name the parameters
   `owner`. The class and folder names are filed as B221.

## QUALITY — filed as debt

1. Two copies of "the written argument is a bare use of declaration X" (`alias-recursion.ts`
   `passesOwn`, `implied-constraints.ts` `standsFor`) -> **B220**.
2. `aliases/` folder and `Aliases`/`AliasRecursions`/`AliasReference` named for aliases only
   -> **B221**.

(Both rows are appended, uncommitted, to `docs/work/tracker.md` in the worktree.)

## CORRECTNESS

1. Question, not a defect: the plan row says "B199 one diagnostic", but B199's own text
   (`Self.Child.Child`) now gives 5132 + 5137, pinned in `totality.test.ts` and filed as B219.
   That matches design review #5's "pin both and say why". Confirm with the tech-lead that this
   replaces the plan's acceptance wording.
2. Checked by running it: a self-reading bound reports 5137 once, even though `constraints` and
   `struct constraints` both carry `reportMember`. `reportedCodes` deduplicates, which would hide a
   double report, but there is none.

## ARCHITECTURE DOC

Still accurate. `docs/reuse/types-and-fitting.md` names defaults as bodies, and the `entries/`
banner states that stand-ins apply to the whole component (design review root cause 1).

## Root cause

A safety net that is cheaper than its contract. The stand-in went in with the plan's per-node
guarantee as its justification, but the guarantee was implemented per module, which is the one
granularity broken-program generators make vacuous. When a test is the only thing licensing a
relaxation in product code, it has to be able to fail on the inputs the relaxation affects.
Otherwise the relaxation is unguarded and only looks guarded.

---

## Re-check (727cb053c..04437a09a)

VERDICT: **approve with debt**

> Still a second opinion: check it yourself and decide.

| # | Finding | Status |
| --- | --- | --- |
| 1 | Guard went blank on any error | **Fixed, with a residue (B223).** Explanation is now per item and spreads to items that name an explained one, which is right: a broken item legitimately makes what names it error-typed. I measured it on 150 `brokenText` samples (seed 7). 138 report an error, and 57 of those (about 41%) still take the "error outside every item explains all" branch, all through `Invalid` items. Before the fix that share was 100%. Filed as B223, with a small refinement: an `Invalid` item explains the declaration it was cut from. |
| 2 | `#defaultOf` / `#aliasedType` duplicate | Fixed: one `#bodyType(owner, body)`. |
| 3 | Dead `_declaration` | Fixed, and its callers were updated. |
| 4 | Stale names | Fixed: `owner`/`owners`, and `checkFiniteBody(BodyOwner)`. The remaining `AliasDeclaration \| TypeParameter` spellings include associated types, which is a different set from `BodyOwner`, so they are correct. `resolve-type.ts` can't import `BodyOwner` upward, so spelling it out there is fine. |

New in this diff, `pairedTraits` (`paired-parts.ts`, for B188's order dependence):
- Fine as a fix that lives in its consumer. Two constraints of the same trait still pair greedily
  in written order, so `any(C<Int> & C<String>)` against `any(C<String> & C<Int>)` pairs `Int`
  with `String`. The banner says so; leave it unless someone hits it.
- **Root cause:** `anyOf` deliberately keeps constraints in written order, although `any` is a set
  (§8.3). Every consumer that walks the constraints pairwise has to rediscover that it is a set,
  and `pairedTraits` is the second place doing so. A canonical order fixed at construction (AGENTS:
  normalize at construction), with written order kept only for printing, would delete
  `pairedTraits`. That is outside P5b's scope, so it is noted here and not filed.

Worktree note: `qa-totality-scratch.test.ts` and `totality-long.test.ts` sit untracked in
`src/compiler/checker/`. They are QA's files, not mine; make sure they aren't committed.

---

## Re-check 3 (07d9bf310..dc165a507)

VERDICT: **changes required.** One finding; everything else is approved.

> Still a second opinion: check it yourself and decide.

### QUALITY — must fix

1. **`dropsMemberNotes` deletes real diagnostics, not just the echo of the cycle.**
   Principles: one meaning per representation; fix the cause, not the symptom (B.4); a root unit
   changed for one caller (stable dependencies). Location: `foundation/structures/memo/entries/index.ts`
   (`entry.notes.length = 0`) and `resolved-type-entries.ts`.
   A `resolved types` member drops **every** note it made itself, while the echo is only the one
   caused by reading a stand-in. A cycle passes through the nodes on its path, so any genuine
   diagnostic on those nodes disappears. I ran the same texts on the base and on the head:

   | text | 07d9bf310 | dc165a507 |
   | --- | --- | --- |
   | `type Id<T> = T` / `type A = Id<A, Int>` | 5106, **5020** | 5106 |
   | `fn g<S is struct { a: Int, b: Array<S["a"], Int> }>(s: S) -> Int: 0` | 5137, **5020**, 5160 | 5137 |

   The 5020 (wrong number of type arguments) has nothing to do with the cycle, and it is now lost.
   The same wipe also takes `annotatedUse` notes, which the editor reads for hover and
   go-to-definition on those nodes, and `constraint` notes, the deferred constraint checks. So
   further diagnostics and editor answers can disappear the same way.
   Cause: the bounds stand-in `unbounded` means both "no bound written" and "bound unknown, cycle
   already reported". Readers such as `associatedAt` and the key rules can't tell the two apart,
   so they report 5132/5160. Erasing notes after the fact hides that ambiguity at the memo layer,
   and it erases too much.
   *Fix, simplest first:*
   (a) Revert `dropsMemberNotes` and keep B219's two diagnostics pinned as before. That is honest
   and costs nothing.
   (b) The proper fix: give the cycle's bound stand-in its own meaning, so the reads already stop
   on it the way they stop on the error type. For example, the stand-in carries the error type as
   its bound, or an explicit `explained` variant. That deletes the second diagnostic at its source
   and needs no memo option.
   *Cost if unfixed:* real errors and editor information vanish exactly when a program has a
   cycle, which is when the user most needs them. The option is also a general memo-layer feature
   that every later table can reach for.

### Paid and approved

- `namesBare` beside `namedPathOf` is the one home for that check, used by `body-recursion.ts` and
  `implied-constraints.ts`, and the `tsm.json` entry gives its reason.
- The renames (`body-recursion.ts`, `body-cycles.ts`, `body-standings.ts`, `BodyRecursions`,
  `BodyReference`, `BodyComponent`) are a pure rename, with docs/reuse updated.
- The function-default cycle stand-in (`parameter defaults` with `undefined`, and 5112 reported to
  each member) is fine: `undefined` now means only "in a cycle", and the cycle is reported.
- The guard's `Invalid`-item residue was paid earlier (f4c89f71b, which reads an unread item as
  the rest of the one before it).

Worktree note: uncommitted edits sit in `check-totality.test.ts`, `shortfalls/index.ts`,
`common-entry-rules.ts`, `known-constraints.ts`, `struct-constraints.ts` and
`program-type-rules.ts`. I assume they are seza's work in progress; I did not review them.

---

## Re-check 4 (dc165a507..4f53906a2)

VERDICT: **changes required.** One small must-fix; the rest is approved.

> Still a second opinion: check it yourself and decide.

Approved: `dropsMemberNotes` is gone, and only the reads through a reported bound are silenced
(`boundReported` in `associatedAt` and `key-types`). My two cases are pinned with their 5020
intact. The associated half (`memberOf: errorType`) reuses the existing meaning "the error type
is an explained mistake", which is the right shape. A side effect, checked by running it:
`g(5)` for `S is struct { a: Int, b: S["a"] }` now reports 5134 at the call. That is correct,
since `5` is no struct whatever the bound's fields say.

### QUALITY — must fix

1. **Two standards for one concept, and the struct half carries its meaning by identity.**
   Principles: AGENTS "one representation per meaning … give each meaning its own variant";
   no double standards. Location: `written.ts` `reportedStructBound`, and `boundReported`'s
   `.includes(reportedStructBound)`.
   The associated half says "reported" structurally, with the error type. The struct half says it
   with an object that is structurally `struct {}` and means "reported" only by `===`. Everything
   that compares or copies struct constraints does so structurally: the table's
   `equal: sameItems(sameStructConstraint)`, which incremental replay uses to decide whether a
   dependent's old answer still holds, and `substituteStructConstraint`. To all of them the
   sentinel is indistinguishable from a written `S is struct {}`. Plausible failure, not
   reproduced: an edit that turns the self-reading bound into a written `struct {}` replays a
   dependent that read the sentinel, finds the answers equal, and keeps the silenced answer. That
   is a 5160/5161 missing on the edited revision but present on a fresh check, the class of bug
   B30's revisions sweep exists to catch.
   *Simplest fix:* say it the way the associated half does:
   `{ named: [], others: { kind: 'type', type: errorType } }` ("its other fields are of an
   explained mistake"). `boundReported` then checks that structurally. It survives `equal` and
   substitution, and one meaning ("error type = explained") now covers both stand-ins. Check that
   `keysOf` and the field reads stay silent on it.
   *Cost if unfixed:* a meaning that the type system can't see, in a value that structural
   equality treats as another value.

### Questions (not blocking)

2. **`entryTraitsOf` derives the kind on every read**, in fitting paths (`known-constraints`,
   `fieldBound`, `commonRules`), with no memo. The associated half's derived kind is a memoized
   entries table (`kindBoundsTable`), so the same derivation is cached on one side and not on the
   other. Was this measured against B71's numbers (`profile:check`)? If the cost shows, use an
   entries table keyed by the entry, not a plain `memo`: `marksMeeting` reads other tables, so
   only a tracked table stays correct across revisions.
3. `CheckerContext.entryTraitsOf` only forwards to `withKindBound`. If it is there to break an
   import cycle or to leave room for that table, it earns its place. If not, call `withKindBound`
   directly (deep modules: no pass-through members).

---

## Re-check 5 (4f53906a2..a24e63a8d)

VERDICT: **changes required.** One must-fix in decision 9's implementation; the rest is approved.

> Still a second opinion: check it yourself and decide.

Approved:
- The reported struct bound is now read by its shape (`others` of the error type). That is
  structural and has one meaning with the associated half. Resolved.
- `reportedAskedBackwards` skips trait names. Fine.
- 5028, `refusalOf` and the `endless` reason are deleted, and the walk's guard is now an
  `unreachable` naming the invariant. That is a good reduction: one diagnostic (5112) and one
  home (the defaults table's cycle) instead of two. Mutual struct defaults (`A{}`↔`B{}`), a
  generic one (`Box<Int>{}` in `Box`'s default) and the enum variant all report 5112 without
  throwing (I ran them).
- The `entryTraitsOf` answers are accepted: it is the seam that breaks the import cycle, and the
  tech-lead accepted having no memo.

### CORRECTNESS — must fix

1. **Decision 9 also rejects a call that the default only wraps in a lambda; the spec says that
   call doesn't run then.** Location: `parameters.ts` `#checkDefaults`, the loop over
   `checked.madeCalls()`.
   `fn f(cb: fn() -> Int = fn() -> Int: f()) -> Int: 0` reports **5112** (I ran it). The default
   only *builds* a lambda, and nothing runs `f()` while the default is computed. §6.1 "Order"
   says, in the very paragraph this commit extended: "A call made later, inside a lambda … computes
   its defaults when it runs". So this program never loops, and it is rejected against the spec.
   `madeCalls()` evidently includes the calls inside nested lambdas (and probably spawned
   functions).
   *Fix:* follow only the calls the default makes while it runs, not those in a lambda or spawn it
   builds. Either filter `madeCalls` by whether the call sits under a function expression in the
   default, or use an existing "calls made now" reading if lowering or static lifetimes has one
   (search first; DRY). Pin this example as checking clean.

### Question for the tech-lead (spec)

2. A default that calls its own declaration only under a condition, for example
   `acc: Int = (n > 0 ? f(n - 1) : 0)`, terminates, yet the §6.1 sentence makes it a compile
   error and says "so it never would". That is an over-rejection, which may be wanted
   (conservative, with an easy workaround: pass the argument explicitly). If so, the sentence
   should say it is refused **whether or not** it would end, rather than claim it never ends.

### Root cause

The cycle analysis reuses a reading (`madeCalls`) that answers "which calls does this body
contain", while the rule needs "which calls run while this default computes". Those are two
different questions, and §6.1's lambda sentence is exactly where they differ.

---

## Re-check 6 (a24e63a8d..6db15e6db)

VERDICT: **approve**

> Still a second opinion: check it yourself and decide.

- Re-check 5's must-fix is resolved. Only the calls a default makes while it computes count, found
  by walking the existing `bodyChildrenOf`, so no second "what runs here" rule was invented. Both
  lambda cases are pinned as checking clean.
- The spec question is answered: §6.1 and decisions.md item 9 now say the default is refused
  whether or not a condition would stop it, and that a call in a lambda counts for nothing.
- Checked by running it: a self-building call written inside sugar (a chained comparison, in a
  struct default and through a constant) still reports 5112 and doesn't reach the walk's
  `unreachable`.
- Nit, optional: `checked` is a checked body, and the checker's own walk over one is
  `childrenRunning(node, checked.coreOf)` (`surface/body/sugars.ts`, used by `data-kinds.ts` and
  `testing.ts`). That walk also enters sugar's core. Using it instead of the syntactic
  `nodesRunningUnder` would make it one walk for one question. I found no case where the two
  differ today, since sugar's core reuses the written nodes, so this is consistency only.

---

## Re-check 7 (rebased; new: a72d40a81, a13c880c6)

VERDICT: **approve.** One question about decision 10 for the tech-lead; it doesn't block.

> Still a second opinion: check it yourself and decide.

- a72d40a81: the default's running calls are walked by `childrenRunning(node, checked.coreOf)`,
  the checker's own walk over a checked body. That was re-check 6's nit; resolved.
- a13c880c6 (1), the Counter crash: `defaultsOf` answers none while `#together` runs. That is the
  entries banner's sanctioned "ask whether the entry is running" pattern, and the reason a
  stand-in was rejected (members would lose their checked defaults) holds. The worry with a
  `running` check is order dependence, so I ran the Counter text through `reportedAskedBackwards`.
  It reports the same nine codes in both orders. Fine.

### Question for the tech-lead (decision 10, not blocking)

The rule now runs three ways: a direct call counts, a call in a lambda counts for nothing, and a
lambda called right where it is written counts. Those three still leave equally eager forms
unflagged. `fn run(g: fn() -> Int) -> Int: g()` with `fn f(a: Int = run(fn() -> Int: f()))`
reports **nothing** (I ran it), although it loops exactly as `(fn() -> Int: f())()` does. The
same goes for a lambda bound to a local inside an indented default and then called. So decision
10 adds a syntactic special case for the rarest form without making the rule predictable. Since
decision 9 already accepts approximation ("refused whether or not a condition would stop it"),
the simpler line is to keep only decision 9 (direct calls count, nothing in a lambda counts) and
drop `calledNow`. That is one branch less, and a rule a user can state in one sentence. If the
tech-lead keeps it, §6.1 should say the check is syntactic: an immediately called lambda only.

---

## Re-check 8 (a13c880c6..3480780e3)

VERDICT: **approve**

> Still a second opinion: check it yourself and decide.

- `calledNow` is dropped, leaving one rule ("only the calls a default makes itself count") that
  decisions.md item 10 and §6.1 now state. That is the simplest line, and less code.
- Checked by running it: an immediately called lambda in a struct default, reached through a
  constant (`struct S { n: Int = (fn() -> Int: S{}.n)() }` with `const c = S{}`), reports 5026
  (not constant) and never reaches the computation walk's `unreachable`.
- Nit (readability, stale comment): `cycles.test.ts`'s describe comment ("the lambda's body runs
  only when it is called, so nothing here reaches the default again before it ends") is now false
  for the IIFE case pinned under it, which does loop and checks clean only by decision 10. Say
  instead: "a call inside a lambda counts for nothing, whether or not the lambda runs now
  (decision 10)".

## Re-check 9 (merge-review items, cca7ccf98..a9df73ff7)

> Second opinion again: validate each point yourself before acting on it.

```
VERDICT: approve (two doc nits)
```

Every merge-review item is addressed:

- **Must-fix 1 (no punning).** A default's placeholder is keyed by a `DefaultBody` that nothing else
  holds. There is one per parameter, memoized on the parameter, so it compares by identity. The
  banner caveat about regularity is gone. `DefaultBody` is a new `ParameterKey` member, the widest
  root type, so I checked the dispatchers. `keys.ts` and `type-text.ts` handle it. The others never
  meet it, because `recursiveOf` replaces every placeholder before a type leaves the closing.
- **Must-fix 2 and root cause 1.** `body-owners.ts` is now the single place for how each owner kind
  differs: its body node, module, own parameters, placeholder key, and how a cycle (5106/5112) or an
  irregular body (5128) is worded. Probe: `struct Node<V = Int, C = Array<Node>>` gives one 5128,
  with the default wording.
- **Must-fix 3.** `substitutionFor` is used.
- **Integration 1.** `ClosingGroup.placeholderOf` serves both resolve-type paths. It is passed in,
  not imported, because `types/` can't import `constructs/`. That is a justified seam.
- **Must-fix 4.**
  - (b) The defaults cycle is now owned by the named table `defaults ending`, which reports through
    the same `reportMember`. The discarded probe in `#checkDefaults` is gone.
  - (a) `running()` stays, and the banner gives the reason. Accepted.
  - Probes:

    | Case | Codes |
    |---|---|
    | `fn f(x: Int = f())` | [5112] |
    | mutual `f` and `g` | [5112, 5112], once at each member |
    | `const c = f()` with `fn f(x: Int = c + f())` | [5026, 5112], no double 5112 |
- **Q164.** Folder renamed to `bodies/`, class to `Bodies`.
- **Question about the seam and the `errorsAsStated` nit.** Both done.

Nits:

1. **Readability: an orphaned gloss.** In `architecture.md:477`, `defaultTypeOf(parameter)` was
   inserted between `aliasedType(alias)` and its parenthetical. The row now reads
   "defaultTypeOf(parameter) (the type an alias stands for)". Suggested wording: `aliasedType(alias)
   (the type an alias stands for), defaultTypeOf(parameter) (the type a parameter's default stands
   for)`.
2. **E: the name says more than the value does.** `#ends` / "defaults ending" answers "not a member
   of a defaults cycle", not "ends":
   - `#endsOf` always returns `true` and discards what its callees answer.
   - So `g`, whose default calls an `f` that never ends, still answers `true`. Ignoring callees is
     the right behaviour, since the report belongs at `f` alone. The TSDoc should say that: "no only
     for the members of a cycle".

Root cause: none new. The owner-kind dispatch now has the one home that root cause 1 asked for.
