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
