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
- **U1 · D5, D32 (`!` is one prelude function).** `a!` desugars, type-blind, to one call of a
  prelude `.ista` function overloaded on `T?` and on `Result<T, E: Stringable>`. The optional
  overload gives the value or panics "Force-unwrapped none."; the `Result` one gives the `Ok` value
  or panics with the error's `toString` (D32; an `Error` gives its message). The sugar's `checked`
  (`desugaring/index.ts`) reads once both the operand's carrier (as `?` does: optional first, then
  `Result`) and the overload the core chose, and refuses a `Result` operand that got the optional
  overload, which is what an `E` that isn't `Stringable` gets by implicit wrap: the wording names
  `match` (D32), reported instead of 5406, never beside it; its case asserts that one diagnostic. A `Result` with a `Stringable` `E` takes the `Result` overload as the more specific
  one; a case pins it. A value that is neither optional nor `Result` takes the optional overload and
  is warned of once as redundant (5406), as today. Order: on `Result<T, E>?` the carrier read is the
  optional one, so `!` takes the optional's value; the phase first checks `?`'s outcome there
  (`checkPropagate` reads `optionalOperand` before refusing) and pins both carriers alike with one
  case, going to the lead if they can't agree. `!` on a `Result` is warned of as on an optional
  (5411), with wording naming `Err`, except in test modules (D31, through U0).
- **U2 · Q141 (refactor first).** The redundancy of `!` is decided once: the sugar's `checked` reads
  the overload its core chose and the operand's type, instead of re-deriving it before
  `locals.choosing` (`unwrap.ts` `besidePossibleNone`). Landed before U1's `Result` overload, so U1
  extends one decision.
- **U3.** A panic in either overload is reported at the `!` site: the prelude function's own frame
  is left out of the trace, through the rule traces already have for frames they omit; if there is
  none, the need goes to the lead (P2h owns traces, plan.md § Seams).
- **U4 · std cleanup.** The hand-rolled "value or panic" copies (`strings.ista`, `decimal.ista`,
  `time.ista`), `/std/testing`'s `assertOk` and the ch17 programs' `unwrap` move to `!`;
  `assertOk` is removed from §18 and the std.
- **U5 · B804.** `isTestHandle` (`rules/testing/mock-fits.ts`) tells a test module by its `isTest`
  (`compiler/program/modules.ts` `isTestModule`, through the checker input U0 adds), not its id's
  `.test.ista` ending, which project ids drop: `b804`'s `a.test.ista` checks in a project.
  `isTestModulePath` keeps only the callers that read a path.
