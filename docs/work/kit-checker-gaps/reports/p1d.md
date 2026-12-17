---
status: blocked
---
PHASE p1d — blocked (waits for the implements-clause task, human 2026-12-17)
SHIPPED:
- A1 (kit D2), 3317d3a73: object safety of a trait written after `any` is an `objectSafe` NotedCheck
  (contexts/context.ts, noted-checks/index.ts), no longer run while a signature resolves
  (any-types.ts). `fn grow(self: Self) -> any Shape`, `other: any Shape`, `Array<any Shape>`,
  `any(Shape)?` and mutual `Ping`/`Pong` check clean; `any Wrapper<Self>` in a result still 5150; an
  unsafe `any(Comparable)` reports 5150 once per `any`, nothing more. Case:
  08-…/03-trait-objects/object-safety-own-trait.ista. docs/reuse lines updated.
- B232, 9f84ebd18: witness-overlaps.ts tries every trait of the program (`programTraits`), not the
  module's `visibleTraits`. Cases: 08-…/02-traits/coherence/imported-trait-overlap.ista (an imported
  trait: already reported on main; pins it) and unseen-trait-{colors,overlap}.ista (a trait the
  declaring module never names: 5141 now at the later union function). Tracker row deleted.
DEVIATED: B232's tracker repro (prelude-type unions, an imported trait) is not a bug: those functions
  are orphans (neither the type's nor the trait's module), so they witness nothing and no 5141 is
  right. The real gap was a trait the declaring module doesn't see; fixed as above.
PLAN IMPACT: none.
DEFERRED (left for after implements-clause):
- B156 (codec ⇒ Sendable judged inside the search; `TraitObjects.memberWitnesses` retries at a host
  site). Not started in code. Sketch: move the implication from `codecDerivation.lacking`
  (derived-traits.ts) into the root ask (`KeptGoals.found`, root-goals.ts: a codec goal at a non-host
  site also asks `Sendable`), drop `toHost` from the goal key, and make memberWitnesses a plain lookup
  — but memberWitnesses' `meetsMember` (variance `met` vs `called` bound) goes through membership,
  which would still imply Sendable; that seam needs its own decision.
- B261 (`case any(Takes<T>)` not ruled out), B189 and B262 (regression cases), Qp4d-2 (now listed
  here by the lead).
DEBT FILED: none
QA: not started (paused by the lead before examination)
REVIEW: not started (paused by the lead before examination)
RISK: B232 makes each module's overlap check read every module's items, so an edit anywhere
  reruns it (cheap: it tries only union functions). Verified only on chapter 08's conformance runner
  (543 pass); no full suite run yet. The worktree's node_modules is an APFS clone of main's
  (`covertable` missing there too: test/conformance/combinations/grids.ts doesn't typecheck).
