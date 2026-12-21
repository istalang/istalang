---
status: done
---
PHASE p3a — done
SHIPPED:
- A top-level constant may call an unmarked function, generic ones included. The checker computes the call lazily, once per constant, through the checker-owned `ConstantEvaluator` seam (`surface/declared/constants/constant-evaluator.ts`). The seam takes a closed `FunctionInstance` plus the argument forms, one per parameter, and returns `{ form } | { failure: ConstantFailure }`.
- `ConstantFailure` is `RunFailure | unconvertible`. `RunFailure` lives in `foundation/language/run-failure.ts`, exactly as design §4 specifies.
- The evaluator is handed in through `checkProgram(program, { evaluatorOf })`. `evaluatorOf` is a factory that receives the checker. Asking a program's checker again with a different factory is `unreachable`.
- A constant's type and its value are separate entries. A body reads `constantTypeNamed` and never computes a value, so checking a body never runs a call.
- Before a call runs, its reach is checked:
  - each reached function's item is checked whole (`checkItem`);
  - the walk follows `reachedCalls`, and every constant the code names, through its value and its initializer's lambdas;
  - it reads functions and constants, never whole modules.
- A reach that reads back the constant being computed is 5027, including through a callee or a constant's lambda. A same-module generic callee is not a cycle.
- A reach with an error runs nothing and reports nothing more.
- Refusals before a run each have their own reason (`CallRefusal`):
  - 5974: no evaluator was given;
  - 5975: a module an app reads as data, such as `package.ista`;
  - 5976: the result holds a shared struct or a future;
  - 5977: the type arguments stay open.
- Run failures are 5970 (panic, with message and trace), 5971 (refused capability), 5972 (out of fuel) and 5973 (unconvertible).
- A marked callee and a live- or ista-kinded result are already reported by the kind rules (5606, 5609, 5616), so the call path adds nothing for them.
- Re-entrancy probe: `lowerInstance` (`lowering/lower.ts`) is the leaves' lowering generalized through `lowerApart`. It lowers a closed instance while its constant is still being checked, including a generic same-module callee and a reach through other constants and their lambdas (`lowering/lower-instance.test.ts`).
DEVIATED:
- Design §2 said "the checker finishes checking the callee's module". Per the plan's r2 change, the unit is the callee instance's reach. Reaching that needed the type/value split described above.
- The plan said "a marked callee is refused". It is refused, by the existing kind rule (5606), with no second diagnostic.
PLAN IMPACT:
- P3b:
  - Implement `ConstantEvaluator` over side programs. `lowerInstance` is the starting point, and folding it into `side-programs/` is in debts.md.
  - Wire `evaluatorOf` where each composition root first checks the program. The checker throws if it is asked again with another factory.
  - Turn the conformance markers that are 5974 today into computed values: `top-level-constants`, `invalid-constants`, `invalid-errors`, `invalid-templates`. Templates call `toString`, and an `Error` literal's default `trace` is now a build-time call; debts.md asks the §5.1 question about this.
  - Codes 5970–5973 are listed in `uncovered-codes.ts` for P3b.
- P2: `RunFailure` already exists in `foundation/language/run-failure.ts`, so P2 reuses it for `LiveEnd`.
DEFERRED: none
DEBT FILED (`docs/work/orm-foundations/debts.md`):
- pre-existing: conformance `never.ista` is missing its `use12` 5101;
- pre-existing: `flow.sweep` "05-annotations.md:59";
- review: `lowerInstance` should move to `side-programs/` (P3b);
- review: the §5.1 wording for build-time `Error.trace` and templates (P3b).
QA: (verbatim, r8 vosimo)
VERDICT: pass
VIOLATIONS
none. I checked every P3a acceptance item, either in the existing tests or in my own probes against the stub evaluator.
- Generic call: the constant gets the stub's form, and a body, another constant and map-key dedup all read it.
- Refusals by result type: a shared struct returns 5976. A future, a live or ista kind and a marked callee return 5606, 5609 and 5616 from the kind rules.
- Cycles and failures: a self-reaching call is 5027, including through a function or a lambda. A stub failure is 5970–5973, and `const y = x` reports nothing more.
- No evaluator: the call reports 5974.
- Same-module callee: a generic callee declared beside its constant is no cycle.
- Re-entrancy probe: `lower-instance.test.ts` lowers the closed instance while the constant is being checked. It covers a generic same-module callee and a reach that reads other constants and their lambdas.
Checks run: `typecheck` passes; `biome` is clean on my file; the phase's test files pass, 21 tests; all of `test/conformance` passes except `08-generics-and-traits/02-traits/never.ista`, a failure already in `debts.md`.
E2E TESTS ADDED
- `src/project/packages/manifest-calls.test.ts` (committed): a call in the root `package.ista` reports 5975 and the manifest reads as `invalid`. The same manifest with a literal name reads fine. The existing 5975 test used a faked `constantChecks`, so the real manifest path was untested.
UNCOVERED
- Code 5977 (open type arguments) has no test. I couldn't write a constant that triggers it, and `uncovered-codes.ts` already says so. The same goes for 5970–5973 under a real evaluator, which is P3b.
- Not run: the slow tier, the sweeps and the full verify, which are the lead's.
- `const y = x + 1` over a constant that came from a call reports 5026, whether or not the call succeeded. Arithmetic over any constant already does this before P3a (`const x = 1`, `const y = x + x` gives 5026), so I didn't count it.
- Calling a constant lambda (`const l = fn…`, `const x = l()`) gives 5026. The plan only names calls of unmarked functions. The spec doesn't say whether this should be allowed, so I'm flagging the ambiguity.
ROOT CAUSES: none
REVIEW: (verbatim, r6 sava, final)
First pass (r6 sava, at 266c4ec16): VERDICT: changes required.
- Must fix 1: whoever calls `checkProgram` first decides the evaluator; make a mismatch impossible or loud.
- Must fix 2: "the reach is clean" came from the notes a few reads happened to reach; use `checkItem` per reached function.
- Must fix 3: `constantsNamedIn` re-encoded the top-level-constant test and hand-rolled `nodesUnder`.
- Correctness 1: open type args gave 5026, whose message lists calls as computed.
- Nit: `CallFailure` mixed run failures with static refusals.
All were fixed in da9722df3; the nit too, via `CallRefusal`.
Recheck (da9722df3): "approve. All 3 quality findings and the correctness point are fixed. (1) checkProgram now fails with unreachable when asked for a different evaluator, and a test covers it. (2) The reach walk runs checkItem whole for each reached function, and a test shows an error only the whole item check reports (5958) stops the call. (3) constantsNamedIn now uses nodesUnder plus the one constant check in #binding, and TreeBodies takes a reader. Refusals are separate from run failures (CallRefusal), and openInstance has its own 5977. Small nit, no action: itemOf searches itemsOf only to narrow the type. Debts stay in debts.md for P3b."
Rechecks (f3e36403c, 677461727): approve, no new findings.
RISK:
- The reach walk is generic code's reach, with `reachedCalls` plus the constants named in its syntax. A function reached only through a constant's form that is held as a named function, and never named in code, is not walked. That is rare, but P3b's lowering would then meet unchecked code.
- Spec simplification (for the human): operators (`1 + 2`, `x + 1`) and calls of constant lambdas still give 5026. Running the whole initializer as one side call would remove every per-construct case in the computation walk.
