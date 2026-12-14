---
description: plan for proposal 25B (visible copies) — process, phases and acceptance criteria; read before forking, examining or amending a visible-copies phase
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-12-12
last_updated: 2026-12-12
tags: [plan, visible-copies, proposal-25b, copy-on-write, clone, references, lifetimes]
---

# Plan: visible copies

Spec: `docs/proposals/25b-visible-copies.md`. Shared surfaces and file ownership: `contracts.md`.
Research: `research.md`, with the full reports in `research-raw/`.

## Process

Twelve phases in four waves, in the proposal's stage order: runtime holders (P1c, P2a), places
(P3a, P3b), visible copies (P3c, P4a, P4b). Groundwork runs first and in parallel: the shared
analyses (P1a), the parameter words (P1b, since stage 1's hand-over rows need `mut`), and the
counted runtime (P1c). The word checks (P3c) need only the words and summaries, so they run beside
places. Every parallel phase has its own worktree and owns disjoint files (`contracts.md`). Every
phase gets a reviewer and QA, except P1a, which gets the reviewer only. A merge review runs at the
end, since no single fork sees every partition. I merge phases one at a time, and I run the
generated-programs guarantee property after P4a and P4b merge.

Development speed comes before working middle states. Ista has no users and no deployed code, so
formats are bumped freely and no compatibility is kept. A phase may leave the task branch failing
tests that a later phase fixes; it builds no scaffolding to keep them passing, and its report names
what fails and which phase fixes it. Each phase's own criteria pass. The task branch passes
`npm run verify` before `herd review merge`. P3b and P3c both edit corpus files and TS test literals
in parallel; their briefs say so, and I merge P3b first.

Each phase updates the spec sections and `docs/` it changes (the proposal's "Spec changes", by
rule): `architecture.md` for each new home (and `dependency-layers.mjs`), `definition.md`,
`runtime.md`, `codegen.md`, and `docs/reuse/` for the units it adds.

**Oracle.** `S<n>` is the n-th line of the proposal's stress examples. Each phase owns, as tests,
the lines its mechanism decides: P1c S21; P2a S20; P3b S11, S12, S15; P3c S14, S25 and S23's
warning; P4a the rest, S22 included, since it needs P2d and P3b.

Departures from the proposal, decided by the human on 2026-12-12 (the last two after the plan review, which found the defaults he'd accepted unsound):
- Stage 1 brings no test-build tokens, since a `clone` cause exists only from P4a. Stage 1's safety
  net is the differential test of the two runtime modes.
- The parameter words' surface lands in wave 1 (P1b), and the checks against bodies land in P3c.
- Summaries track types that may contain an unbounded node, a handle (futures, slots and any
  `@Holds` extern included), a type parameter or `any`, or a closure, rather than every heap value.
  Rule 2's demands arise only for a subset of those.
- The runtime has its own native-result contract (K5): a native result counts as a part of its
  arguments unless a K5 constructor made it fresh, and a `@Takes` native hands over what it removed.
- Releasing a value's last holder walks the children whose type may hold a counted node, so counts
  stay exact.
- A range index (`&xs[1..3]`) and an element of a generic `IndexAssignable` container have no place,
  like a user container's element. A narrowed `any` member is a place.
- A function type's `Send` goes into the Definition (format bump), so the verifier checks the release
  timing that rule 3 sets by type.
- Witness calls are substituted per instantiation, as rule 5 says, by P2b's one substitution rule
  (P2d): a requirement called on a type parameter is an implicit function input. This replaces the
  `confined`-requirements default, which left S22 an error, since `confined` allows writes through
  parameters.
- The lend end check compares the slot's container node with the one the lend last wrote into. Any
  write the checker missed copies a held container, so this catches it for primitive elements too,
  with one mechanism. It replaces the by-value default, which missed shifts silently.
- Test builds count `clone` credits per node (at most holders − 1, rule 2) instead of a token per
  hold: a copy without a credit fails, with the same verdicts and no per-hold bookkeeping (P4b).

## P1a · Analysis groundwork
Structural. The held reads, `usesOf` and last uses get one home beside the flow IR (K1). Path
overlap gets one predicate (K2). The four relations go in one module, `Summary`'s fields in one
table, and tracking gets a seam apart from cycle reporting (K3).
- Every existing test passes unchanged; no diagnostic, Definition or golden changes.
- Lowering and the lifetimes analysis share K1's code, with no second last-use or overlap computation.
- The relation tests cover both directions of a wrapper and a sibling, and type parameters as wildcards.
- `definition.md`'s held-read text matches the code.

## P1b · Parameter words and clone
Additive surface (K4): `mut`, `esc` and `confined` through parser, formatter, binder, function types,
fitting, packs, lambdas, hover and completion. `mut` parameters are changeable. A captured `mut`
parameter is a cell. `drop` applies to `mut` and `esc` parameters. `clone` is identity.
`@UnboundedSize` and `@Takes` are declared, and `Array`/`Map` carry `@UnboundedSize`. No words are
checked against bodies yet (P3c).
- Every form in the proposal's rule 4 parses and round-trips through the formatter. Each word stays
  an identifier anywhere else, and the VS Code grammar test passes.
- Fitting follows plain ≤ `esc` ≤ `mut esc` and plain ≤ `mut` ≤ `mut esc`, as properties over the
  type algebra.
- A lambda takes its words from the expected type, or writes them.
- A pack forwards its items' words (`logged`, `mock`).
- Changing a plain parameter is still an error. Changing a `mut` parameter is legal and is invisible
  to the caller.

## P1c · Counted runtime
Stage 1's runtime half (K5). Structural first: `holders/` becomes a folder, one constructor per
composite kind, and the runtime `Step` becomes a kind union. Then:
- one counted class, with lazy counts and pinned holders;
- the native-result contract, `@Takes` read from the extern facts (stubbed until P1b merges);
- literals that reach an `Array` or `Map` node are built fresh;
- in test builds, a sample of in-place `owned()` calls is audited against a walk of the node's
  referrers;
- exact release;
- snapshots keep the sharing of counted nodes (snapshot format bump);
- the copy-on-every-write test mode.

Criteria:
- Goldens and the corpus give the same results in both modes, and the extended aliasing property
  covers branches, loops, async, constants, `json.encode` and natives returning parts.
- A popped disposable is disposed exactly once.
- After a snapshot round trip, a value shared before the commit is still one node.
- S21.
- Live benchmarks don't get slower, and new ones cover releasing large arrays of composites and
  natives returning them.

## P2a · Last-use release
Stage 1's lowering half. A function type's `Send` goes into the Definition (format bump). Variables
let go at their last use (K1's `lifeEndsOf`), or at block end when their type may reach a disposable.
A hand-over at the last use is a move, per the receivers in rule 3's table. `mut` and `esc`
parameters are owned. The verifier covers borrowed registers and reads after a let-go.
- The copy counter shows in-place writes at last use: `let b = a; b.push(1)` with `a` dead, a
  `reduce` accumulator, `x = g(x)`.
- S20.
- New verifier mutants are refused: a read after a let-go on one path, a borrow outliving its
  source, and a variable whose type's `Send` says it may reach a disposable let go before its
  block's end.
- Stage 1 exit: the corpus, goldens and generated programs give identical results in both runtime
  modes.

## P2b · Widened summaries
Rule 5 over every tracked heap value (K8):
- the value-node domain behind `tracked`;
- *opens*, typed and ambient writes, *moved from P*, and callers' classification of handles a call
  returns;
- host externs' fixed summary;
- `@UnboundedSize` fresh tops and `@Takes`;
- one substitution rule for function inputs (lambda results, effects and openings at each call),
  which deletes `withProducer`.

Cycle findings stay relevance-filtered.
- All existing lifetimes findings are unchanged.
- Golden std summaries pin the relations the proposal's worked example states.
- `orders.map(fn(o): o.lines)` relates the result to `orders`' elements, and `rows.map(fn r: r.total)`
  is fresh.
- `Slot.take`/`receive` give a moved value, and `pending` doesn't.
- Lifetimes time on the corpus and the sweeps is reported against main.

## P2d · Witness substitution
A requirement called on a type parameter is an implicit function input, and P2b's substitution rule
closes it per instantiation with the witness's summary: its result relations, writes and openings,
and how they change the rest of the body. That is the part the reverted attempt missed (`45610cbf`,
`docs/work/done/static-lifetimes/design.md` §5.4).
- `n->edges.sort()` over a `compare` that only reads has a call summary writing through `self`
  only. One whose `compare` writes through its arguments has a summary writing `Node` state.
- A witness returning a part of its argument relates the generic call's result to that argument,
  and a witness returning a fresh value doesn't.
- All existing lifetimes findings are unchanged.

## P2c · Quick fixes
The editor's fix seam (K9): a fix table by diagnostic code, one code-action provider, and hint marks
with related locations. Its first entries are fixes for existing diagnostics: 5009 `let` never
reassigned, and P1b's misplaced or repeated words.
- Each fix applies through the LSP and leaves the file free of that diagnostic.
- `alias-fixes.ts` goes through the same table, so there is one code-action path.

## P3a · Places at run time
Stage 2's runtime half (K6): element steps, `lend`/`endLend` with the lifecycle K6 states, slot
lookup with the missing-key panic, lends holding their containers, one write path from the root
(holds move to copies), and the container-identity end check. Definition format bump.
- Property: a write through a lend equals an in-place write. A write the checker missed, to an
  element of any type (shift, removal, reassignment), copies or panics at the end check, never
  losing data silently.
- A missing key panics with today's text.
- Nested lends (`orders[i].addLine` lending `&self.lines`) write in place.
- A panic inside a lent call releases the lend's holds.

## P3b · Places in checker and lowering
Stage 2's compiler half (K7):
- `&` to an `Array`/`Map` element or to a handle's value is a place, with no copy-in;
- `lifeEndsOf` covers lends;
- rule 7's checks: overlap by path and through may-alias handles, lambdas capturing an overlapping
  place, summary-backed writes to the lent root, lends into function parameters checked at callers,
  the async ban through summaries;
- user and generic `Indexable` elements, and range indexes, have no place.

E2e runs only after P3a merges.
- S11, S12, S15.
- `element-references.ista`'s `setThenPeek` sees the change.
- `f(&m[k], g())` lends after `g` runs and sees its write.
- `swap(&a, &a)` is an error, while `swap(&points[0].x, &points[0].y)` is fine.
- A sync function passing its `&` parameter to an async call, then lent an element, is an error.
- §7.3, with the evaluation order, and §10.2 are rewritten.

## P3c · Words checked against bodies
Rule 4 checked:
- `mut`, `esc` and `confined` against bodies, with a plain parameter kept offering `esc` or `clone`;
- the "never changed" and "never kept" warnings;
- natives' word claims;
- quick fixes for its errors and warnings (`esc`, `clone`, dropping a word), as K9 entries;
- `mock`'s fit check, and the fakes' recorded clones;
- migration of the words across the std, the examples, the corpus, the spec examples and the TS test
  literals.
- S14, S25, and S23's warning.
- Each word's error and warning fires on its smallest case and is silent on the proposal's worked
  example.
- `mock(time.at, clock.at)` and a `FakeQueue`'s `send` fit. A replacement opening an argument the
  target doesn't is an error.

## P4a · Copy demands
Rule 2:
- the holder invariant and its demands, with `clone` fixes and "unneeded" warnings;
- the checker reading the flow fact-free, as lowering does (K1), with summaries only for what calls
  keep or give, so demands agree with where lowering lets go;
- language-server marks at the `clone` and at the paying write;
- the `clone` migration of the std (`iterate` lambdas included), the examples, the corpus, the spec
  examples and the TS test literals, with `scripts/rewrite/` reusing P2c's fixes.
- Every stress line P4a owns gives its stated verdict.
- Each demand's quick fix removes its error.
- `npm run verify` passes. The checker's time on the corpus and the sweeps is reported against main.

## P4b · Test-build tokens
Rule 3's test builds: each hold carries a token and its cause, and a child of a copied node takes
its cause. `clone` holds with a `clone` cause. `owned()` fails when it copies an unbounded node with
more than one live holder not made by `clone`.
- A hand-written copy without a `clone` cause fails in a test build. The same copy with one passes.
- A native returning a cached array is caught.
- Production builds carry no tokens.

## P4c · Disposal code in copy demands
Rule 2 over code a disposal runs (split from P4a): a release or replacement of a value whose type
reaches a disposable runs unseen code that may open state, at an operation or at function exit;
transients count as state across recursive calls.
- The `aliasing.test.ista` cases whose disposal writes a shared value are checker errors, with a
  `clone` fix, or pass; none panics in a test build.
- Every over-rejection the rule adds in the tests, corpus and FormBuilder is judged: genuine ones
  get `clone`, spurious ones narrow the rule.
- `npm run verify` passes.

## P4d · Holder provenance and per-part results
P4a's own debts:
- a body's own write of a part of an input links the part, not its node-less whole;
- a call writing into a handle's state the caller holds a read of opens that state;
- summaries relate each part of a result to the inputs (a result path in `ResultRelation`), so S1
  gives its stated verdict.
- S1 is fine; every stress line keeps its verdict.
- `npm run verify` passes.

## P4e · Holder provenance in the nodes grain
P4a's narrowing of "may hold" in `rules/copies/` (trusted cursors, futures and handles, made-here,
read-out-of, clone partners, kept-alike, copied-out-of) moves into the `nodes` grain: its reach state
carries each node's origin, and unseen code's widening by type skips nodes made here that never
escaped. Split from P4d (sizing in reports/p4d.md); after p2b's reopen, which changes unseen code.
- `CopyOpening.holders` arrive trusted; `rules/copies/` keeps no second test of who holds a node.
- Every copies, lifetimes and stress-line test keeps its verdict (S3's `o` made here; a parameter
  `o` is a second holder at each push); new demands in std, corpus or FormBuilder only where a
  narrowing hid a genuine one, each answered by a `clone` or a dropped `esc`.
- `npm run verify` passes.

## P5 · Missed copies and dead clones
The clone audit after the merge (tracker B265, P72): two real copies the checker never demands, and
20 added `clone`s nothing demands. Soundness first, then the deletions against the fixed checker.
- B265: `aliasing.test.ista`'s deferred `onExit` writing a captured `let` at block end, and
  `lend-copies.ista`'s `bump(&state->cart.orders[0].id)` over `State{cart: cart, …}`, each give a
  copy demand; with the source's `clone`s removed, a test build no longer panics unflagged.
- P72: the 20 undemanded `clone`s are gone (std `inbox`, `prelude`, `testing`; FormBuilder
  `forms/model`; suites `waits`), with no new demand and every test green, except those the fixed
  checker now demands (listed in the report); no clone this phase adds is undemanded; `testing` 336
  gets a test or goes.
- `npm run verify` passes.

## P6 · Std checked by the copy rules
Tracker B266. `std-modules.test.ts` already checks std through `checkProgram`, so a needed std
`clone` removed fails a test; only an undemanded one goes unseen (P74). A one-off audit closes it.
- Each std `clone` whose removal gives no demand is deleted with `test:std` green, listed in the
  report; B266 is closed on the tracker as covered (its CLI double-prelude note filed low).

## P7a · Catches and clears cover only live owners
js-minify's research (its `research/ir-level.md` §1, §4): catch lists and post-move `= undefined`
clears name every counted register. A register enters a function's catch only if it may own a value
at an instruction that may throw; a clear is emitted only where the register is read afterwards
(a catch included). "May throw" is a field of the existing `effectOf` table, not a second table.
`emptyBefore` moves to `src/definition/analysis/empty-registers.ts` (a new layer in
`dependency-layers.mjs`) as a structural first commit; js-minify replans on main after this task.
- Supplier and order release modules shrink by the measured ~12% of release code, give or take 2%.
- A test throws from every may-throw instruction kind with an owned value live, and the run's
  holder counts are exact afterwards (no leak); verify passes.

## P7b · Constructions born held
Compiled code holds every node a builder makes at count 0 (`hold()` after each of ~2,000 sites).
Builders called from compiled code make nodes already held; constants' `pin` and natives' `adopt`
keep their paths.
- No `hold()` follows a construction in the emitted code; supplier release shrinks ~3%; holder
  counts stay exact (count-audit and copy-guarantee tests pass).

## P7c · Cheap copy precision, generic `T` measured
Tracker P73's small fixes:
- `mayDispose` judges a variable by value, following copies, as it does a temporary;
- `spawn`, `isolate` and `runtime.call` hand their sent values over (they cross as a copy, §17).

Moves out of state and `dispose(self)` reads were dropped: unsound while state may hold one node
twice (tracker P75).

Each frees the clones the estimate names (`functions` 120, 159; `context-call-copies` 44, `aliasing` 62), with a test, and no copy-guarantee test turns red.
Measured, not built: what a generic `T`'s `clone` (`prelude` 111, 181; `testing` 364 at f136dc771; P6 deleted `prelude` 74 and `testing` 368)
costs at run time per instantiation; the report gives the numbers and a recommendation.

## P8 · Release forms and lint after P7
Found on main by js-minify: FormBuilder's release-built forms throw at a closure entry's prologue
(`D[cl.dictionary]` undefined), and biome flags `panicking-kinds.test.ts`
(`useArraySortCompare`); a worktree's symlinked node_modules hid it from the final verify.
- `examples/FormBuilder/src/sample.test.ts` passes on release-built forms, with a regression test
  in the toolchain that fails without the fix; `npm run lint` is clean in the main checkout.

The forms criterion closed by attribution, nothing to fix here: base 1dc605941's release build
(Definition hash 034a2a5f) passes 3/3 on the main checkout; the failing build (fe5be1b6) was
js-minify's.

## Out of scope
The proposal's "Left for later": a mutable accessor for user containers, `confined` on function
types, and skipping holds for registers proven unique.
