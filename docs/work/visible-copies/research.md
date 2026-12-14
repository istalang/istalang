---
description: digest of the planning research for proposal 25B (visible copies) — what the code is today against the proposal's claims, corrections, costs and migration scale; read before implementing or examining any visible-copies phase
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-12-12
last_updated: 2026-12-12
tags: [visible-copies, proposal-25b, research]
---

# Research digest (probed at 2721e5e7e)

Full scout reports, with their briefs: `research-raw/` (`stage1-runtime-holders.md`,
`stage2-places.md`, `summary-analysis.md`, `stage3-surface-migration.md`).

## Runtime holders (stage 1)
- Lowering already emits exact holds and let-gos for every owning register. Codegen filters them by class: `letGo` for `counted` registers only, `share` for `inPlace` ones. Merging the classes is a codegen and runtime change. The IR doesn't change.
- Release placement comes from the checker's flow IR (`rules/flow/build/builder/scopes.ts`): every variable releases at block end. No last-use or liveness analysis exists for variables. `held-reads.ts` computes last uses for temporaries only, borrows included; that is the seam to reuse.
- The verifier (`definition/validation/ownership.ts`) ignores borrowed registers. It can't tell "let go of" from "never written".
- Async frames already hold their arguments (`Execution.given`).
- Snapshots write trees and lose sharing (format 4). The value schema is shared with the Definition, so the shared-node form stays local to the snapshot.
- The Definition doesn't need a function type's `Send`. Lowering asks `checker.reachesDisposable` for release timing; the runtime counts every function value anyway.
- Lazy counts break `adopt`'s "no count ⇒ the native built it". Natives return parts of their arguments (`op_index`, `_patternItem`, `_valueAt`). The runtime needs its own native-result contract.
- Suspected existing leak: `pop` removes an element without letting go of it, then `adopt` holds it again.
- The count field must be non-enumerable: zod `strictObject` codecs reject unknown keys, and `{...node}` copies would carry it along. Every composite needs one constructor, which doesn't exist yet.
- Test infrastructure: `runtime/run/aliasing.test-kit.ts` (`aliasingProgram`) is a fast-check generator over straight-line programs, checked against a value-semantics model. It has no branches, loops, async, constants or natives returning parts.

## Places (stage 2)
- Copy-in is split in two:
  - the checker's flow builder (`rules/flow/build/places.ts`) turns an element read into an `op_index` temporary with an implicit `op_setIndex` write-back;
  - lowering (`lowering/flow/places/index.ts`, `passedArguments`) copies into a cell and writes back, for register-rooted places, handle values and narrowed `any` members. Its `native` flag is a double standard.
- Definition steps are `tuple`, `field` and `variant`. An element step bumps the format (18 → 19). The runtime `Step` doesn't fit map slots. Index and missing-key panic logic sits in `stdlib/`, which the runtime can't import.
- §7.3's checks (`checkReferencedPlaces`, codes 5307–5309) are syntactic, in `resolution/`, below `rules/`. A path-overlap predicate already exists in `constructs/statements/distinct-places.ts`.
- Not covered by the proposal: range keys, generic `IndexAssignable` containers, the end check for primitive elements, narrowed `any` member places, and a hole where a sync function passes its `&` parameter on to an async call and the async callee's writes are lost.
- Tests that change: `element-references.ista`, `invalid-element-overlap.ista`, `invalid-async-reference.ista`, `invalid-shared.ista`, `build/places.test.ts`, `flow.sweep.test.ts`, the 5307 assertions in `function-types.test.ts`.

## The lifetimes `Summary`
- Its domain is handle reach. Every pair is filtered over handles (`entry-state.ts allowedBy`), so two arrays never relate. Widening means a value-node domain, not removing a filter.
- Relevance is checked in many places: `isRelevant` at 25 sites, 8 more at the type level, plus the handle-only pair filter.
- What exists: inputs, effects, result, gives, reassigns, calls, access, unseen, conversions, `emptySummary` and `nativeSummary`. A bottom-up least fixpoint runs per SCC, lazily per module.
- Missing: *opens*, *moved from P*, host-extern summaries, a mock fit check, and callers' classification of handles they receive from a call.
- Callback substitution carries effects only; results only through the `withProducer` special case.
- Witness substitution per instantiation was built and reverted (`45610cbf`).
- `nativeSummary` relates a value result to its arguments as `aliases`: `slice` aliases its receiver.
- Today's `mayAlias` and `mayShare` mean something else than the proposal's relations of the same names.
- `type-reach.ts` is pruned by relevance.
- Cost, probed by simulation:
  - lifetimes on FormBuilder plus std goes from 571 ms to 1,852 ms or more;
  - tracked values grow 3.5–4.4×;
  - tracking only types that may contain an unbounded node, a handle, a type parameter or `any`, or a closure saves about 20%.
- Debt: `Summary`'s fields are listed by hand in 5 places; `withProducer` and the `iterate` special case should be absorbed.

## Surface and migration (stage 3)
- `clone` doesn't exist. As `fn clone<T>(value: T) -> T: value` it changes no meaning, so it can land any time.
- `&T` is a syntax type node (`ReferenceType`) and a boolean in the checker (`ParameterSlot.reference`, about 40 readers).
- Lambdas already inherit `&` from the expected slot. Function-type passing is "same or unrelated" today (`sameArity`); the ordered words are new to fitting and to the type algebra.
- Packs don't carry `&`: `packed()` flattens them with `reference: false`. Words through packs need a type-model addition. This is the riskiest surface item.
- Every parameter is a borrowed register today. A `mut` parameter is owned, with prior art in the defaulted-parameter prologue.
- No diagnostic-driven quick fix exists; the only code action is `alias-fixes.ts`. Diagnostics already keep their arguments (`argumentsOf`).
- Annotation recipe: `@Keeps` and `@Holds` (`stdlib/lifetimes/lifetimes.ista`, `rules/annotations/placements.ts`, `type-facts/externs.ts`).
- Rewrite tooling: `scripts/rewrite/`.
- Migration scale:
  - about 21 `esc` on value parameters and about 25 `esc f`;
  - fewer than 10 `clone` demands in `.ista`, plus about 8 corpus files that test copy-on-write itself;
  - about 10 natives that need words;
  - 7 `iterate` lambdas;
  - about 250 TS test snippets.
