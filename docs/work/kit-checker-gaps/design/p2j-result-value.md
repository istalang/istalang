---
description: kit-checker-gaps design, Taking a Result's value (P2j, `checker/constructs`, prelude, checker inputs, §10.4, §12, §18) — read when building or examining that phase
status: active
last_updated: 2026-12-18
---
# Taking a Result's value (P2j, `checker/constructs`, prelude, checker inputs, §10.4, §12, §18)

- **U0 (refactor) · the `isTestModule` input.** The checker gains one input `isTestModule: (module)
  => boolean` over `compiler/program/modules.ts` `isTestModule` (`wiring/program/program-inputs.ts`);
  D31 and U5 read it. `isTestModulePath` keeps only its path readers (`project/file-loader.ts`, the
  program test-kit). `architecture.md`'s checker-inputs seam lists it.
- **U1 · D5, D32 (`!` is one prelude function).** `a!` desugars, type-blind, to one call of the
  prelude's private `_unwrap`, overloaded on `T?` and on `Result<T, E: Stringable>`. The optional
  overload gives the value or panics "Force-unwrapped none."; the `Result` one gives the `Ok` value
  or panics with the error's `toString` (D32); `Error` is `Stringable`, written as its message. The
  operand's carrier is read once for `?` and `!` (`constructs/expressions/control/carriers.ts`
  `carrierOf`: a `Result`, else an optional, an optional holding a `Result` ambiguous, else none).
  The core is checked in a scope of its own (`Desugar.settles`), as `?` settles its operand, since
  a call joined to an outer scope is recorded only once that scope completes. The sugar's
  `checked` reads the carrier and, for a `Result`, the overload its call chose: a
  `Result` that got the optional overload, which an `E` not `Stringable` gets by implicit wrap, is
  refused with 5438 naming `match` (D32); an ambiguous carrier is refused with 5436 as `?` refuses
  it (lead, 2026-12-17: one rule for both operators); a refused `!` is of the error type (the
  desugaring's `checked` says whether it refused, the one hook, `reported` folded in), so its case
  asserts one diagnostic. A value neither optional nor `Result` is warned of once as redundant
  (5406). `!` on an optional or a `Result` is warned of (5411), worded for its carrier, except in
  test modules (D31, through U0) and std modules (D31 extended).
- **U2 · Q141.** Folded into U1: with the core a call, nothing else decides `!`'s redundancy; the
  sugar's `checked` decides every report of `!` once, from the carrier and the chosen overload.
- **U3.** A panic in either overload is reported at the `!` site: a function private to the prelude,
  or one it nests, is the language's own machinery (lead, 2026-12-17: the general rule, not one
  function), its Definition entry `untraced` (lowering's `entryHeader`, `nestedHeader`), and no
  trace shows its frames, the async machinery's (`_waiting`, `_serve`, `_caseInto`…) included (`codegen/program-debug.ts` `lineFrameOf`, beside
  `wrapping` and `rebound`). Definition format 24. P2h builds its traces on this rule (Seams).
- **U4 · std cleanup.** The hand-rolled "value or panic" copies (`strings.ista`, `decimal.ista`,
  `time.ista`), `/std/testing`'s `assertOk` and the ch17 programs' `unwrap` move to `!`;
  `assertOk` is removed from §18, §19.2 and the std.
- **U5 · B804.** `isTestHandle` (`rules/testing/mock-fits.ts`) tells a test module by its `isTest`
  (`compiler/program/modules.ts` `isTestModule`, through the checker input U0 adds), not its id's
  `.test.ista` ending, which project ids drop: `b804`'s `a.test.ista` checks in a project.
  `isTestModulePath` keeps only the callers that read a path.

