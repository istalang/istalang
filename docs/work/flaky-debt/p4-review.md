---
description: phase review of flaky-debt P4 (harness, bare variants: B215 B179 B93 B24 B121 B34), diff 670041387..67107fbcc — read before fixing P4 or merging it
owner: reviewer
status: active
applies_to: istalang
last_verified: 2026-11-30
last_updated: 2026-11-30
tags: [review, flaky-debt, p4, harness, binder]
---

# P4 phase review

This is a second opinion, not an instruction. Check each point yourself and make your own call.

```
REVIEW: phase P4 (P4.1 harness, P4.2 B34)
VERDICT: changes required
```

## QUALITY: must fix

1. **The plan is a contract (B.2), DRY.** The bench part of P4.1 isn't done. The acceptance says the bench
   inputs are built in one module that the bench and an ordinary test both import, with keys read from
   the program. The diff only rewrites the hand-spelled keys with a `/pkg/` prefix:
   `src/live/form-builder.bench.ts:30,47-62` and `src/live/int-loop.bench.ts:43`. No ordinary test
   imports a bench's setup. Instead, new row B218 sends the plan's own decision back as "your decision
   on the guard".
   *Cost if unfixed:* the keys go stale again on the next key-spelling change, unseen. That is the
   failure B24/B121 recorded, and B218 now records it a third time. The fix is cheap: move each bench's
   input, start key and host-extern keys (read from `definition.starts` and the extern table, not
   spelled) into a `*.test-kit.ts`, and add one `*.test.ts` that checks its precondition. B218 then
   closes instead of being filed.

2. **DRY / no double standards (selector contract).** `formattableInputs`
   (`src/formatter/format.test-kit.ts:33-36`) still has its own "parses clean" filter:
   `parseText(text).diagnostics.length === 0` over every example. The contract names
   `formattableInputs` as a consumer of the one selector. The formatter takes examples of every form,
   not only modules, so the sets may legitimately differ. Even so, the rule "parses clean" should have
   one home: export `parsesClean(text)` (or a `cleanExamples` set) beside `cleanModuleExamples`, and
   derive both from it.
   *Cost if unfixed:* two selectors can drift, which is how B24/B121 happened.

3. **No import side effects (AGENTS.md); cohesion.** `cleanModuleExamples` is an eager top-level
   const in `src/compiler/parser/parse.test-kit.ts:59`. That kit has about 78 importers: every parser,
   formatter and tree test that only wants `parseAs`, `tokenSoup` or `parseText`. Each of them now
   loads all of `docs/spec/` and parses every module example when it loads. Only 4 consumers need the
   selector. Put it in its own kit (for example `src/compiler/parser/spec-examples.test-kit.ts`, with
   the `parsesClean` from item 2), or make it a memoized function.
   *Cost if unfixed:* every quick-suite file that imports the kit pays for it, and the hidden coupling
   pulls the spec corpus into unrelated test files.

4. **One meaning, one answer; local reasoning (the plan's "B34 in binder and checker").** The diff
   moves only the binder to the new rule. `Bindings.candidatesOf` (`src/compiler/binder/link/index.ts:79`,
   `variants.named`) still returns every program variant named so. This contradicts
   `visibleAt`/`isVariant`, which now answer with `namedIn`. The checker happens to be correct anyway,
   because its two consumers (`program-inputs.ts` `variantNamed`, `variantsQualifiableIn`) filter by
   expected or top-level-visible enums, and those can only come from loaded modules. That correctness
   lives two layers away. A `VariantsEntity` is made in one module, so the module could travel with it,
   or `candidatesOf` could filter through `namedIn`. Then "which variants a bare name here may be" has
   one answer, and `entities/types.ts:79` ("may be any variant so named") is true again. If you decided
   the checker needs no change, say so in the TSDoc. *(Question rather than defect if that was
   deliberate.)*

## QUALITY: filed as debt

Rows are proposed here, not written to `tracker.md`, because concurrent partitions would collide on
IDs. The tech-lead assigns them at merge.

1. `VariantIndex.namesIn` (`variant-index.ts:83`) filters every program variant name on each
   `visibleAt` call, and `visibleAt` serves completion at every keystroke. Memoize it per module next to
   `#loadedWith` (derive, memo keyed by immutable input). Small, so it may also be fixed now.
2. `modulesLoadedWith` (`program/modules.ts:35`) restates `buildProgram`'s load closure (roots plus
   roles, following imports) as reachability over `directiveTargets`. That is defensible, since
   `buildProgram` loads lazily through loaders. It's still a second home for "what a program loads".
   Note it in `architecture.md`'s program section, or add a property: a program of `m` alone has
   exactly `modulesLoadedWith(project, m)`.

