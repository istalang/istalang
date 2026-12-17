---
status: done
---
PHASE p1d — done (examiners pending)
SHIPPED:
- A1 (kit D2), ecb6ab04d: object safety of a trait written after `any` is an `objectSafe` NotedCheck
  (contexts/context.ts, noted-checks/index.ts), no longer run while a signature resolves
  (any-types.ts). `fn grow(self: Self) -> any Shape`, `other: any Shape`, `Array<any Shape>`,
  `any(Shape)?` and mutual `Ping`/`Pong` check clean; `any Wrapper<Self>` in a result still 5150; an
  unsafe `any(Comparable)` reports 5150 once per `any`, nothing more. Case:
  08-…/03-trait-objects/object-safety-own-trait.ista. After the implements-clause merge the noted
  check keeps that task's extended-traits safety (objectUnsafety covers them).
- B232, 035da0425: witness-overlaps.ts tries every trait of the program (`programTraits`). Cases:
  08-…/02-traits/coherence/imported-trait-overlap.ista, unseen-trait-{colors,overlap}.ista.
  `visibleTraits` is now private to candidates.ts (b72c31ac3, knip).
- Qp4d-2, 4ce84fdf9: §8.2 says a getter requirement written twice, in either spelling, is an error;
  5810–5812 cite §8.2, not proposal 22. Existing getter-requirements.ista cases cover it.
- B261, 9b0c1bcf6: `membership` answers "no" for an `any` target whose traits hold a type not known
  yet when a member of the subject (or a literal's base) meets no instantiation of one of its traits
  (`instantiationsOf`), so `case any(Takes<T>)` on a `Bool` is 5422. Cases in
  11-…/03-patterns/type-tests.ista (Bool ruled out; `Int | Bool` not).
- K1 · B145, 81189d3bf: `lackedKind` judges a type parameter, alone or held (`W<U>`), by its own
  bounds: unbounded is a new lack, `kindUnbounded`, naming `U: DataKind<…>`; a bounded one adds its
  bounds' kinds. 5134 and 5101 wording names the bound to add for a type parameter (`unmetTrait`).
  §9.2 sentence added. Cases appended to 09-…/02-mark-parameters/invalid-type-parameter-kinds.ista
  (the B145 forward is 5134; `U: Tag & DataKind<Never>` and `U: Tag & Sendable` check).
- B189, B262 (fixed before): b1b3e5e14 pins them, 08-…/instantiation-type-meets-in-any-types-place
  (pack witness direct and through variance) and 11-…/02-field-loops/loops-over-meets.ista.
- B156, 09a337115 (the lead's option A): `memberWitnesses` looks witnesses up once at `lookupSite`,
  which judges nothing (a codec trait met by its codec alone there), choosing the instantiation the
  member meets in the bound's place or, where a mistake put it in, the bound itself; no
  fail-then-retry. `UseSite.toHost` renamed `codecsAlone` (the goal key keeps it): host crossings and
  lookups are its two reasons. use-site.ts banner, boundary.md, architecture.md, reuse updated.
- Tracker rows B145, B156, B189, B261, B262 deleted; items.md states B156 as built.
DEVIATED: B232's tracker repro was mis-stated (orphan functions witness nothing); the real gap fixed.
  B156 is option A, not the tracker's "search site-free": a nested codec bound must stay gated
  (generic code reads `T: Encodable` as Sendable), so the two goal flavours stay keyed.
PLAN IMPACT: K1 breaks generic code that passes an unbounded type parameter where a `DataKind` is
  asked (shape entries, associated types, `DataKind<…>` bounds); none in std or the conformance tree.
DEFERRED: none
DEBT FILED: none
VERIFIED: tsc; lint (biome, depcruise); knip; quick-tier conformance, stdlib and checker
  (5381 passed); lowering, runtime/host, cli, test/computed (523 passed). Cohesion's one hit
  (`--contract node.ts`, unneeded entry) is on the task branch already.
QA:           pending
REVIEW:       pending
RISK: K1's reach into third-party generic code; B156's lookup now also skips the codec gate on the
  variance path (a lookup, so nothing is judged there).
