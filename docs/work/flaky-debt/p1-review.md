---
description: cold phase review of flaky-debt P1 (cut names, B137 B167 B206 B211) — read before merging P1 or touching the "already explained → silent" contract
owner: reviewer
status: active
applies_to: istalang
last_verified: 2026-11-30
last_updated: 2026-11-30
tags: [review, flaky, checker, cut-names]
---

# P1 review (670041387..2022137b0)

Treat this as a second opinion. Check each finding yourself and decide for yourself; it is not an
instruction.

```
REVIEW: phase P1 (cut names)
VERDICT: changes required
```

## QUALITY — must fix

1. **DRY / fix the cause (B.4). R2 is fixed at one of the two places that report "this parameter
   has no type", so the cause is still there.**
   The nested path (`nestedParameters`, 5501) now asks `patternCutShort`. The declared path
   (`checkGiven` in `declarations/functions/signatures.ts`, 5129 `parameterTypeMissing`) does not
   ask it. I probed this on HEAD:
   ```
   struct Pair { a: Int }\nfn f(Pair.{a}) -> Int: a   → [5129, 2001]
   fn f(Int.) -> Int: 1                               → [5129, 2001]
   ```
   This is B206's second half in a declared function. The sweep misses it only because no corpus
   program has a pattern-typed parameter in a declared function.
   Simplest fix: move `patternCutShort` to `syntax/expressions/closures/parameters.ts` as a
   parameter reading, beside `typingPattern` / `patternNamedType`, and use it from both report
   sites. Add both lines above to the "lambda parameter" `it.each`, which then covers both kinds of
   function.
   While moving it: `typingPattern` hand-rolls the parenthesis loop that `unparenthesizedPattern`
   already does, and the new helper uses `unparenthesizedPattern`. That is two ways to do one
   unwrap in the same file. Use one.
   - cost if unfixed: the next construct that reports a missing type forgets the cut case again,
     which is the g1 "silent after a missing name has no home" pattern this phase exists to end.

2. **The contract (B.2) and the code disagree, and the plan doesn't say so.**
   - The plan's contract row says: "`stops(type)` stays the one predicate; `Computation.of` gets one
     'operand stops → `unknown`' branch".
   - The code tests `typeOf(node)?.kind === 'error'` instead.
   - The code is right and the contract is wrong. `stops` also covers `Never`, and a `Never` const
     has no explanation anywhere. I probed `const x = panic("x")` → `[5026]`, which must stay.
   - Fix the plan's contract row: "error-typed operand → `unknown`; `Never` still refuses". Tell
     P5a, whose misfit step must give the error type to reach this branch, not "stop".
   - cost if unfixed: P5a implements against the written contract. Either it routes `Never` into
     silence, or it builds a second branch.

## QUALITY — filed as debt

None new. One seam belongs to P4's contract and needs no new tracker row:
- `cut-names.test.ts`'s new `parsed(text)` is a third copy of `createSourceText` + `parse(scan)`.
- The others are `formatter/format.test-kit.ts` `parseText` and `editor/.../language-service.test-kit.ts`.
- P4 owns "one `parseText` kit", so it must fold this copy in when it lands.

## CORRECTNESS

1. Finding 1 above (5129 beside 2001 for a declared function's cut parameter pattern).
2. Question, not measured: `cuts` is built when the test file loads, and it now parses every
   candidate again (~8.7k parses).
   - All six deterministic tests in the file pay for that, not only the property.
   - I couldn't time it because the machine's load average was 105.
   - If it is noticeable, build `cuts` lazily inside the property's `it`, and have the "B.{" test
     build only its own program.

## Checked and sound

- **R1** derives "is a cut" from the parser and deletes `joinsNext`, which mirrored the lexer.
  - Its deterministic test is red-first on the generator.
  - Failures print `name@at` plus fast-check's counterexample, which includes the cut text.
- **R3**: one branch at the walk's entry. It subsumes `Missing`/`Invalid`: both are already typed
  as error in `expressions.ts`, and I probed `const x: Int = ` → no 5026. The two 5026 cascades
  dropped from `check.test.ts` show it working.
- **`cutShort`** replaces exactly the three path-form repeats and updates `docs/reuse`. The
  structural commit is separate from the behaviour commit.
- **Sweep**: the implementer reports 8662 parser-reported cuts, 0 failures. That is consistent with
  8612 + 106 `joinsNext` drops − non-cuts.

## Root cause

- **Silence is decided where diagnostics are reported, not where the type is made.**
  - "This parameter has no type" is decided twice (5129 declared, 5501 nested), and each place
    must remember the cut exemption.
  - R3 got this right: one rule at the walk's entry, derived from the error type.
  - R2 went back to a check at one report site, so the twin was missed. That is the g1 Quality-1
    failure again, one level up.
  - Longer term: give declared and nested functions one "untyped parameter" decision.
  - In P1's scope, at minimum: one predicate, called from both.
- **The plan wrote the contract around an existing name (`stops`) without checking what it means.**
  - "Explained mistake" is only half of `stops`; the other half, `Never`, is "no value".
  - Contracts should name the concept (an error-typed operand), not the nearest helper.

## ARCHITECTURE DOC

Still accurate.

## Re-review (2022137b0..d582d5d13)

```
VERDICT: approve (one doc line owed)
```

- **Finding 1 is fixed at the cause.** `patternCutShort` is now one parameter reading in
  `syntax/expressions/closures/parameters.ts`. Both report sites use it: `checkGiven` (5129) and
  `nestedParameters` (5501). `typingPattern` shares its unparenthesized read, so there is one unwrap
  again. All four cases (lambda and declared function, struct and name pattern) are tested.
- **Finding 2** is routed to the tech-lead. That is right: it is a fix to the plan, not to the code.
- **Lazy cuts**: I accept the reply. The cost is paid once per file load.
- **Owed (reuse index, AGENTS.md "update its line in the same commit")**: `patternCutShort` is a
  new exported, reusable parameter reading. It is missing from `docs/reuse/syntax-and-trees.md`'s
  "read a parameter (§6.1)" line, beside `typingPattern`.
