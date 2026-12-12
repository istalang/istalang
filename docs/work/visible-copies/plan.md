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

Nine phases in four waves, in the proposal's stage order: runtime holders (P1c, P2a), places (P3a,
P3b), visible copies (P4). Groundwork runs first and in parallel: the shared analyses (P1a), the
parameter words (P1b, since stage 1's hand-over rows need `mut`), and the counted runtime (P1c).
Every parallel phase has its own worktree and owns disjoint files (`contracts.md`). Every phase gets
a reviewer and QA, except P1a, which gets the reviewer only. A merge review runs at the end, since
no single fork sees every partition. I merge phases one at a time.

Development speed comes before working middle states. Ista has no users and no deployed code, so
formats are bumped freely and no compatibility is kept. A phase may leave the task branch failing
tests that a later phase fixes; it builds no scaffolding to keep them passing, and its report names
what fails and which phase fixes it. Each phase's own criteria pass. The task branch passes
`npm run verify` before `herd review merge`.

Each phase updates the spec sections and `docs/` it changes (the proposal's "Spec changes", by
rule), and `docs/reuse/` for the units it adds.

Departures from the proposal, decided by the human (2026-12-12):
- Stage 1 brings no test-build tokens, since a `clone` cause exists only from P4. Stage 1's safety
  net is the differential test of the two runtime modes.
- The parameter words' surface lands in wave 1 (P1b), and the checks against bodies land in P4.
- Summaries track types that may contain an unbounded node, a handle, a type parameter or `any`, or
  a closure, rather than every heap value. Rule 2's demands arise only for those.
- The runtime has its own native-result contract (K5): a native result counts as a part of its
  arguments unless a fresh builder made it, and a removed value is handed over.
- Releasing a value's last holder walks its children, so counts stay exact.
- A range index (`&xs[1..3]`) and an element of a generic `IndexAssignable` container have no place,
  like a user container's element. A narrowed `any` member is a place.
- The std's `Comparable.compare`, `Equatable` and `Hashable` requirements are `confined`, so
  `n->edges.sort()` needs no per-instantiation witness substitution, which is out of scope.
- The lend end check compares a primitive element by value. A shift in a container that the checker
  missed may go undetected.
- A function type's `Send` goes into the Definition (format bump), so the verifier checks the release
  timing that rule 3 sets by type.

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
checked against bodies yet (P4).
- Every form in the proposal's rule 4 parses and round-trips through the formatter. Each word stays
  an identifier anywhere else, and the VS Code grammar test passes.
- Fitting follows plain ≤ `esc` ≤ `mut esc` and plain ≤ `mut` ≤ `mut esc`, as properties over the
  type algebra.
- A lambda takes its words from the expected type, or writes them.
- A pack forwards its items' words (`logged`, `mock`).
- Changing a plain parameter is still an error. Changing a `mut` parameter is legal and is invisible
  to the caller.
- No outcome in any existing program changes.

## P1c · Counted runtime
Stage 1's runtime half (K5). Structural first: `holders/` becomes a folder, one constructor per
composite kind, and the runtime `Step` becomes a kind union. Then:
- one counted class, with lazy counts and pinned holders;
- the native-result contract, fixing `pop`'s double hold;
- literals that reach an `Array` or `Map` node are built fresh;
- in test builds, a sample of in-place `owned()` calls is audited against a walk of the node's
  referrers;
- release that walks children, so counts stay exact;
- snapshots keep the sharing of counted nodes (snapshot format bump);
- the copy-on-every-write test mode.
- Goldens and the corpus give the same results in both modes, and the extended aliasing property
  covers branches, loops, async, constants, `json.encode` and natives returning parts.
- A popped disposable is disposed exactly once.
- After a snapshot round trip, a value shared before the commit is still one node.
- Live benchmarks don't get slower.

## P2a · Last-use release
Stage 1's lowering half. A function type's `Send` goes into the Definition (format bump). Variables let go at their last use (K1's `livesUntil`), or at block end
when the checker says their type may reach a disposable. A hand-over at the last use is a move, per
the receivers in rule 3's table. `mut` and `esc` parameters are owned. The verifier covers borrowed
registers and reads after a let-go.
- The copy counter shows in-place writes at last use: `let b = a; b.push(1)` with `a` dead, a
  `reduce` accumulator, `x = g(x)`.
- `const lease = acquireLock(a); await record(lease); debit(a)` still holds the lease to block end.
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
- substitution of lambda results and effects at each call, which deletes `withProducer`.

Witness calls stay unseen code, and the std's `compare`, `==` and `hash` requirements are `confined`. Cycle findings stay relevance-filtered.
- All existing lifetimes findings are unchanged.
- Golden std summaries pin the relations the proposal's worked example states.
- `orders.map(fn(o): o.lines)` relates the result to `orders`' elements, and `rows.map(fn r: r.total)`
  is fresh.
- `Slot.take`/`receive` give a moved value, and `pending` doesn't.
- Lifetimes time on the corpus and the sweeps is reported against main.

## P2c · Quick fixes
The editor's fix seam (K9): a fix table by diagnostic code, one code-action provider, and hint marks
with related locations. Its first entries are fixes for existing diagnostics: 5009 `let` never
reassigned, and P1b's misplaced or repeated words.
- Each fix applies through the LSP and leaves the file free of that diagnostic.
- `alias-fixes.ts` goes through the same table, so there is one code-action path.

## P3a · Places at run time
Stage 2's runtime half (K6): element steps, `lend`/`endLend`, slot lookup with the missing-key
panic, lends holding their containers, one write path from the root (holds move to copies), and the
end check, which compares a primitive element by value. Definition format bump.
- Property: a write through a lend equals an in-place write, and a write the checker missed copies
  or panics at the end check, never losing data silently.
- A missing key panics with today's text.
- Nested lends (`orders[i].addLine` lending `&self.lines`) write in place.

## P3b · Places in checker and lowering
Stage 2's compiler half (K7):
- `&` to an `Array`/`Map` element or to a handle's value is a place, with no copy-in;
- rule 7's checks: overlap by path and through may-alias handles, lambdas capturing an overlapping
  place, summary-backed writes to the lent root, lends into function parameters checked at callers,
  the async ban through summaries;
- user and generic `Indexable` elements have no place.

E2e runs only after P3a merges.
- The stress examples' lend lines give their stated verdicts.
- `element-references.ista`'s `setThenPeek` sees the change.
- `swap(&a, &a)` is an error, while `swap(&points[0].x, &points[0].y)` is fine.
- A sync function passing its `&` parameter to an async call, then lent an element, is an error.
- §7.3 and §10.2 are rewritten.

## P4 · Copy demands and migration
Stage 3:
- the holder invariant and its demands (rule 2), with `clone` fixes and "unneeded" warnings;
- `mut`, `esc` and `confined` checked against bodies;
- the "never changed" and "never kept" warnings;
- `mock`'s fit check and the fakes' recorded clones;
- the checker running K1 with summary-backed facts;
- language-server marks at the `clone` and at the paying write;
- test-build tokens asserting the guarantee;
- the migration of the std, the examples, the corpus, the spec examples and the TS test literals
  (`scripts/rewrite/` reusing P2c's fixes).
- Every stress example gives its stated verdict, as tests.
- Over generated programs, no unbounded copy happens in a test build without a `clone` cause.
- `npm run verify` passes, and the checker's time on the corpus and the sweeps is reported against
  main.

## Out of scope
The proposal's "Left for later": a mutable accessor for user containers, `confined` on function
types, and skipping holds for registers proven unique. Witness substitution per instantiation.
