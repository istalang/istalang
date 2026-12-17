---
status: done
---
PHASE p1d — done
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
  `visibleTraits` is now private to candidates.ts (b72c31ac3, knip). The review's debt (every module's
  overlap entry read every module's items) paid in 1b314523a: a program-wide `traits requiring`
  entry per name, cut off when alike; witness-overlaps.test.ts goes red without it.
- Qp4d-2, 4ce84fdf9: §8.2 says a getter requirement written twice, in either spelling, is an error;
  5810–5812 cite §8.2, not proposal 22. Existing getter-requirements.ista cases cover it.
- B261, 9b0c1bcf6: `membership` answers "no" for an `any` target whose traits hold a type not known
  yet when a member of the subject (or a literal's base) meets no instantiation of one of its traits
  (`instantiationsOf`), so `case any(Takes<T>)` on a `Bool` is 5422. Cases in
  11-…/03-patterns/type-tests.ista (Bool ruled out; `Int | Bool` not).
- K1 · B145, 81189d3bf + 64a1780c8 + 5e4fba9b4: `lackedKind` judges a type parameter, alone or held
  (`W<U>`), by what its members or bounds say (`saidKindsOf`, the one rule `mayBeOfKind` reads too):
  nothing saying it is a new lack, `kindUnbounded`, naming `U: DataKind<…>`; `S in Int | String`
  is of its members' kinds. 5134 and 5101 wording names the bound to add for a type parameter (`unmetTrait`).
  §9.2 sentence added. Cases appended to 09-…/02-mark-parameters/invalid-type-parameter-kinds.ista
  (the B145 forward is 5134; `U: Tag & DataKind<Never>` and `U: Tag & Sendable` check).
- B189, B262 (fixed before): b1b3e5e14 pins them, 08-…/instantiation-type-meets-in-any-types-place
  (pack witness direct and through variance) and 11-…/02-field-loops/loops-over-meets.ista.
- B156, 09a337115 (the lead's option A): `memberWitnesses` looks witnesses up once at `lookupSite`,
  which judges nothing (a codec trait met by its codec alone there), choosing the instantiation the
  member meets in the bound's place or, where a mistake put it in, the bound itself; no
  fail-then-retry; the bound is chosen by `meetsMember`, a judged probe, which takes the bound itself
  for a host codec (a trait with no parameters), as c7fd95b0d's comment states. `UseSite.toHost` renamed `codecsAlone` (the goal key keeps it): host crossings and
  lookups are its two reasons. use-site.ts banner, boundary.md, architecture.md, reuse updated.
- Tracker rows B145, B156, B189, B261, B262 deleted; items.md states B156 as built.
DEVIATED: B232's tracker repro was mis-stated (orphan functions witness nothing); the real gap fixed.
  B156 is option A, not the tracker's "search site-free": a nested codec bound must stay gated
  (generic code reads `T: Encodable` as Sendable), so the two goal flavours stay keyed.
PLAN IMPACT: K1 breaks generic code that passes an unbounded type parameter where a `DataKind` is
  asked (shape entries, associated types, `DataKind<…>` bounds); none in std or the conformance tree.
DEFERRED: none
DEBT FILED: one by the review (witness-overlaps whole-program read), paid in p1d (1b314523a).
OPEN QUESTION (QA, for the lead/human): whether overlapping union functions with an unowned trait
  and unowned types (research/repros/b232) are an error; §8.2's overlap sentence reads unconditional,
  its orphan sentence says they witness nothing. p1d keeps the orphan reading (no 5141).
VERIFIED: tsc; lint (biome, depcruise); knip; quick-tier conformance, stdlib and checker
  (5381 passed); lowering, runtime/host, cli, test/computed (523 passed). Cohesion's one hit
  (`--contract node.ts`, unneeded entry) is on the task branch already.
QA (vomune, r40), first:
  VERDICT: pass
  VIOLATIONS: none. One open point on B232 (see UNCOVERED).
  E2E TESTS ADDED (conformance, de01cb938): object-safety-reported-once.ista (acceptance 2: an
  unsafe `any Bad` in its own trait's requirement, an alias to an unsafe `any` used twice, a safe
  trait naming an unsafe one back: 5150 once each; `any` of the safe trait clean);
  invalid-unbounded-parameter-kinds.ista (acceptance 5: `Array<V>`, `V?`, `(V, Int)`, `V: Tag`,
  `V: Comparable` forwarded into `DataKind<Never>` give 5101; `DataKind<Never>` or `Sendable` bounds
  on the same forms check clean). Marker mutated to confirm the harness bites; ch 8, 9, 11 pass.
  Acceptance 1 covered by object-safety-own-trait.ista; acceptance 3 probed (5007, 5112 still);
  acceptance 4: B261, B189, B262, B145 match their stated outcomes; B156: no observable change
  (`Socket` into `any(Encodable)` still 5002, generic `T: Encodable` over `Socket` 5101, an
  `any(Encodable)` from a struct `.toJson()`'d checks clean).
  UNCOVERED: B232 ambiguity (research/repros/b232/main.ista: `describe(self: Int | String)` and
  `describe(self: Int | Bool)` beside an imported `Describe` still reports nothing; plan says 5141;
  author reads them as orphans; §8.2's overlap sentence reads unconditional, its orphan sentence
  supports the author; the spec should say; no outcome pinned). B156: no repro dir, refactor with no
  observable difference, probed behaviorally only.
  ROOT CAUSES: none.
QA, recheck: VERDICT: pass (re-examined). Ch 8, 9, 11 and functions/ checker tests pass (1061),
  typecheck clean. 64a1780c8/5e4fba9b4: `S in Int | String` meets `DataKind<Never>` held or alone,
  `Int | LiveResource` still 5101, fits §9.2. 1b314523a: overlap check reads only traits requiring
  the name; B232 cases pass; unit test covers it. c7fd95b0d docs only. B232 ambiguity unchanged.
REVIEW (late, r39), first: VERDICT: changes required.
  Must fix 1 (no double standards / DRY): K1 re-derived "is this parameter's kind said?" as
  `boundMarksOf(p) === undefined` beside `mayBeOfKind`/`boundKindsOf`; ignores member bounds:
  `fn memberParam<S in Int | String>(s: S) -> Int: needNever<S>(s)` and the held `W<S>` form gave
  5101 (clean before), with wrong advice. Fix: judge each held parameter through the existing rule;
  add the member case; check a mark parameter held in a type.
  Must fix 2 (contain complexity): `memberWitnesses` picks its bound by a judging probe
  (`meetsMember` → `metInstantiation` at `searchSite`), so a host codec takes the `calledTraitBound`
  branch that the comment calls "where a mistake put it in"; state it or say why the probe's site
  doesn't matter.
  Filed as debt: `programTraits` makes every module's overlap entry read every module's items.
  ROOT CAUSES: K1 wrote a fresh local predicate instead of extending the one function that answers
  it; member bounds (`in`) missed. B156: "lookups judge nothing" held at the witness search but not
  at the met-instantiation choice before it.
  A1, Qp4d-2, B261, B189/B262 pins, visibleTraits privatization: no findings.
REVIEW, recheck 1: approve. 64a1780c8 puts the rule in one place (saidKindsOf, read by both
  mayBeOfKind and lackedKind); member-bounded cases pinned. c7fd95b0d states the host-codec branch
  accurately. Nits: boundKindsOf could be saidKindsOf(...) ?? simpleKind unless reading members of
  associated types only is deliberate; heldKinds' filter redundant.
  (Taken: the filter, 5e4fba9b4. Left: boundKindsOf, asked only of associated types and shape fields;
  reading members of a field's entry is a behaviour change outside p1d. Mark parameter probed:
  `W<M>` passes, `Deferred<M>` reports "not M" as before K1.)
REVIEW, recheck 2: approve. 1b314523a pays the overlap debt: a per-name entry that cuts off when its
  traits stay the same, with a test that reads entries again. 5e4fba9b4 is cleaner. Optional nit:
  WitnessOverlaps owns "traits requiring" while ModuleChecks owns "witness overlaps"; one home.
  (Left: ModuleChecks holds every rule's per-module entry; a rule keeps its own derived tables, as
  rules/lifetimes does.)
RISK: K1's reach into third-party generic code forwarding unbounded parameters where a `DataKind`
  is asked; the B232 spec question above.
