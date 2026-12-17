---
description: plan review of kit-checker-gaps wave 2 (P2a–P2j) before its phases fork — read before forking or revising a wave-2 phase
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-12-17
last_updated: 2026-12-17
tags: [review, kit-checker-gaps, wave-2]
---
# Wave 2 · plan review

REVIEW: plan (wave 2, head b93aaccf4, code base d2669bae6)
VERDICT: changes required

This is a second witness, not an instruction: check each finding against the code yourself and
decide.

The phases' causes hold where I checked them against d2669bae6: `BoundStore.handTo` ignores
`into.add`'s refusal (S0); `Lifetimes`'s `transients` reads every module's transients, program-wide
(L3); `isTestHandle` tells a test module by `String(declaring)` (K4); reduction requirements keep
their own `cyclic: { standIn: () => [] }` (T0); `!` is `unwrap.ts`'s desugaring to
`a ?? panic(…)` (U1/U2). The work is partitioned without double ownership of items. What is
missing is the set of **cross-phase seams**: four surfaces that two or three wave-2 phases each
change, with no owner or contract. Parallel phases will each invent their own.

## QUALITY — must fix

1. **No double standards / unspecified shared contract — the checker's "is a test module" fact.**
   P2e K4 (`isTestHandle` reads `isTest` "through the checker's inputs seam") and P2j D31 (5411 not
   reported in test modules) both need it, and the checker has no such input today
   (`wiring/program/program-inputs.ts` has none; only the binder reads `isTestModule(program, …)`).
   P2e waits on P1d and P2j doesn't, so P2j builds it first and P2e builds it again, or D31 reads
   the path as K4 is meant to stop doing.
   Fix: name the contract now: one checker input `isTestModule: (module) => boolean` over
   `compiler/program/modules.ts` `isTestModule`, one owner phase (the one that runs first), the
   other reads it. `isTestModulePath` keeps only its path readers (`project/file-loader.ts`, the
   program test-kit). Also see 8 (moving K4 into P2j makes this one phase's seam).
   Cost if unfixed: two readings of one fact; one keeps the bug K4 fixes.

2. **DRY — a third callee walk.** P2a L3 makes a future hold "the transients its call may reach
   through its callees (the `#callees` table)": a set closed over callees. P2d T0 generalizes
   `calleeClosure` (`rules/reach/callee-closure.ts`, SCC-closed sets) over keys and edges, in
   parallel. Lifetimes already has its own callee graph and SCC grouping (`#callees`,
   `#groupFrom`). L3 written in P2a against `#callees` is a third closure algorithm beside T0's.
   Fix: L3's code (only if its repro exists, per D24) builds on T0's generalized closure, with
   `#callees` as its edges. Either T0 becomes its own small phase (refactor + B259) that forks now
   and P2a's L3 code waits on it, or L3's code moves to P2d after T0. State which in plan.md.
   Cost if unfixed: two closure algorithms over one call graph, kept in sync by hand.

3. **Contain complexity / one owner per subsystem — settling is changed by three phases.**
   P2b S3/S5 rewrite `settle-now.ts`, local and scope settling and lambda marks; P2c A1 makes
   "every producer link before any settles a default" (`agreement/open-agreement.ts` `defaultOf`,
   `settle.ts` rule 5); P2e K2 makes "a variable no use bounds settle as the calling code's kind"
   (a local's settling, the triage's "variable-settled mark falls back"). The design's "one settle
   now" root is the very path all three edit, and no owner is named.
   Fix: P2b owns `types/inference/settling/` and `wiring/body/scopes/`. Move K2 (B196) into P2b:
   it is the same local-settling path, and P2b already holds the lambda-mark rule (B907, B200).
   A1 states the exact hook it needs from settling (when the result's producers are registered
   relative to `defaultOf`), so P2b doesn't move it.
   Cost if unfixed: three merges on one ordering-sensitive path; the defect class S3 exists to remove
   (two settling paths) comes back.

4. **Step back — P2j has no mechanism for a type-dependent `!`.** `!` is a sugar whose core is
   built without the operand's type (`unwrap.ts`: `a ?? panic("Force-unwrapped none.")`).
   U1 ("reads its carrier the way `?` does"), U3 ("the core panics at the `!` site") and U2 ("the
   sugar's `checked` reads what its core decided") presume a core that depends on the operand's
   type, and the design doesn't say how one is chosen. U2 is "refactor first", so it can't be
   specified until this is. Options:
   (a) the core types the operand first, then builds `??` or a Result core (state what expected
   type the operand loses);
   (b) `!` becomes a construct, as `?` is (`control/propagate.ts`), with its own lowering;
   (c) the core is one call of a prelude `.ista` function overloaded on `T?` and
   `Result<T, E: Stringable>`. D32 then falls out of overload resolution (no candidate: the
   sugar's wording names `match`), the "neither" case is the existing misfit, and nothing new is
   written in lowering. U3's trace site needs that frame skipped.
   (c) adds the least code and follows "prefer `.ista`". Decide, then rewrite U1–U3.
   Cost if unfixed: the phase discovers it mid-way and improvises a second carrier reading.

5. **Single source of truth — decision records contradict their decided outcome.**
   - D15, D21 and D26 record "Decided: Alternative", but their **Recommended** and **Breaks**
     still describe the rejected option.
   - D21 Breaks says "nothing", but such cases become errors.
   - D26 Breaks says "nothing (only accepts more)", but `ista async` code now needs `clone`.
   - D4's Breaks names the per-call caller link (F35) that P2h T2 rejects.

   Wave-2 acceptance reads "the outcome its decision states", so an implementer can read the wrong
   one. Fix: rewrite each decided record's body to the decided rule and its real breaks, with the
   rejected option as "Alt".

6. **Falsifiable acceptance — the oracle is deleted by the phase.**
   - P2b–P2i acceptance is mostly "each repro gives the outcome its row or decision states". The row
     is a tracker row the phase deletes. The decisions are item 5.
   - The design already states concrete outcomes per item (`b235b` checks, `h(xs[0]+1, &xs, none)`
     gives 5310, `clone(tail)` no 5233, …).
   - `items.md` says repro dirs are named by item, yet B238, B268, B450, B600, B701, B702, B851,
     B902, B903 and Qp3g-1 have no `research/repros/<item>/` (some live under other names:
     `postponed-empty-literal`, `invalid-invariant-widening`, `agreeing-tuples-with-none`,
     `infer-beside-fixed-and`, `update-copy`, `t-rest-clones`).

   Fix: make each wave-2 acceptance cite its design bullets (P2x · item) as the outcome, and map
   each item to its repro or mark "case to write".

7. **Single owner map — open debts have no phase.** `debts.md` says every debt is paid before the
   task ends, but `items.md`, "the one owner map", assigns only three (the P1c lambda debt to P2b,
   the P1e follower to P2g, `handedTo` to P2h). Several sit inside a wave-2 phase's subsystem, and
   that phase will edit the same code without paying them. Proposed owners:
   - `writtenElementType` probe that may report and settle (violates "Probes do not mutate", the
     principle S2 enforces) → P2b.
   - `callValue.async` vs `isAsyncCall` (one question, two answers) → P2f: F2 suspects the
     `isAsyncCall` branch in `copies/blame.ts`.
   - `argumentTaking` placement and the direct `passing.esc` reads → P2a (lifetimes).
   - The P1c defaulted-parameter 5100 and the P1b `x[k] = v` element typing → P2b.
   - Witnesses judged as called, plus `callsChosenBy`'s `isFieldsFunction` exemption → the phase
     owning the call rule's kinds (P2e, or P2b if 8 is taken).
   - `jsonOut`/`outcomeJson` → P2g.
   - `realpathSync` → P3.
   - Register-liveness speed → tracker (not language).

   Add them to `items.md`, or state per debt why it waits.

## QUALITY — should fix (partition and sizing)

8. **Unquestioned serialization — P2e waits on P1d for one item.** Only K1 (B145) rests on the
   implements-clause edge; K2 and K4 don't. K1 is the §8.5 implication edge P1d already owns and
   already waits for. Proposed partition:
   - K1 → P1d.
   - K2 → P2b (finding 3).
   - K4 → P2j, which then owns the `isTestModule` input and both its readers (finding 1).

   P2e dissolves, nothing in wave 2 waits on P1d, and no phase is smaller than its overhead.

9. **Cohesion by feature — P2f holds two items that aren't copy rules.**
   - F4 (B268) is about stack exhaustion in runtime helpers. Its fixes are `definition`'s
     `mayPanic` or a depth guard at compiled calls, which is the assumption `run/compiled/traces.ts`
     makes, and P2h owns `traces.ts`. Move F4 to P2h, the runtime/compiled-call phase, so one
     phase owns how a panic's call site is known.
   - F5 (Qk-1, function-value `==` through conversions) is equality, not copies. It's small, so it
     can stay, but its home in code is the equality rule, not `rules/copies`.

10. **Unspecified runtime contract — P2g and P2h both change what a snapshot carries.**
    - P2h: T4 removes `handedTo` from the persisted case resolution (`_Decides.Case`), and T2 may
      record the awaiting execution at the park.
    - P2g: R3 puts a context's panicked state into a snapshot, and R2 may change what arrivals hold.
    - One snapshot format, and a reader knows exactly one version (`definition/formats/format.ts`).

    State it in plan.md:
    - Each phase that changes the snapshot body bumps that format's version on its rebase.
    - P2h T2 states up front whether its choice changes the snapshot.
    - P2h's "a re-run rebuilds the chain from restored frames" is checked under P2g's contract
      ("nothing the run needs after a wait lives outside the snapshot").

11. **Phase sizing — P2d is the largest phase.** It holds eight bullets (T0–T7, about 11 items) and
    two seam refactors in unrelated subsystems: the callee closure (T0) and layout field typing (T7).
    T0 splitting out (finding 2) fixes most of this. Otherwise, at least order it: T0 and T7 land
    and are released first, since each is a seam another fix builds on.

## QUALITY — DRY nit

12. A3's "one `TypeRules` read of a declared parameter's condition" should name the existing reader
    (`TypeRules.knownBoundsOf`, or `openBoundOf` as T1 extends it), so the phase doesn't add a
    member beside them.

## CORRECTNESS

- None blocking. U1 needs one reading: it says a `T?` holding a `Result` is refused "as `?` refuses
  it", but `checkPropagate` refuses that only after `optionalOperand`. Make sure `!` gets the same
  order, or the two carriers disagree on `Result<T, E>?`.

## ARCHITECTURE DOC

Accurate for the plan, with two updates due when the code lands:
- If T0's generalized closure leaves `rules/reach/`, give it a neutral home and its own
  `docs/reuse/structures-and-invariants.md` line. It is already imported by
  `constructs/declarations/`, and lifetimes would import it too.
- The new checker input `isTestModule` belongs in `architecture.md`'s checker-inputs seam.

## ROOT CAUSES

- **Phases were cut by triage subsystem label, not by the surfaces they change.** "Wave 2 ·
  shared roots" lists roots inside one phase each. The roots shared *between* phases were never
  listed: settling, callee reach, the test-module fact, the snapshot body. That is why findings 1,
  2, 3 and 10 exist. A plan for ten parallel phases needs a "seams" table: surface, owner, contract,
  and readers.
- **Decisions are amended by appending a verdict, not by rewriting the record.** That leaves
  bodies that argue for the rejected option (finding 5). A decided record should read as the rule,
  with the alternative as history.
- **Debts live outside the owner map,** so "single owner map" is true for items and false for
  debts (finding 7).

---

# Recheck · dbe508f27

REVIEW: plan (wave 2, recheck of dbe508f27)
VERDICT: approve for p2a, p2b, p2c, p2d, p2f, p2g, p2h, p2i, p2k; changes required for p2j (one
design edit to U1, below). p1d's added K1 is approved.

As before, this is a second witness: check the finding against the chooser yourself.

## Findings 1–12: resolved

- 1, 8: U0 adds the `isTestModule` input to P2j, which owns both its readers (D31, U5 · B804).
  P2e is dissolved: K1 → P1d (acceptance 5), K2 → P2b S6. Nothing in wave 2 waits on P1d, and p3
  needs P1d.
- 2, 11: P2k owns the generalized closure (E0), B259 (E1) and Qp3c-3 (E2, built on E0 with
  `#callees` as edges, "no third closure algorithm"). P2d loses T0, and its T7 lands and is
  released first.
- 3: P2b owns settling and scopes. A1 states its hook (rule 5 calls `defaultOf` after every
  producer is registered).
- 4: `!` is one prelude `.ista` function (U1). U3 routes the frame omission to P2h. `lineFrameOf`
  already has the precedent for this: `rebound` and `wrapping` frames don't show.
- 5: D4, D15, D21, D26 now state the rule, the rejected alternatives and the real breaks. D24 names
  P2k.
- 6: wave-2 acceptance cites design bullets with concrete outcomes, and `items.md` maps each item
  to its repro dir or "case".
- 7: every debt has an owner phase or the tracker.
- 9: B268 → P2h H5. F5's code home is stated.
- 10: plan.md § Seams carries the snapshot rule (bump the version on rebase; H2 states its snapshot
  effect up front).
- 12: A3 names `knownBoundsOf`/`openBoundOf`, with no new member.

## Must fix (p2j)

1. **Correctness / Step back — U1's `T?` overload takes every `Result` through the implicit wrap.**
   A `Result<T, E>` argument fits `fn …<T>(a: T?)` with `T = Result<T, E>`, by §4.2's wrap.
   - With a `Stringable` `E`, both overloads apply. The `Result` one wins only through
     `mostSpecific` (`resolution/choosing/ranking/specificity.ts`: its parameter fits `T?`, not the
     reverse). U1 should say so, and a case should pin it.
   - With an `E` that isn't `Stringable`, the `Result` overload drops out and the `T?` overload is
     chosen. `!` then gives the `Result` itself with a 5406 "does nothing" warning, which is today's
     behaviour, the one D5 fixes. D32's refusal naming `match` never happens. U1's "fits no
     overload" is false.

   Fix, keeping U2's "decided once": the sugar's `checked` reads the operand's carrier once (as
   `?` reads it). A `Result` operand whose chosen overload isn't the `Result` one is refused there,
   naming `match`. Or the `Result` overload carries no `Stringable` bound, and `checked` refuses a
   non-`Stringable` `E`. Either way, one case per carrier pins the choice.

## Should fix (non-blocking)

2. **Phase sizing / cohesion — P2b grew to 10 items, 5 debts and S0–S6.** One debt is not settling:
   witnesses judged as called (`callsMadeWith`, `callsChosenBy`'s `isFieldsFunction` exemption).
   It is the kinds call rule (`rules/kinds/data-kinds.ts`, which P1d's K1 also edits) and needs
   per-callee "calls vs names" data. Either name the hook P2b uses in that file, or route that
   debt to P1d, which already edits `data-kinds.ts`. Its other debts are in its subsystem.
3. **Nit — § Seams doesn't list `rules/lifetimes/lifetimes.ts`.** P2k E2 replaces its
   `transients` there while P2a works in `rules/lifetimes/`. Name P2a as owner and E2's hook (the
   `transients` dependency in `deps`), so a conflict is a one-line rebase.

## Root causes

The first review's root causes are addressed: a seams table exists, decision records are rewritten
as rules, and debts are in the owner map. The U1 gap is a residue of designing the function's
signatures without running them through the chooser's rules (implicit wrap plus specificity): an
overload set meant to partition operands by carrier must be checked against every operand, not only
the intended one.

---

# Recheck 2 · 6e1ca1d7c

REVIEW: plan (wave 2, recheck of U1 and the lifetimes seam)
VERDICT: lifetimes seam approved; p2j U1 still changes required (one sentence of mechanism).
Every other phase stays approved.

Second witness, as before: check this against `constructs/desugaring/index.ts` yourself.

## Lifetimes seam: resolved

§ Seams names P2a as owner of `rules/lifetimes/lifetimes.ts`, and P2k's E2 states its hook there.

## U1: the chosen mechanism contradicts the sugar contract

1. **Local reasoning / Contain complexity — `checked` can't choose the core's callee.** U1 now says
   "the sugar's `checked` reads the operand's carrier once … and calls that carrier's function".
   The `Desugar` contract doesn't allow that.
   - `core(context, node)` builds the core before anything is checked.
   - `checked(context, node)` runs after the core is checked and only reports
     (`desugaring/index.ts`: "What the sugar reports of `node` itself once its core is checked").
   - By the time `checked` runs, the callee is already fixed in a checked core, so it can't pick
     between two functions.

   Two shapes are buildable:
   - (a) **`core` types the operand first, then builds the call of its carrier's function.** No sugar
     does this today: `indented-values.ts` checks only entries left out of its core, not the reused
     ones. U1 would have to state:
     - The reused operand node is checked once, and the core reads that record without checking it
       again.
     - The operand loses the expected type the core gives it today (`??`'s left side gets `T?`).
       So `const x: Int = make()!`, with `make` generic in its result, infers differently. It needs
       a case.
   - (b) **One overloaded name, a type-blind core as today, and the carrier refused in `checked`.**
     The core calls one prelude name with a `T?` overload and a `Result` overload. `checked` reads
     the carrier once (as `?` does) and the overload chosen. A `Result` operand that got the `T?`
     overload is refused there, naming `match`. That case is a non-`Stringable` `E`, or a `Result`
     arriving by the implicit wrap.

   (b) adds no ahead-of-core typing and no new sugar capability; it is the recheck's fix. (a) is
   sound only with the two points above stated. Pick one and say it in U1.
2. **Nit — stale wording.** U1 still says "takes the `T?` overload" and "only the `T?` overload
   fits" after switching to "a function per carrier". Under (a) those are two functions, not
   overloads; reword to match whichever shape is chosen.

---

# Recheck 3 · b04ca7306

REVIEW: plan (wave 2, recheck of U1)
VERDICT: approve. Wave 2 is approved in full.

U1 is now option (b) and fits the `Desugar` contract:
- The core is type-blind, a call of one overloaded prelude name.
- `checked` reads the operand's carrier and the chosen overload once, and refuses a `Result` that
  got the optional overload, naming `match`. That covers a non-`Stringable` `E` arriving by the
  implicit wrap.
- A `Stringable` `E` reaching the `Result` overload by specificity is pinned by a case.
- The stale wording is gone.

One note for the implementer, not blocking. In the refused case, the optional overload also makes
U2's redundancy reading (5406) true, so `checked` must report the refusal *instead of* 5406, not
beside it. U2's "decided once" already implies this; the pinning case should assert a single
diagnostic.

As before, this is a second witness: verify before relying on it.
