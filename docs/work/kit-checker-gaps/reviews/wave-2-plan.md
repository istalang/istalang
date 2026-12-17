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
