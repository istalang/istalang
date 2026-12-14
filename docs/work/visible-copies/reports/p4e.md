---
status: done
---
PHASE p4e — done
SHIPPED:      Holder provenance lives in the `nodes` grain: `CopyOpening.holders` arrive as the grain
              finds them, and all 11 narrowings are out of `rules/copies/` (opensClonedPart,
              awaitedFuture, isOnlyHolder, readsState, isTrusted, isUnkeptMadeHere, readOutOf as trust,
              keptAlike, keptByHolding, clonePartners, copiedOutOf as holder test). Copies keeps rule-3
              liveness (holdsAt, lingersBefore, takenOf), where a disposal runs, and blame. One home
              each, one layer down: `clonesOf`/`futuresOf` (rules/flow/given-values.ts), release and
              frame ends (surface/flow/releases.ts: lettingGoOf, framesEndedBy, namedReadEndsOf, read by
              lowering and the grain), FlowState facts by one table (flow-state/facts.ts), made-here as a
              state fact, entryValuesOf. Every → p4e row of debts.md paid, plus dara's two (lend-then-await
              5230; the 6 cohesion hits) and the set(&xs[0]) miss (a callee's reassignment of a heap place
              opens its container: GrainPolicy.reassigned).
DEVIATED:     Plan § P4e amended by dara (359434e0b): new demands only where a narrowing hid a genuine one,
              each answered by `clone` or a dropped `esc`: FormBuilder forms/model clone(made->value ?? []),
              corpus lend-copies clone(items), clone(box->m), setAndSee clone(xs), std inbox._retract
              clone(box->queued); `esc` dropped on std testing.expectPanic f and corpus
              outcome-after-cleanup background onDispose; P4d's _takeOver clone dropped, _queueOf's kept
              (genuine). S3's proposal line uses a made-here `o`; the parameter case is tested apart.
              Option B's share-depth WIP (wip/p4e-share-depth) not merged: lase's made-here cell content
              paid the same demands.
PLAN IMPACT:  Rule 2 counts every plain holder at a clone (`let a = xs; let b = clone(xs); b.push(..)` gives
              5230 at `let a = xs`). A dropped future ends its frame's lends. Lowering's held-read ends
              now come from surface/flow/releases.ts.