## CORRECTNESS

1. `test/corpus-isolation.sweep.test.ts` compares errors only (`errorsAsStated`), so a warning that
   leaks across modules (5009 and similar) passes. The plan says "reports in the project what it
   reports alone". Comparing whole diagnostic lists (code, span, severity) against `diagnosedAt` alone
   would cover that at the same cost, if that's the intended property.
2. Nit: `src/compiler/parser/parse.bench.ts:5` is 118 columns, past the 100 width.

B179 (`collectWhile` with `FinalizationRegistry`) and B215 (CPU time, best of 5, sizes taking turns,
bound 30 against quadratic's ~100) are sound and hold no structural issues. B93's closure and
B24 = B121 in the tracker match the plan. I didn't re-run the mutations, which are QA's job.

## Root causes behind these items

- **Ad hoc selection of the spec corpus per consumer.** Each test chose "which examples" its own way
  (`!elided`, `form === 'module'`, parse-clean), so one changed example broke one consumer silently
  (B24/B121). P4 moved four consumers onto one selector. The same mindset survives in
  `formattableInputs` (item 2) and, out of scope, in `scan.test.ts` and `test/golden/subjects.ts`.
  Selection belongs with the corpus, derived from one predicate.
- **Code outside `verify` has no owner.** The benches' preconditions rotted because nothing runs them
  (B218). The plan already chose the remedy: setup in a module that an ordinary test imports.
  Deferring it keeps the root cause.
- **A project-wide index answering a module-scoped question (B34).** §5.3 says the expected type
  decides a bare variant, and an expected type can only name a loaded enum. The linker's global
  by-name index let a module's meaning depend on unrelated project files. `namedIn` fixes the binder.
  Item 4 is the remainder: the same global index is still exposed through `candidatesOf`.

## ARCHITECTURE DOC

Still accurate for the binder. If item 4 or debt 2 is resolved by documenting the "loaded with"
scope, add one line on bare-variant scope (a module's loaded closure) to the binder/program section.

## Re-check at a5bc35e95

VERDICT: **approve with debt**

- Must-fix 1 is resolved. `bench-programs.test-kit.ts` and `bench-programs.test.ts` run each bench's
  program once, and B218 is closed. Keys stay spelled as a host spells them (§17.3), and the test now
  catches a change: accepted.
- Must-fix 2 and 3 are resolved. `parsesClean` is the one predicate, and `cleanModuleExamples` lives in
  its own kit, so `parse.test-kit` no longer loads the spec.
- Must-fix 4 is resolved as a stated decision: `candidatesOf` stays program-wide, and its TSDoc says
  why. The `modulesLoadedWith` property in `program.test.ts` closes debt 2, and `namesIn` is memoized.
- Correctness 1 (isolation compares errors only) is accepted with its reason.

Nits, no row needed:
- `bench-programs.test-kit.ts` compiles both programs when it loads, so `int-loop.bench.ts` also pays
  for FormBuilder's compile. Making each a memoized function would separate them. Cheap and optional.
- The `Bindings.candidatesOf` TSDoc's first sentence doesn't parse ("Every variant of the program
  named as a bare name is, which…"). Suggested: "Every variant in the program with the bare name's
  spelling; the expected type picks one (§5.3)."
- New comment lines past 100 columns: `bench-programs.test-kit.ts:6`, `entities/types.ts:79`,
  `clean-examples.test-kit.ts:3`.
