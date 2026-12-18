---
status: done
---
PHASE p2j — done
SHIPPED:
- U0, 9ebbf6aee: `isTestModule` is a checker input (`ProgramInputs.isTestModule`, over
  `compiler/program/modules.ts`); `isTestModulePath` keeps only its path readers.
- U5 · B804, 6ff8dc85a: `isTestHandle` (mock-fits.ts) reads the input, so a mock writes a handle a
  module loaded as a test declares, whatever its id. `invalid-mock-own-handles.test.ista` became the
  suite `mock-own-handles.test.ista`; QA's `mock-fits.test.ts` pins an id without `.test.ista`.
  Tracker row deleted.
- U1 · D5, D32, c1ff4a888: `a!` is a call of the prelude's private `_unwrap`, overloaded on `T?`
  and `Result<T, E: Stringable>` (both type arguments default to `Never`, so `!` on a `Never` stops
  as every operation on it does). `Error` is `Stringable`, written as its message. One carrier
  reader for `?` and `!` (`constructs/expressions/control/carriers.ts`); `?` takes its value from it,
  and `optionalOperand` split into `reportRedundant` and `testsForNone`, each one home.
  `!` reports: 5438 (new) on a `Result` whose error isn't `Stringable`, naming `match`, alone;
  5436 on an optional holding a `Result`, as `?` (lead); 5406 on a value neither; 5411 worded for
  its carrier, not in test modules (D31) nor std modules (D31 extended, lead). A refused `!` is of
  the error type: `Desugar.checked` returns whether it refused, `reported` folded in. The core is
  checked in a scope of its own (`Desugar.settles`), since a call joined to an outer scope is
  recorded only when that scope completes (`assertEq(x!, …)` read no overload before).
- U2 · Q141: folded into U1; with the core a call, the sugar's `checked` alone decides every report
  of `!`.