DEFERRED:     none
DEBT FILED:   none open from this phase (zure's two filed debts paid: d929d00ef, eefe739f0)
QA:           (polu, r69, final on 0a189400e) VERDICT: pass. I recorded `approve` for p4e on commit
              `0a189400e`. I checked it in a clean temporary worktree, which I've since removed. Biome and
              typecheck are clean. The copies, lifetimes and lends folders pass all 317 tests, including my
              `holder-provenance.test.ts`. I did not rerun the corpus or the full suite. My earlier note
              about `copies/events.ts` still testing each arriving holder by type is still open. I did not
              re-check it against this commit.
              (first round, e0b0b5c28: pass; full suite clean; added holder-provenance.test.ts, 17 cases;
              its open note: events.ts mayHold — paid since in 5454a112f, mayHold moved into the grain via
              futuresOf, events.ts holdsAt is liveness only.)
REVIEW:       (zure, r68, final on 0a189400e) RE-REVIEW p4e (0a189400e): approve. Must-fix paid:
              reassignment is its own GrainPolicy entry (nodeReassigned), so written keeps value: NodeId and
              no undefined pun remains. Both nits paid as well: what operations let go of now lives in
              surface/flow/releases.ts (tsm unit entry has its reason), and clonesOf is memoized beside
              futuresOf. Lint is clean. Nothing new to flag.
              (first round, e0b0b5c28: changes, 7 second-home items + 2 debts; second round, ff8706571:
              changes, 1 item + 2 nits; all paid, research-p4e.md "zure's review, paid by mivu".)
RISK:         The full suite last ran at e0b0b5c28; since then lowering's held-read ends moved to
              surface/flow/releases.ts and FlowState was restructured. Targeted checker/rules + lowering
              (1086) and the diagnostics scan are green on the final head; the corpus and runtime suites
              ran only in that earlier full run. herd phase merge's checks should cover it.

REOPEN (pure) — the lead's full run on d810cffbf: 11 failures in 5 files — done
SHIPPED:      Genuine demands got their source fixes (lent-calls: `kept = clone(rows)`, `poke` names
              `row[0]` first, `grow` writes `row = clone(row)`, dara-accepted); false ones fixed in
              the grain: `readMovedOut` (what holds the array moved out of no longer holds the item),
              a global's value is its state, a future holds no transient's value at the `nodes` grain
              (`resultHoldsStorage`), openings only of values holding a node by value, made parts carry
              their paths, natives give unbounded results afresh (items `reachedBy` the arguments).
              Clone provenance rides on `ReachState` pairs (`reach-state/traced-relation.ts`, `via`):
              a holder found through `clone`s alone is a partner, judged by whether each `clone`
              copies; one found plainly shares with the opener whatever it came from. One `madeOf`
              (`rules/flow/given-values.ts`); `clone` called as a function value is a `clone`; a
              variable in a cell never hands its source on.
DEVIATED:     none (each grain fix and source change approved by dara as it came).
DEBT FILED:   none open; the clone-corner and second-dataflow rows paid; the held-read row is spec
              (§16, tracker F43).
QA:           (muvu, r72, on d8f3bc3d0) VERDICT: pass. I re-checked d8f3bc3d0, a refactor that
              touches `rules/flow/given-values.ts` and `rules/testing/mock-fits.ts`, and recorded
              `approve` for p4e. Tests: the 27 targeted copies and lifetimes files still pass, 361
              tests. `rules/flow` and `rules/testing`, which the refactor touches, pass 331 tests.
              Untouched: the three tests I added in `holder-provenance.test.ts` are unchanged and
              still pass.
REVIEW:       (kola, r71, on d8f3bc3d0) p4e: APPROVE (verdict recorded). One madeOf in rules/flow
              with a single rule: every value on the way written once. testing, copies and flow
              tests: 448 pass. Nit, no need to block: madeOf is now a shared unit; add its line to
              the matching docs/reuse file. (Done: 38eb64dc0.)
RISK:         Full suite not rerun (lead's): the 5 files + checker/rules + lowering + quick-fixes
              pass (1180), an aliasing-generator sweep of 900 cases through the checker is clean, and
              the scan against d810cffbf moves hint marks only (5234/5235 where a `clone` causes the
              copy: std inbox/testing, FormBuilder forms/model, corpus, suites).

REOPEN (kiru) — the lead's final verify on b0efefe5e: std-modules.test.ts, /std/testing 5234 + 5235 ×2
SHIPPED:      False hints, fixed in the grain: for an opener's own node, a holder sharing it through
              `clone`s counted as one node with it whatever value the `clone` gave; in
              `_disposeReceipt`, items of `clone(entries->held)` pushed into fresh arrays made those
              arrays share the entries' state "through the clone". Now only a share through a `clone`
              the opener or the holder came from through copies (`clonesOf`) makes them one node
              (`copy-openings.ts viaOf`). Test in holder-provenance.test.ts (red before). Scan vs
              d810cffbf: std clean; hint marks only added (none lost), no demand moved.

## REOPEN (soba): merge review rows tagged → p4e

SHIPPED:
- isBehind twin (c81780812, moved in 23a591e18): `rules/flow/behind-parts.ts isBehindPart` is the one test of a part behind a handle or given, read by `input.ts`, `keeps.ts`, `state/paths.ts`, `grains/nodes.ts`, `blame.ts`.
- Let-go schedule, must-fix (23a591e18): `surface/flow/hand-overs.ts handsOverAt` is the one answer to where a variable hands its whole value over at its last use: a copy with no fit, a non-spread part of a value made, or an argument to a parameter a declared non-extern function owns (`ownsParameter`), to a receiver let go no earlier, and never a variable in a cell. Lowering (`LastUses`) lets go exactly there, as a move where the copy it just wrote allows, and nothing for a register `take` already moved out. The checker's `holder-ends.ts` reads the same answer. `copiesWhole` and the public `CodeWriter.movedAtLastUse` are gone.
- Blame (f0dbdcce1), direction B per dara: `rules/lifetimes/summaries/value-sources.ts sourcesOf` is one home for where an operation's value comes from, one step back. The grain's `readsState`, copies' `readFrom` and blame's `callAppeared` (and its make step) all read it. `rootParameterOf`, `ownParameterOf` and `argumentFilling` live beside it.
DEVIATED: blame took direction B rather than edge origins (dara's call); the reason is in debts.md and the value-sources.ts banner.
PLAN IMPACT: lowering moves at hand-overs only where `handsOverAt` claims one. Before, the peephole also moved values the checker thought stayed held (about 1,500 probe sites, now claimed by the rule), and the checker claimed 4 converting copies lowering never moved (now excluded).
DEFERRED: none
DEBT FILED: none (three rows ticked)
CHECKS: targeted runs green (lowering, std, runtime, codegen, checker rules and surface: 1,763, then 1,247 after f0dbdcce1). The corpus diagnostic scan is identical before and after all three commits. cohesion, citations, knip, tsc, biome and depcruise are clean. `test/examples.test.ts` has 4 FormBuilder failures that fail identically on the base (worktree environment).
RISK: lowering programs the targeted tests don't reach, where `handsOverAt` claims a hand-over the code can't realize as a move. That shows as a definition validation error ("lets go … though its value may reach a disposable"), loudly, never as silent drift.

## REOPEN (pomo): merge re-review residual, which values let go early

SHIPPED (67f983872): `surface/flow/holder-kinds.ts holderKindOf` gives each flow value one holder kind:
- outside: a global, a capture, `self`, a transient, or a parameter the flow doesn't own;
- cell;
- variable;
- held read;
- borrowing;
- temporary.

It reads a `FlowOwnership` seam: which parameters the flow owns, and which reads hold. The checker's `heldThroughout` is `outside` and `borrows` is `borrowing`; `isHeldThroughout` is gone. Lowering's `#endsHere` lets go early only for `variable` and `heldRead`. The frame's borrowed parameter registers say which parameters it owns, and it owns none for an inline flow. Lowering's only own rule left is about registers: a held read in a variable's register or a borrowed one doesn't let go. The "subject's flow" test helper has one home now (`rules/flow/build/flow.test-kit.ts checkedSubject`).
DEVIATED: none
PLAN IMPACT: `self` is `outside` for the checker too (lowering already held it in a borrowed register); corpus scan unchanged.
DEFERRED: none
DEBT FILED: none (row ticked)
CHECKS: lowering/flow, rules/copies, rules/flow, surface/flow, desugaring, std-modules: 520 tests green. The corpus diagnostic scan is identical (662 lines). cohesion, citations, knip, tsc, biome and depcruise are clean.
RISK: none known. A parameter the flow owns is read off the frame's registers in lowering and off the words in the checker; both come from `ownsParameter`.
