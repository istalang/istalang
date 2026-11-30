---
description: QA of flaky-debt P4 (harness, bare variants: B215 B179 B93 B24 B121 B34), diff 670041387..67107fbcc — read before merging P4
owner: qa
status: active
applies_to: istalang
last_verified: 2026-11-30
last_updated: 2026-11-30
tags: [qa, flaky-debt, p4]
---

# P4 QA

```
VERDICT: fail (one acceptance item undone, one partly done; all behaviour verified)
```

Checked on a clean checkout of 67107fbcc (the worktree held uncommitted fixes in flight).

## VIOLATIONS

1. **Plan P4.1 / Contracts: "bench inputs built in one module the bench and an ordinary test both import, keys read from the program."**
   Not done. `src/live/form-builder.bench.ts` and `src/live/int-loop.bench.ts` still hand-spell
   their start and extern keys, only now with a `/pkg/` prefix; no ordinary test imports a bench's
   setup. Row B218 files the missing guard as "your decision", though the plan decided it.
   repro:    `grep -n "'/pkg/" src/live/form-builder.bench.ts src/live/int-loop.bench.ts; ls src/live/*bench*`
   observed: literal keys (`'/pkg/main.mix(Int)'`, `'/pkg/geo.countries(String)'`…); no shared module, no test.
   expected: inputs and keys in one kit read from `definition.starts` / the extern table, a `*.test.ts` running the precondition.

2. **Plan Contracts: the one "module examples that parse clean" selector is used by `formattableInputs`.**
   `src/formatter/format.test-kit.ts` `formattableInputs` keeps its own `parseText(text).diagnostics.length === 0` filter over corpus files and every spec example form. The rule "parses clean" has two homes.
   repro:    `sed -n 30,37p src/formatter/format.test-kit.ts`
   observed: own filter; `cleanModuleExamples` unused there.
   expected: both derive from one `parsesClean`.
   (The formatter's set is wider than modules, so the sets may differ; the filter should still be shared.)

3. **Plan P4.2 "B34 in binder and checker".** Only the binder changed. `Bindings.candidatesOf` still answers `variants.named` (every program variant), while `visibleAt` answers `namedIn`. Behaviour is right today (the corpus-isolation sweep and my tests pass), because the checker's callers filter by expected enums; but "which variants a bare name here may be" has two answers. Same point as p4-review.md item 4.

## Verified, per item

- **B34 (§5.3).** Red-first confirmed: with `VariantIndex.namedIn` unfiltered, `resolution.test.ts` "a bare name is a variant only of an enum its own program loads…" and `test/corpus-isolation.sweep.test.ts` › `unions/invalid-matching.ista` go red (the original B34 spill); both green on HEAD. 360 corpus programs inside the whole-corpus project report exactly what they state.
- **B179.** Mutation: made `checkProgram` retain every checker in a global array → "lets go of revisions…" red (`expected false to be true`). Green on HEAD.
- **B215.** Mutation: `_find` (strings natives) scanned the whole text per call → `split` (65), `replaceAll` (68), `lastIndexOf` (92) red against the bound 30. Green on HEAD. Note: the bound went 15 → 30 (quadratic would be 100); linear measures ~12.
- **B24 = B121.** `parse.bench.ts`, `int-loop.bench.ts`, `form-builder.bench.ts` all pass (`vitest bench --run`). `check.test.ts`, `parse.test.ts`, flow sweep, `format.test.ts` green with the shared selector; the four stale `uncheckedExamples` entries are gone.
- **B93.** Closed as obsolete: row removed (no code change owed).
- **Tracker.** B24, B34, B93, B121, B179, B215 removed; B218, B219 added.

## E2E TESTS ADDED

`src/compiler/variant-scope.test.ts` (6 tests, quick tier): a bare variant is taken where the enum is expected when the program loads it directly or through an import of an import, with no import of the enum's name; and a module reports in a project (with an unrelated enum module beside it) exactly what it reports alone, for a bare value, a pattern and an argument. Verified red with the B34 filter removed (3 of 6), green on HEAD.

## UNCOVERED

- `rename.sweep.ts` ("keeps every diagnostic…", B34's original site): `rename-1.sweep.test.ts` timed out in its `beforeAll` (427 s) under machine load, so not observed. The corpus-isolation sweep covers the same cause.
- Full `npm run verify` not run (QA scope: targeted files only, heavily loaded machine).
- Whether B215's bound should stay 30 is a judgement; the mutation proves a 100× quadratic is caught.
