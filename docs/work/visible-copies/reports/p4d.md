---
status: done
---
PHASE p4d — done

SHIPPED:
- **Body-write guard:** a body's own write keeping a part of an input keeps none of the part's
  node-less wholes (`partWholes`). `View{reader: self.any.dep}` keeps `self.any.dep`, not `self`.
- **S1, per-part results:** `GivenValue.parts` (by key, `#0`, `.left`) says how each part of a
  result relates to the inputs, where every return makes the result of parts apart; the whole's
  relations stay. Its own combinators (`summaries/given-value.ts`): joining alternatives (dispatched
  witnesses, several returns) keeps parts only where every one gives the same keys. Parts are not
  given apart where two of them hold a node no input relates to (`shareMadeHere`: the caller can
  rebuild sharing only through inputs). The caller holds each part in a `related` slot of the result
  (the settlement slot, generalized: `RelatedSlot`), and a part read out of the result is still held
  by the result (`readGivenPart`). S1 is fine; `(xs, xs)`, a part written while the result holds it,
  and a union witness with one opaque alternative still report.
- **Handle-state gap (dara #68122):** a call opening a handle's state opens it at the input path
  naming it. Root cause: `PlacePart` had no type, so place path nodes were untyped and `inputPathOf`
  dropped them. The flow builder now types each place part once, at construction (`placePart`), and
  P4c's `heapOpened` lifts a handle's opening through `opened`. An opening of state lifts, at every
  level, only to the input path that is that state (`isBehindHandle`); of a value, as before, to what
  is, holds or reaches it. `inc`/`one` reports 5230 at `h->items`, also nested and through a call of
  a call.

DEVIATED: holder provenance in the nodes grain split to P4e (dara's decision); sizing below.

PLAN IMPACT:
- P4e (provenance sizing): about ten narrowing mechanisms in `rules/copies/` (`isTrusted` for
  cursors, futures and handles, `readsState`, `isOnlyHolder`, `isUnkeptMadeHere`, `readOutOf`,
  `clonePartners`, `opensClonedPart`, `keptAlike`, `awaitedFuture`, `copiedOutOf`) exist because the
  nodes grain widens by type for unseen code (`relateByTypes`). Moving them needs node origins in
  `ReachState` (made-here-unescaped, cloned, given-by-future, cursor-over), and `relateByTypes`
  skipping unescaped nodes made here. A redesign shared with the handles grain's cycle checks, about
  P4a-sized. P4d adds one item to it (debts.md, `madeOf`).
- Two std workarounds, one class: `std/testing` `_queueOf` returns `clone(made)` (as its found branch
  already did: a generic `Q` from unseen `make()` may hold, by type, state another call opens), and
  `std/runtime` `_takeOver` iterates `clone(jobs->taken)` (its `_Job`s' closures may hold, by type, the
  inbox queue `send` now opens). P4e's origins may make both unneeded; the unneeded-clone warning
  will say so.
- Summaries carry no parts through a returned call result (`fn f(xs) = pair(xs)` gives the whole's
  relations only): conservative.

DEFERRED: none

DEBT FILED:
- → p4e: `partWholes`'s `madeOf` walks flow writes; the reach state can't tell made-here from read
  without P4e's origin.
- → p4b reopen (QA, pre-existing on 4024f39ef): the `clone`-credit panic.
- → p4e (review): the two std `clone`s, to revisit once origins land.
- Paid here: both `→ p4d` lines; the reviewer's `readsState` name clash (grain's renamed).

QA (hure, at bf875ac70, p4b merged in): approve. "I ran 1138 tests across 67 files: `std-modules`,
the quick-fix tests, `checker/rules`, `runtime/run`, `runtime/testing` and `lowering/flow`. All pass
except the `mocks` snapshot dispose test, which already fails on `feat/visible-copies`, so it isn't
p4d's." Full suite (once, on 044b2e395): p4d's own failures were the `std/runtime` 5230 in `_takeOver`
and two quick-fix tests using S1 as their 5231 source, fixed in 0909e583d; the rest also fail on
`feat/visible-copies` (proposal-13-transients nested async, avsc built-ins, mocks dispose snapshot,
let-narrowing two `&` places, several-any-members B122, sweep slice-4 live-disposal-wins). At
5e1ec0041: pass ("S1 is accepted. A live source, a swapped pair, a pair passed through a second
function, a struct result, a conditional result, a `mut` parameter and the whole result still held
are all rejected with 5230 ... one conditional case (`pick([1], true)`) is rejected with 5231 ... a
conservative over-rejection"). Earlier rounds: fail at c583442c6 (a part read out of a result lost
the result's hold), fail at a1974600f (`twoRoots`: parts sharing a node made in the callee); fixed.

REVIEW (novo, at 501136768): approve. "The p4d-made duplicates are gone." At 0909e583d: approve ("The
runtime.ista clone and the quick-fix tests moving to pick are sound (S1 is fine now, so pick is the
right 5231 source)"). At 5e1ec0041: approve ("shareMadeHere is the right conservative fallback: a
summary can only relate parts to inputs, so parts that share a node made here fall back to the whole,
which is how the result behaved before p4d. The rule sits in partsGiven, its one home."). First
round: changes (parts punned into `ResultRelation`, join unsound for unions, `madeOf` a second
provenance home), fixed in a1974600f. Root cause it found: `merge=union` on debts.md duplicated
rows on every merge; dara dropped it.

RISK:
- `Inbox.send` now opens its queue (`self/behind.queued`), as it does: a loop over state holding
  closures or generic values while sending on an inbox in reach reports 5230 until P4e narrows unseen
  code's widening.
- `PlacePart.type` is new in the flow IR: every place's path node is typed now; verdicts on places
  behind handles may shift.
- `let (a, b) = twoRoots(); a[1].push(5); b.length()` (no `b.push` first) reports nothing, where the
  same made here reports 5230. With no parts given apart, it runs the pre-P4d path, so likely
  pre-existing; unverified on the base.
- `runtime/testing/mocks.test.ts` "of a dispose recording a value it disposed…" fails on
  `feat/visible-copies` too.