- U3: a function private to the prelude, or one it nests, is `untraced` in the Definition
  (lowering's `entryHeader`/`nestedHeader`, through `ownerInstance`); `lineFrameOf` shows no frame of
  it, so a panic of `!` stands at the `!`. Definition format 24. QA's `src/cli/commands/test.test.ts`
  case pins both overloads' traces.
- U4: decimal/strings/time "value or panic" copies, `assertOk` (std, §18, §19.2, reuse) and the ch17
  `unwrap`s and every conformance and std test use `!`. Spec §10.4, §12, §18, §19.2; codegen.md;
  reuse (stdlib-and-natives, modules-and-names).
- 7a5c50430: `candidates.ts` formatted (unformatted on the task branch, failing `biome ci`).
DEVIATED:
- U2 is not a separate refactor: the `??` core it would have read is gone in U1 (above).
- `!` on `Result<T, E>?` is refused (5436) as `?` refuses it, not given the optional's value (lead).
- U3 is the general rule (every prelude-private function and what it nests), not `_unwrap` alone
  (lead): the async machinery's frames (`_waiting`, `_serve`, `_caseInto`, `_cursor`…) are hidden too.
- D31 extended to std modules (lead): std must check with no diagnostic, and no warning is silenced.
- U1's refactor (carriers, `checked` returning a refusal) is in the feature commit: alone it didn't
  compile.
- architecture.md lists no checker inputs, so U0 added no line there.
PLAN IMPACT:
- p2h: traces build on `untraced` (Seams row, lead); the Definition is at format 24.
- p2b: the debt below.
DEFERRED: none
DEBT FILED: debts.md → p2b (p2j QA): an argument of `Result<Int, Never>` makes overload resolution
  take the `T?` overload over a `Result<T, E>` one (user overloads alike, repro without `!`), so `!`
  on it is refused 5438 "Never isn't Stringable".
QA (mevase, r49), first: VERDICT: fail
  VIOLATIONS
  1. Plan § P2j acceptance — "no std or conformance file keeps a hand-rolled unwrap-or-panic" vs two
     files that still do: zone-ids.test.ista:8-10, json-numbers.test.ista:24-26.
  2. design U1 — "a non-Stringable E is refused naming match" vs a Never error being refused, though
     Never fits a Stringable bound elsewhere: `fn f(r: Result<Int, Never>) -> Int: r!` gives 5438.
     Severity is low.
  I also probed about 20 other shapes (generic E, E: Stringable, Error, String | Int and
  String | Error unions, nested r!!, an alias, a shadowed _unwrap, an Int??, a
  Result<Int?, String>, Never). They all behave as the design says.
  E2E TESTS ADDED: mock-fits.test.ts (B804, an id without .test.ista; fails against the old
  mock-fits.ts); src/cli/commands/test.test.ts (a panic from ! on an Err and on none traces from the
  ! site, no _unwrap frame; fails without `entry.untraced === true` in lineFrameOf).
  UNCOVERED: Definition format 24 only indirectly; hand-rolled unwraps outside std and conformance
  (examples/bpms-app/bpms/inbox.ista:59, TS-embedded Ista in decimal-oracle, math-oracle,
  json-literals, linearity.sweep tests), for the lead to decide.
  ROOT CAUSES: the cleanup hand-picked files instead of searching the pattern; the Stringable test
  reads the chosen overload, so a type fitting both, like Never, reads as not Stringable.
QA, recheck (b005fe63f): approve. QA, recheck (8d1bbd5ec): approve ("mevase (r49) recorded approve on p2j.")
REVIEW (honazo, r48), first: VERDICT: changes required
  Must fix 1 (step back / one meaning per predicate): `untraced` decided by name privacy while its
  docs say "a function private to the prelude that a construct calls"; it marks every `_` prelude
  function (async machinery, p2h's area) and isn't carried into nested entries.
  Must fix 2: acceptance not met, zone-ids and json-numbers hand-rolled unwraps.
  Must fix 3: U3 has no test.
  Must fix 4: carriers.ts: `optional`'s `value` unread, `?` computes the inner type twice.
  Correctness question: `takesResult` reads the chosen overload off its written parameter type; say
  why in the banner if no declaration identity serves.
  ROOT CAUSES: a proxy used as the predicate; the acceptance sweep not run as written.
REVIEW, recheck (b005fe63f): APPROVE. (1) untraced: the general rule stated in design, codegen.md,
  the traces.ts banner and functions.ts, carried into nested entries, lead-decided: resolved.
  (2) resolved. (3) the cli test pins `!` traces for both overloads: resolved. (4) resolved.
  takesResult: its why is in the banner now: fine. Nit (clean-dev:dry): nestedHeader hand-rolls the
  owner's declaration; use `ownerInstance(owner)?.declaration`. (Taken, 8d1bbd5ec.)
REVIEW, recheck (8d1bbd5ec): APPROVE. The nit is fixed: nestedHeader now reads the owner through
  ownerInstance, which also covers a defaults owner. Nothing open on my side.
VERIFIED: tsc; biome on every changed file; knip; citations; `ista test src/stdlib` (354 passed,
  2 failing as marked); quick vitest over test/conformance, src/compiler/checker, src/codegen,
  src/runtime, src/definition, src/stdlib, src/cli (6086 passed, 1 skipped). Not run: the slow tier
  (goldens, sweeps), for the lead's verify.
RISK: hiding the async machinery's frames changes what traces show for select/await panics
  (none of the quick tests moved); the Never overload choice above.

REOPEN (release verify): combinations `unwrapped` composed `!` over a `Result` case inside an optional (5436 since p2j): its `fits` now leaves `Result` cases out as optional ones. Four ch17 whole programs (`context-call-copies`, `outcome-after-cleanup`, `-defer`, `-constant-disposal`) warned 5411 unmarked once `!` replaced their `unwrap` helpers: marked; every whole program of the tree now fits its markers. Debt filed (lead): a chapter's runner never fits a whole program's markers. Sweeps: combinations-1 + corpus-isolation 2390 passed; slice-1 contexts #12 12 passed.
