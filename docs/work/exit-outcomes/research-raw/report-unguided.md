---
description: sizing option A for try/catch — an unguided body (no declared result) inferring Result<T, E> from its tail, returns and `?` exits, and a bare `Ok`/`Err` resolving there; where 5107 and defaults are decided, the mechanism, interactions and cost
owner: tech-lead
status: active
applies_to: src/compiler/checker/constructs/closures/returns.ts, src/compiler/checker/constructs/agreement, src/compiler/checker/types/written/names/named-types.ts, src/compiler/checker/types/inference/settling, docs/spec/05-declarations/03-enums.md, docs/spec/12-errors-and-panics
last_verified: 2026-12-01
last_updated: 2026-12-01
tags: [exit-outcomes, inference, variants, propagation, research]
---

# Unguided result inference (option A), sized (main `381a379b9`)

Builds on `report-inference.md` (G2 = `?` exits as producers). Probes: fresh `dist`, scratch
`test/zz-*.ista` (deleted), each ending `const y: Never = …`.

## Verdict

A is two independent pieces; `try { Ok(parse(s)? + 1) }` needs both on top of G2:
- **A1, head-shaped agreement** (the real work): an unguided body's producers get the structural link
  a call guide gives today. ~60–100 lines, medium risk.
- **A2, bare variant by unique candidate**: a fallback in place of 5107. ~15–25 lines, low code risk,
  but changes a §5.3 rule with an ambiguity cost beyond the line checked.

G2 and A are separate. G2 alone fixes a guided `try`/`retry` and optional exits; A1 alone fixes
`return e()` + `Result.Ok(1)` (5001 today). Order: G2, A1, A2.

## 1. 5107

- Decided once in `chooseVariant` (`types/written/names/named-types.ts:157-176`): a `VariantsEntity`
  picks among `inputs.variantNamed(naming, enumsExpected(expected))`
  (`wiring/program/program-inputs.ts:100-107`); none → 5107 suggesting `variantsQualifiableIn`.
  Callers: `constructs/expressions/structs/variants.ts:146,185`, patterns
  (`patterns/walk/kinds/named-variants.ts:37`). Function values (`xs.map(Ok)`) decide separately
  (`access/function-values/named-functions.ts:186`). Postponed arguments ask via
  `variantCallAccepts`/`variantNameAccepts` (`variants.ts:53-97`).
- Candidates: `VariantIndex.namedIn` (`binder/link/variant-index.ts:39`) = every loaded enum's
  variants (private std ones too); "qualifiable" = enums the module's top level names.
- Shadowing: a name is a `VariantsEntity` only with no scope/top-level/import binding
  (`link/index.ts:276-299`); unchanged.
- **§5.3 inconsistency:** "A bare variant with no enum type expected is a compile error" vs the
  bullet "`Ok(1)` is a `Result<Int, String>` where one is expected, and a `Result<Int>` elsewhere".
  Today `const x = Ok(1)` is 5107; one line must go.

**A2 options.** (i) Fallback in `chooseVariant` only: when `enumsExpected` is empty and `expected` is
`undefined` or an open variable, take the variant if `variantsQualifiableIn(naming)` has exactly one.
Not in `variantNamed` (postponed `Admits` would then accept anything: `f(Int)`/`f(Result)` would
admit `f(Ok(1))` for `Int`). Patterns unaffected. `const x = Ok(1)`, `const c = Red`,
`fn f(): Ok(1)` become legal (matches "elsewhere"). (ii) Only for an inferred body's open result
variable: narrower but a double standard (`fn f(): Ok(1)` yes, `const x = Ok(1)` no) and needs a
marker from `ReturnScope`. **Recommend (i).** Open for the human: `xs.map(Ok)` — §5.3 calls it an
error (`proposal-7-behaviour.test.ts:85`); keep, or route `named-functions.ts:186` through the same
fallback (one home for "a bare variant names the one qualifiable enum that has it").

**Ambiguity.** With `enum Health { Ok, Degraded }` beside Result: 5107 "qualify it, as in
'Health.Ok' or 'Result.Ok'" — stays under (i), but adding such an enum (own, imported, `*`) now
breaks unguided `Ok(…)` in that module (today it only affects already-wrong code); same for
`Next`/`Done` (prelude `Step`). Enums a module doesn't name never count. In std only prelude
`Result` has `Ok`/`Err`; `log.Level.Error` loses to the `Error` type in the binder.
`variantsQualifiableIn` is a recorded input. Corpus lines flipping under (i):
`generics/invalid-inference.ista:2`, `variants/invalid-calls.ista:7`, possibly
`variants/invalid-function-values.ista:3`; function-value rows stay.

## 2. One result variable for an unguided body

`ReturnScope.result` (`returns.ts:127-140`) checks an undeclared result in `scopes.inOpenScope`;
`#inferred` (158-181): tail only → its type; else `openAgreement` (`agreement/open-agreement.ts:56-90`)
makes placeholder `R` with producers as lower bounds, `expected` (undefined from returns) as upper.

`Result.Ok(x)` + an Err exit fails because `Result.Ok`'s `E1` (default `Error`) appears only in
`Result<Int, E1> <: R`; settling (`settle.ts` `nextToSettle`) settles `E1` first by rule 5 to
`Error`, leaving `R` with disagreeing lower bounds. Probes: `return e()` + `Result.Ok(1)` → 5001;
`return Result.Err("bad")` + `Result.Ok(1)` → 5100 'T'. Under `run<T,E>(Fn<(), Result<T,E>>)` the
same body infers `Result<Int, String>`: the guide adds `R <: Result<T', E'>`, so `E'` (own bound
`String`) settles first and `E1` follows.

**A1:** in `#inferred`, when the non-`Never`/`None` producers share one generic nominal head `D` and
one is still open, instantiate `D<V…>` with fresh call variables (pattern of
`literal-fields/index.ts:83-119`: `new Inference(params, fitting, undefined, {site})`,
`scopes.commit`, `inference.open`, `settlingOf`, `scopes.join`) and pass it as `openAgreement`'s
`expected` (it already accepts an open expected). Site: the body's function/lambda node. `D`'s
defaults are the `V`s' rule 5: `Result.Ok(1)` alone stays `Result<Int, Error>`; `Result.Ok(1)` +
`return none` isn't shaped (heads differ). Defaults already wait for the scope to settle
(`settleOne` rule 5, `agreedDefault`; early only via `scopes.fixDefaults`,
`resolution/calls/resolve/index.ts:196`); A1 needs no settle-rule change. A bare `Ok`'s callee is
chosen before its argument, so A2 is needed regardless; under a `T` guide `expected` is the open
variable, covered by (i).

## 3. Interactions

Recursion without `->` is already 5007. Generic functions: A1's `V`s are scope variables, a rigid
`T` is unaffected. Overloads read the settled inferred result; an overloaded call taking an open
`Result.Ok(…)` can `fixDefaults` `E` early (existing, same under a guide). Join divergence: `V`s
settle per argument, flat agreement per whole type; joins build only `T?` unions, so
`Result<Int,String>` vs `Result<Int,Error>` still fails, but closed `Box<Int>` + open `Box` holding
`None` could give `Box<Int?>` (call-guided lambdas already diverge so; mention in spec). G2's
producers feed A1's head check; mixed optional/Result `?` isn't shaped. Open locals: later uses can
reject, not steer. Editor: no result inlay hints; hover/signature help read the checker;
`recordChosen` records an A2 variant; completion (`completion/expected.ts:81`) unchanged.

## 4. Cost

| piece | files | lines | risk |
|---|---|---|---|
| G2 | `returns.ts`, 5437 tests, §12:43 | 30–60 | low–medium |
| A1 | `returns.ts` `#inferred`, a head helper by `agreement/placeholders.ts` or `open-agreement.ts`, banner | 60–100 + tests | medium: a `V` that doesn't settle must not raise its own 5100 |
| A2 | `named-types.ts` `chooseVariant`, `variants.ts` banner, 2–3 corpus lines, two §5.3 lines | 15–25 + tests | low code, medium language |
| Spec | §5.3 (resolve "elsewhere"), §12:43 (exits join, `pass` flips) | — | — |

Test law: a body's inferred result equals the same body's result under a `Result<T,E>` call guide;
a corpus row per probe.
