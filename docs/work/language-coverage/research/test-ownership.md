---
description: ownership of every existing TS test file holding language-level tests, by P3 partition, so each file is moved (its language-level cases into test/conformance/) and deleted by exactly one P3 agent; read before starting or examining a P3 phase
status: active
last_updated: 2026-12-15
---

# Test ownership for P3

Each `*.test.ts` file below holds language-level cases by `design.md` §1's rule (input only `.ista`
text, assertion only diagnostic codes/spans or a run value). Its **owner** moves every
language-level case of the file into `test/conformance/`, into the section each case tests, even
when that section is another partition's chapter, then deletes the moved cases. Where cases that
stay remain (unit API, properties), the owner leaves them in the file; where none remain, the owner
deletes the file. No other partition touches the file.

- **Owner**: the partition of the chapter most of the file's cases test. A file that main adds
  after this list has the same owner by the same rule, whether or not the lead has added its row.
- **Cases**: approximate count of language-level cases (one `it`, or one row of an `it.each`
  table), counted mechanically from the helpers in `research/test-infrastructure.md` §1 plus local
  wrappers; properties over generated programs (`fc.assert`) are not counted and stay.
- **Also**: other chapters the file's cases substantially test (the owner still moves them).
- **Note**: what of the file stays, or how its cases are written.

Partitions: p3a ch02–04 · p3b ch05–06 · p3c ch07, 16 · p3d ch08 · p3e ch09, 15 · p3f ch10–11 ·
p3g ch12–13 · p3h ch14, 17, 18 · p3i ch19.

Method: candidates are every `*.test.ts` (git-tracked, `examples/` excluded) calling a snippet
helper (`reported*`, `codesOf`, `codes`, `mainGives`, `runMain`, `compiledEncoded`, `startToEnd`,
`diagnosedAt`, `reportsOf`, `outcomesOf`, `gives`, `worded`, `boundReport`, `reportedOnce`,
`scanMalformed`, `findingsIn`, `errorCodes`, the `_main` wrapper, `deploy`) or a local wrapper of
one; each was classified from its banner, its helpers and `research/coverage-*.md`'s mentions.
Editor and formatter tests holding `.ista` text but asserting completions, hovers or printed text
are not candidates and stay.

## Summary

| Partition | Chapters | Files | Cases (approx.) |
|---|---|---|---|
| p3a | 02–04 | 59 | 725 |
| p3b | 05–06 | 47 | 600 |
| p3c | 07, 16 | 19 | 285 |
| p3d | 08 | 55 | 772 |
| p3e | 09, 15 | 12 | 149 |
| p3f | 10–11 | 54 | 897 |
| p3g | 12–13 | 11 | 76 |
| p3h | 14, 17, 18 | 8 | 67 |
| p3i | 19 | 4 | 21 |
| **total** | | **269** | **3592** |


## p3a · ch 02–04

| File | Cases | Also | Note |
|---|---|---|---|
| `src/compiler/checker/constructs/agreement/numeric-agreement.test.ts` | 34 | ch03 |  |
| `src/compiler/checker/constructs/agreement/open-agreement.test.ts` | 1 | ch08 |  |
| `src/compiler/checker/constructs/declarations/bodies/alias-arguments.test.ts` | 9 | ch08 |  |
| `src/compiler/checker/constructs/declarations/bodies/alias-cycles.test.ts` | 3 |  |  |
| `src/compiler/checker/constructs/declarations/bodies/recursive-aliases.test.ts` | 30 | ch05 | `typeKey` identity cases stay |
| `src/compiler/checker/constructs/declarations/bodies/recursive-trait-objects.test.ts` | 3 | ch08 |  |
| `src/compiler/checker/constructs/declarations/conditions/case-meanings.test.ts` | 6 | ch08 | type `match` cases (§4.6) |
| `src/compiler/checker/constructs/declarations/conditions/checks/case-checks.test.ts` | 4 | ch08 | local `caseCodes` |
| `src/compiler/checker/constructs/declarations/conditions/shared-fields-layouts.spec.test.ts` | 32 | ch10 |  |
| `src/compiler/checker/constructs/declarations/conditions/shared-fields.spec.test.ts` | 17 | ch08, ch10 |  |
| `src/compiler/checker/constructs/desugaring/regex.test.ts` | 1 | ch19 |  |
| `src/compiler/checker/constructs/expressions/literals/indented-values.test.ts` | 23 | ch10, ch11 |  |
| `src/compiler/checker/constructs/statements/distinct-places.test.ts` | 3 | ch07 | §4.5 tuple assignment |
| `src/compiler/checker/list-separators.test.ts` | 3 | ch05 |  |
| `src/compiler/checker/numeric-assignments.test.ts` | 8 | ch10 |  |
| `src/compiler/checker/numeric-constants.test.ts` | 19 | ch11 |  |
| `src/compiler/checker/types/fitting/fit/fit.test.ts` | 1 |  | fit properties stay |
| `src/compiler/checker/types/fitting/fitting-order.test.ts` | 2 | ch08 |  |
| `src/compiler/checker/types/identity/recursive-holdings.test.ts` | 2 |  |  |
| `src/compiler/checker/types/identity/recursive-unfolding.test.ts` | 1 |  | commutation property stays |
| `src/compiler/checker/types/identity/recursive-uses.test.ts` | 40 |  |  |
| `src/compiler/checker/types/written/type-operators.test.ts` | 27 | ch08 |  |
| `src/compiler/parser/grammar/expressions/atoms.test.ts` | 3 |  | parse-diagnostic cases only |
| `src/compiler/parser/grammar/expressions/literals/indented-values.test.ts` | 19 |  | parse-diagnostic cases only |
| `src/compiler/parser/grammar/expressions/literals/templates.test.ts` | 2 |  | parse-diagnostic cases only |
| `src/compiler/parser/grammar/layout/docstrings.test.ts` | 10 |  | parse-diagnostic cases only |
| `src/compiler/parser/grammar/layout/item-breaks.test.ts` | 2 |  | parse-diagnostic cases only |
| `src/compiler/parser/grammar/layout/layout.test.ts` | 15 | ch10 | parse-diagnostic cases only |
| `src/compiler/parser/grammar/list-separators.test.ts` | 26 | ch10 | parse-diagnostic cases only |
| `src/compiler/parser/grammar/parts/heads.test.ts` | 10 |  | parse-diagnostic cases only |
| `src/compiler/parser/grammar/types.test.ts` | 37 | ch08 | parse-diagnostic cases only |
| `src/compiler/proposal-5-behaviour.test.ts` | 26 | ch06, ch10, ch11 |  |
| `src/compiler/scanner/numbers.test.ts` | 17 |  | scan-diagnostic cases only; round trips stay |
| `src/compiler/scanner/scan.test.ts` | 6 |  | scan-diagnostic cases only |
| `src/compiler/scanner/strings.test.ts` | 11 |  | scan-diagnostic cases only |
| `src/compiler/scanner/templates.test.ts` | 3 |  | scan-diagnostic cases only |
| `test/computed/infer-constraints.test.ts` | 5 |  |  |
| `test/computed/match-use-spelling.test.ts` | 2 |  |  |
| `test/computed/recursive-forwarding.test.ts` | 3 |  |  |
| `test/computed/recursive-match-identity.test.ts` | 5 |  |  |
| `test/computed/type-match-expansion.test.ts` | 5 | ch08 |  |
| `test/computed/type-match-finiteness.test.ts` | 8 |  |  |
| `test/computed/type-match-known-subjects.test.ts` | 5 |  | property stays |
| `test/computed/type-match-uses.test.ts` | 9 | ch08 |  |
| `test/computed/type-match.test.ts` | 9 |  |  |
| `test/unions/conversion-parts.test.ts` | 3 | ch08 |  |
| `test/unions/conversions-and-literals.test.ts` | 14 | ch12 |  |
| `test/unions/equivalent-forms.test.ts` | 4 | ch08 |  |
| `test/unions/fields-and-keys-through-parts.test.ts` | 26 | ch05, ch08 |  |
| `test/unions/look-through.test.ts` | 5 | ch11 |  |
| `test/unions/meets.test.ts` | 17 | ch06, ch08 |  |
| `test/unions/normalization.test.ts` | 4 |  | properties stay |
| `test/unions/open-literals.test.ts` | 40 | ch06, ch08 |  |
| `test/unions/optional-join.test.ts` | 10 | ch10 |  |
| `test/unions/relations.test.ts` | 25 | ch06, ch08 |  |
| `test/unions/several-any-members.test.ts` | 5 | ch08, ch11 |  |
| `test/unions/type-case-structure.test.ts` | 1 |  |  |
| `test/unions/uses-json-and-members.test.ts` | 12 | ch08, ch17 | LSP/formatter cases stay |
| `test/unions/written-operators.test.ts` | 52 | ch06 |  |

## p3b · ch 05–06

| File | Cases | Also | Note |
|---|---|---|---|
| `src/compiler/binder/bind.test.ts` | 58 | ch02, ch07, ch11, ch13 | binding reports table and valid-program cases; totality, incremental and moduleOf cases stay |
| `src/compiler/checker/constructs/closures/closures.test.ts` | 16 |  | capture property stays |
| `src/compiler/checker/constructs/closures/returns.test.ts` | 11 | ch12 | local probe helper |
| `src/compiler/checker/constructs/declarations/functions/function-aliases.test.ts` | 17 |  |  |
| `src/compiler/checker/constructs/declarations/functions/members/getters.test.ts` | 18 | ch07 |  |
| `src/compiler/checker/constructs/declarations/functions/members/member-names.test.ts` | 2 |  |  |
| `src/compiler/checker/constructs/declarations/functions/signatures.test.ts` | 2 | ch07 |  |
| `src/compiler/checker/constructs/expressions/access/function-values/function-values.test.ts` | 13 | ch08 |  |
| `src/compiler/checker/constructs/expressions/access/names.test.ts` | 2 |  |  |
| `src/compiler/checker/constructs/expressions/calls/callable-structs.test.ts` | 10 | ch10 |  |
| `src/compiler/checker/constructs/expressions/calls/calls.test.ts` | 1 | ch08 |  |
| `src/compiler/checker/constructs/expressions/calls/method-receivers.test.ts` | 5 | ch04 |  |
| `src/compiler/checker/constructs/expressions/structs/structs.test.ts` | 5 |  |  |
| `src/compiler/checker/constructs/expressions/structs/variants.test.ts` | 4 |  | generated-variant properties stay |
| `src/compiler/checker/constructs/patterns/parameter-patterns.test.ts` | 30 | ch11 |  |
| `src/compiler/checker/cycles.test.ts` | 8 |  |  |
| `src/compiler/checker/field-privacy.test.ts` | 60 | ch13 |  |
| `src/compiler/checker/resolution/choosing/choice.test.ts` | 3 | ch08 |  |
| `src/compiler/checker/resolution/choosing/literal-arguments.test.ts` | 7 |  |  |
| `src/compiler/checker/resolution/choosing/members/member-meaning.test.ts` | 2 |  |  |
| `src/compiler/checker/resolution/choosing/ranking/specificity.test.ts` | 2 | ch08 |  |
| `src/compiler/checker/rules/annotations/hints/hints.test.ts` | 45 | ch04, ch16, ch19 | asserts messages too (`worded`) |
| `src/compiler/checker/rules/annotations/warn.test.ts` | 9 | ch19 |  |
| `src/compiler/checker/rules/computation/index.test.ts` | 9 |  | constant-equals-run property stays |
| `src/compiler/checker/rules/computation/lambdas.test.ts` | 6 |  |  |
| `src/compiler/checker/rules/computation/variants.test.ts` | 11 |  |  |
| `src/compiler/checker/rules/words/words.test.ts` | 34 | ch07 |  |
| `src/compiler/checker/types/fitting/fit/wider-structs.test.ts` | 1 |  | `fits` queries stay |
| `src/compiler/checker/types/traits/derived/sendability.test.ts` | 36 | ch07 |  |
| `src/compiler/checker/types/type/functions/fn-spellings.test.ts` | 11 | ch09 | key/text identity cases stay |
| `src/compiler/checker/types/type/functions/function-types.test.ts` | 10 |  | key/text identity cases stay |
| `src/compiler/checker/wiring/body/scopes/abandoned-lambdas.test.ts` | 5 |  |  |
| `src/compiler/lowering/tables/closure-equality.test.ts` | 6 |  |  |
| `src/compiler/lowering/values/struct-layout.test.ts` | 2 |  | Definition layout cases stay |
| `src/compiler/parser/grammar/declarations/declarations.test.ts` | 22 | ch13, ch17 | parse-diagnostic cases only; tree cases stay |
| `src/compiler/parser/grammar/expressions/lambdas.test.ts` | 4 |  | parse-diagnostic cases only |
| `src/compiler/parser/grammar/expressions/literals/struct-literals.test.ts` | 3 | ch03 | parse-diagnostic cases only |
| `src/compiler/parser/grammar/expressions/trailing-lambdas.test.ts` | 10 |  | parse-diagnostic cases only |
| `src/compiler/parser/grammar/parts/parameter-patterns.test.ts` | 5 |  | parse-diagnostic cases only |
| `src/compiler/parser/grammar/parts/parameter-words.test.ts` | 9 | ch09 | parse-diagnostic cases only |
| `src/compiler/proposal-20-behaviour.test.ts` | 37 | ch07, ch10, ch11 |  |
| `src/compiler/proposal-20-filled-parameter.test.ts` | 4 |  | property stays |
| `src/compiler/proposal-25b-parameter-words.test.ts` | 14 | ch07, ch16 |  |
| `src/compiler/proposal-7-behaviour.test.ts` | 14 | ch11 |  |
| `src/compiler/variant-scope.test.ts` | 4 | ch13 |  |
| `test/computed/key-types.test.ts` | 7 | ch10 | `keyof`, `S[K]` (§5.2) |
| `test/computed/mapped-types.test.ts` | 6 |  | mapped struct types (§5.2) |
| `src/compiler/checker/types/written/names/declared-values.test.ts` | 8 |  | `typeof` (§5.2); added on main after this research |

## p3c · ch 07, 16

| File | Cases | Also | Note |
|---|---|---|---|
| `src/compiler/checker/constructs/declarations/constants/context-constants.test.ts` | 8 | ch09, ch17 |  |
| `src/compiler/checker/rules/disposal/disposal.test.ts` | 1 |  |  |
| `src/compiler/checker/rules/disposal/dropped.test.ts` | 22 |  |  |
| `src/compiler/checker/rules/disposal/explicit-ownership.test.ts` | 36 | ch04 |  |
| `src/compiler/checker/rules/lends/lends.test.ts` | 14 | ch10 |  |
| `src/compiler/checker/rules/lifetimes/analysis/unseen/separation.test.ts` | 11 |  |  |
| `src/compiler/checker/rules/lifetimes/behind-parts.test.ts` | 7 |  |  |
| `src/compiler/checker/rules/lifetimes/closure-captures.test.ts` | 4 | ch06 |  |
| `src/compiler/checker/rules/lifetimes/commute.test.ts` | 5 | ch08 | generic-vs-copy property; fixed programs move |
| `src/compiler/checker/rules/lifetimes/conversion-witnesses.test.ts` | 2 | ch08 |  |
| `src/compiler/checker/rules/lifetimes/lifetimes.test.ts` | 31 |  |  |
| `src/compiler/checker/rules/lifetimes/producer-call.test.ts` | 15 | ch06 |  |
| `src/compiler/checker/rules/lifetimes/type-facts/externs.test.ts` | 3 | ch05, ch19 | `@Holds`/`@Keeps` refusals; holds/keeps queries stay |
| `src/compiler/checker/rules/lifetimes/value-changes.test.ts` | 8 |  |  |
| `src/compiler/checker/rules/lifetimes/witnesses.test.ts` | 16 | ch08 |  |
| `src/compiler/checker/values.test.ts` | 17 | ch04, ch05 |  |
| `src/compiler/checker/wiring/body/scopes/open-locals.test.ts` | 59 | ch04, ch08 | §7.1 type arguments decided by use |
| `src/compiler/proposal-13-transients-refusals.test.ts` | 15 |  |  |
| `src/compiler/proposal-13-transients.test.ts` | 11 |  |  |

## p3d · ch 08

| File | Cases | Also | Note |
|---|---|---|---|
| `src/compiler/checker/constructs/declarations/bodies/recursive-defaults.test.ts` | 12 | ch04 |  |
| `src/compiler/checker/constructs/declarations/conditions/any-types.test.ts` | 20 |  |  |
| `src/compiler/checker/constructs/declarations/conditions/bound-cycles.test.ts` | 19 |  |  |
| `src/compiler/checker/constructs/declarations/conditions/bound-reads.test.ts` | 26 | ch07 |  |
| `src/compiler/checker/constructs/declarations/conditions/condition-size.test.ts` | 6 |  |  |
| `src/compiler/checker/constructs/declarations/conditions/conditions.test.ts` | 65 | ch09 |  |
| `src/compiler/checker/constructs/declarations/conditions/exact-unions.test.ts` | 45 | ch04 |  |
| `src/compiler/checker/constructs/declarations/conditions/grouping-hints-self.test.ts` | 23 |  |  |
| `src/compiler/checker/constructs/declarations/conditions/independent-rows.test.ts` | 5 | ch04 |  |
| `src/compiler/checker/constructs/declarations/conditions/inference-rows.test.ts` | 23 |  | local `codesIn` |
| `src/compiler/checker/constructs/declarations/conditions/narrowing-on-bounds.spec.test.ts` | 10 | ch11 |  |
| `src/compiler/checker/constructs/declarations/conditions/nested-conditions.spec.test.ts` | 20 | ch04 |  |
| `src/compiler/checker/constructs/declarations/conditions/nested-conditions.test.ts` | 19 | ch04 |  |
| `src/compiler/checker/constructs/declarations/conditions/nested-patterns.spec.test.ts` | 19 | ch04 | type `match` case patterns |
| `src/compiler/checker/constructs/declarations/conditions/spellings.test.ts` | 48 |  |  |
| `src/compiler/checker/constructs/declarations/conditions/struct-type-bounds.spec.test.ts` | 13 |  |  |
| `src/compiler/checker/constructs/declarations/expansion/functions.test.ts` | 1 |  | generated-call-graph property and laziness stay |
| `src/compiler/checker/constructs/declarations/noted-checks/unowned-witnesses.test.ts` | 4 |  |  |
| `src/compiler/checker/constructs/declarations/type-parameters/defaults.test.ts` | 5 |  |  |
| `src/compiler/checker/constructs/declarations/type-parameters/stated-type-parameters.test.ts` | 2 |  |  |
| `src/compiler/checker/constructs/declarations/type-parameters/traits-for-any.test.ts` | 4 |  |  |
| `src/compiler/checker/resolution/applying/joint.test.ts` | 18 | ch06 | local run helper |
| `src/compiler/checker/resolution/conformance/bounded-witnesses.test.ts` | 8 | ch06 |  |
| `src/compiler/checker/resolution/conformance/conformance.test.ts` | 14 |  | properties stay |
| `src/compiler/checker/resolution/conformance/derived/never-traits.test.ts` | 11 |  |  |
| `src/compiler/checker/resolution/conformance/endless-searches.test.ts` | 3 |  |  |
| `src/compiler/checker/resolution/conformance/field-getters.test.ts` | 11 |  |  |
| `src/compiler/checker/resolution/conformance/getter-requirements.test.ts` | 18 | ch05 |  |
| `src/compiler/checker/resolution/conformance/met-instantiations.test.ts` | 3 |  |  |
| `src/compiler/checker/resolution/conformance/parameter-bounds.test.ts` | 11 |  |  |
| `src/compiler/checker/resolution/conformance/union-traits.test.ts` | 19 | ch04 |  |
| `src/compiler/checker/resolution/conformance/witness-fitting.test.ts` | 22 | ch06 |  |
| `src/compiler/checker/resolution/conformance/witnesses/default-witness.test.ts` | 2 | ch19 |  |
| `src/compiler/checker/resolution/conformance/witnesses/root-goals.test.ts` | 1 |  | once-per-program search cases stay |
| `src/compiler/checker/types/inference/infer.test.ts` | 2 |  | order-independence property stays |
| `src/compiler/checker/types/inference/settling/settle.test.ts` | 19 | ch06 |  |
| `src/compiler/checker/types/inference/system/relating/relate.test.ts` | 8 | ch04 |  |
| `src/compiler/checker/types/traits/conditions/known.test.ts` | 7 |  |  |
| `src/compiler/checker/types/traits/member-bounds.test.ts` | 16 | ch09 |  |
| `src/compiler/checker/types/traits/object-safety.test.ts` | 10 |  | codes move; `reasons` are messages |
| `src/compiler/checker/wiring/body/facts/decisions.test.ts` | 10 | ch11 |  |
| `src/compiler/checker/wiring/body/question-budget.test.ts` | 14 | ch04 |  |
| `src/compiler/checker/wiring/body/scopes/constraint-scope.test.ts` | 2 |  | message-asserting cases stay |
| `src/compiler/lowering/synthesized/trait-objects.test.ts` | 8 | ch14 |  |
| `test/computed/associated-and-constraints.test.ts` | 14 | ch05 |  |
| `test/computed/associated-bounds.test.ts` | 6 | ch05 |  |
| `test/computed/associated-self-reference.test.ts` | 3 | ch04 |  |
| `test/computed/constraint-entailment.test.ts` | 10 |  | property stays |
| `test/unions/any-own-constraints.test.ts` | 4 |  |  |
| `test/unions/any-variance.test.ts` | 15 |  |  |
| `test/unions/known-through-parts.test.ts` | 5 | ch04 |  |
| `test/unions/layout-at-instantiation.test.ts` | 9 | ch04 |  |
| `test/unions/union-meets-trait.test.ts` | 22 | ch04, ch06 |  |
| `test/unions/variance-conversions.test.ts` | 14 | ch04 | variance (§8.1) |
| `test/unions/waiting-on-unknowns.test.ts` | 44 | ch04 |  |
| `src/compiler/checker/types/fitting/fit/union-fill.test.ts` | 8 | ch04 | added on main after this research |

## p3e · ch 09, 15

| File | Cases | Also | Note |
|---|---|---|---|
| `src/compiler/checker/constructs/expressions/control/await.test.ts` | 6 | ch09 |  |
| `src/compiler/checker/resolution/conformance/witness-kinds.test.ts` | 4 | ch08 |  |
| `src/compiler/checker/rules/kinds/data-kind-bounds.test.ts` | 13 | ch08 |  |
| `src/compiler/checker/rules/kinds/data-kinds.test.ts` | 23 |  |  |
| `src/compiler/checker/rules/kinds/data-rule.test.ts` | 1 |  | data-rule property stays |
| `src/compiler/checker/rules/kinds/declared-kinds.test.ts` | 6 |  |  |
| `src/compiler/checker/rules/kinds/kinds.test.ts` | 16 |  |  |
| `src/compiler/checker/rules/kinds/struct-constraint-kinds.test.ts` | 2 | ch08 |  |
| `src/compiler/checker/types/marks/marks.test.ts` | 2 |  |  |
| `src/compiler/checker/types/type/fn-orders.test.ts` | 16 | ch06 |  |
| `src/compiler/proposal-23-behaviour.test.ts` | 32 | ch04, ch06, ch08 |  |
| `src/compiler/proposal-8-behaviour.test.ts` | 28 | ch06, ch07 |  |

## p3f · ch 10–11

| File | Cases | Also | Note |
|---|---|---|---|
| `src/compiler/binder/pattern-constants.test.ts` | 12 | ch13 |  |
| `src/compiler/checker/check.test.ts` | 59 | ch04, ch05, ch06, ch07, ch12 | one-rule-per-row tables; `doc examples` cases stay (spec-example tests) |
| `src/compiler/checker/constructs/declarations/conditions/literal-equality-shared.spec.test.ts` | 30 | ch04, ch08 |  |
| `src/compiler/checker/constructs/desugaring/desugaring.test.ts` | 3 | ch04, ch06 | sugar checked as its core; cross-cutting |
| `src/compiler/checker/constructs/expressions/access/keyed-reads.test.ts` | 5 | ch05 |  |
| `src/compiler/checker/constructs/expressions/access/optionals.test.ts` | 41 | ch12 |  |
| `src/compiler/checker/constructs/expressions/upcast.test.ts` | 2 |  |  |
| `src/compiler/checker/constructs/narrowing/decided-tests.test.ts` | 11 |  |  |
| `src/compiler/checker/constructs/narrowing/let-narrowing.test.ts` | 59 | ch07 |  |
| `src/compiler/checker/constructs/narrowing/literal-equality.test.ts` | 11 |  |  |
| `src/compiler/checker/constructs/narrowing/loop-turns.test.ts` | 19 |  |  |
| `src/compiler/checker/constructs/narrowing/narrowing-flow.test.ts` | 31 |  |  |
| `src/compiler/checker/constructs/narrowing/narrowing.test.ts` | 27 |  |  |
| `src/compiler/checker/constructs/narrowing/path-reads.test.ts` | 28 |  |  |
| `src/compiler/checker/constructs/narrowing/path-writes.test.ts` | 35 | ch07 |  |
| `src/compiler/checker/constructs/narrowing/proposal-19-behaviour.test.ts` | 21 |  |  |
| `src/compiler/checker/constructs/narrowing/proposal-19-rules.test.ts` | 21 |  |  |
| `src/compiler/checker/constructs/narrowing/statement-flow.test.ts` | 41 |  |  |
| `src/compiler/checker/constructs/narrowing/variant-facts.test.ts` | 25 | ch05 |  |
| `src/compiler/checker/constructs/narrowing/variant-reach.test.ts` | 4 |  |  |
| `src/compiler/checker/constructs/patterns/equality.test.ts` | 7 | ch15 |  |
| `src/compiler/checker/constructs/patterns/exhaustiveness/remaining.test.ts` | 4 |  |  |
| `src/compiler/checker/constructs/patterns/selectors.test.ts` | 40 |  | one `it.each` over a `cases` table |
| `src/compiler/checker/constructs/patterns/type-patterns.test.ts` | 1 |  | properties stay |
| `src/compiler/checker/constructs/patterns/walk/kinds/comparisons.test.ts` | 3 |  |  |
| `src/compiler/checker/constructs/patterns/walk/kinds/variant-calls.test.ts` | 13 | ch05 | generated call-pattern property stays |
| `src/compiler/checker/constructs/patterns/walk/taking/element-parts.test.ts` | 1 | ch04 |  |
| `src/compiler/checker/constructs/statements/loops.test.ts` | 12 |  |  |
| `src/compiler/checker/cut-names.test.ts` | 10 |  | parser recovery on a cut name; property stays |
| `src/compiler/checker/patterns.test.ts` | 64 | ch10, ch12 |  |
| `src/compiler/checker/wiring/body/scopes/scope-protocol.test.ts` | 6 |  |  |
| `src/compiler/lowering/flow/field-loops/field-loop-bodies.test.ts` | 6 |  |  |
| `src/compiler/lowering/flow/field-loops/field-loops.test.ts` | 2 |  | entry-sharing cases stay |
| `src/compiler/parser/grammar/expressions/branches.test.ts` | 2 | ch15 | parse-diagnostic cases only |
| `src/compiler/parser/grammar/expressions/operators.test.ts` | 15 |  | parse-diagnostic cases only |
| `src/compiler/parser/grammar/expressions/postfix.test.ts` | 14 | ch07, ch08 | parse-diagnostic cases only |
| `src/compiler/parser/grammar/patterns.test.ts` | 16 | ch16 | parse-diagnostic cases only |
| `src/compiler/parser/grammar/statements/statements.test.ts` | 32 | ch04, ch07 | parse-diagnostic cases only |
| `test/computed/comprehensions.test.ts` | 8 |  | properties stay |
| `test/computed/field-loops-over-meets.test.ts` | 2 |  |  |
| `test/computed/field-loops.test.ts` | 14 |  | property stays |
| `test/computed/keyed-places.test.ts` | 4 | ch05 |  |
| `test/computed/rest-patterns.test.ts` | 7 | ch04 | property stays |
| `test/computed/ruled-out-code.test.ts` | 13 |  |  |
| `test/computed/ruled-out-patterns.test.ts` | 16 |  | properties stay |
| `test/computed/type-field-loops.test.ts` | 19 |  |  |
| `test/unions/any-patterns.test.ts` | 10 | ch08 |  |
| `test/unions/case-takes-qa.test.ts` | 5 |  |  |
| `test/unions/case-takes.test.ts` | 12 |  |  |
| `test/unions/difference-patterns.test.ts` | 10 | ch04 |  |
| `test/unions/instantiated-tests.test.ts` | 10 | ch08 |  |
| `test/unions/matching.test.ts` | 8 |  | properties stay |
| `test/unions/tests-as-membership.test.ts` | 19 | ch04 |  |
| `test/unions/type-parameter-cases.test.ts` | 7 |  |  |

## p3g · ch 12–13

| File | Cases | Also | Note |
|---|---|---|---|
| `src/compiler/binder/import-renames.test.ts` | 8 |  | fast-check part stays |
| `src/compiler/binder/star-imports.test.ts` | 7 |  |  |
| `src/compiler/checker/constructs/expressions/control/propagate.test.ts` | 9 |  |  |
| `src/compiler/checker/home-modules.test.ts` | 14 | ch05, ch08 |  |
| `src/compiler/checker/resolution/choosing/adl.test.ts` | 4 | ch10 |  |
| `src/compiler/parser/grammar/declarations/import-lists.test.ts` | 6 |  | parse-diagnostic cases only |
| `src/compiler/program/program.test.ts` | 2 |  | import-resolution diagnostics only; loader cases stay |
| `src/packages/schema/manifest-check.test.ts` | 11 |  | manifest is `.ista`; reads-back cases stay |
| `src/stdlib/_attempts/_attempts.test.ts` | 3 | ch16 |  |
| `src/stdlib/prelude/error-trace.test.ts` | 4 |  |  |
| `test/unions/propagation.test.ts` | 8 | ch04 |  |

## p3h · ch 14, 17, 18

| File | Cases | Also | Note |
|---|---|---|---|
| `src/compiler/checker/rules/boundary/host-boundary.test.ts` | 5 | ch09 |  |
| `src/compiler/checker/rules/boundary/json-forms.test.ts` | 7 | ch08 |  |
| `src/compiler/lowering/synthesized/boundary/decoder-defaults.test.ts` | 8 | ch05 |  |
| `src/compiler/lowering/synthesized/boundary/difference-codec.test.ts` | 1 | ch04 |  |
| `src/runtime/testing/mocks.test.ts` | 14 | ch16 | `.test.ista` text, asserted as report lines |
| `src/runtime/testing/re-runs.test.ts` | 3 | ch14 |  |
| `src/runtime/testing/run-tests.test.ts` | 19 |  | `.test.ista` text, asserted as report lines |
| `src/stdlib/runtime/delegate.test.ts` | 10 | ch17, ch19 |  |

## p3i · ch 19

| File | Cases | Also | Note |
|---|---|---|---|
| `src/stdlib/futures/futures.test.ts` | 5 | ch15 | live starts by key |
| `src/stdlib/json/json-union.test.ts` | 8 | ch04, ch17 |  |
| `src/stdlib/prelude/iteration.test.ts` | 7 | ch08, ch11 | properties stay |
| `src/stdlib/ranges.test.ts` | 1 |  | properties stay |

## Stays (pure unit-API tests among the candidates)

Reason classes:

- **api**: asserts a compiler/runtime unit's own output (trees, tokens, types, lookup answers, copy demands, Definitions, algebra answers).
- **prop**: property over generated programs or laws; no fixed program text (P2/P4 may port the law).
- **incr**: incremental checking: revisions, edits, order of questions.
- **lower**: lowering/Definition layout: entry sharing, folding, table keys, emitted code.
- **host**: runtime host API driven from TS (deploy, instances, stores, snapshots, host externs).
- **tool**: tooling: CLI, LSP, formatter, build/bundle, rewrite scripts, package loader on disk.
- **msg**: asserts message/type text (the printer).
- **oracle**: std module against an external oracle (decimal.js, Date).
- **perf**: time/size budget.

| File | Reason |
|---|---|
| `src/compiler/binder/module/visibility.test.ts` | api |
| `src/compiler/binder/re-exports.test.ts` | api |
| `src/compiler/binder/resolution.test.ts` | api |
| `src/compiler/checker/lookup/denotations.test.ts` | api |
| `src/compiler/checker/lookup/holders.test.ts` | api |
| `src/compiler/checker/resolution/conformance/witnesses/witness-outcomes.test.ts` | api |
| `src/compiler/checker/resolution/meets/members.test.ts` | api |
| `src/compiler/checker/rules/copies/captured-variables.test.ts` | api |
| `src/compiler/checker/rules/copies/copies.test.ts` | api |
| `src/compiler/checker/rules/copies/disposals.test.ts` | api |
| `src/compiler/checker/rules/copies/holder-provenance.test.ts` | api |
| `src/compiler/checker/rules/copies/part-results.test.ts` | api |
| `src/compiler/checker/rules/copies/state-holders.test.ts` | api |
| `src/compiler/checker/rules/copies/stress-lines.test.ts` | api |
| `src/compiler/checker/rules/lifetimes/type-facts/relations.test.ts` | api |
| `src/compiler/checker/surface/calls/resolved-call.test.ts` | api |
| `src/compiler/checker/types/algebra/algebra.test.ts` | api |
| `src/compiler/checker/types/algebra/spec-rules.test.ts` | api |
| `src/compiler/checker/types/fitting/conversion-parts.test.ts` | api |
| `src/compiler/checker/types/inference/system/bounding/notes.test.ts` | api |
| `src/compiler/checker/types/properties/value-walk.test.ts` | api |
| `src/compiler/checker/types/traits/fields/record-rows.test.ts` | api |
| `src/compiler/checker/types/traits/meet-guarantees.test.ts` | api |
| `src/compiler/checker/types/traits/trait-record.test.ts` | api |
| `src/compiler/checker/wiring/body/facts/instantiation.test.ts` | api |
| `src/compiler/checker/wiring/body/scopes/settled-records.test.ts` | api |
| `src/compiler/compile.test.ts` | api |
| `src/compiler/lowering/flow/last-use-paths.test.ts` | api |
| `src/compiler/lowering/flow/last-use.test.ts` | api |
| `src/compiler/scanner/punctuators.test.ts` | api |
| `src/compiler/scanner/regex.test.ts` | api |
| `src/compiler/syntax/declarations/field-defaults.test.ts` | api |
| `src/definition/definition.test.ts` | api |
| `src/definition/reached.test.ts` | api |
| `src/definition/references.test.ts` | api |
| `src/runtime/run/compiled/lent-calls.test.ts` | api |
| `src/runtime/run/copy-guarantee.test.ts` | api |
| `src/runtime/run/executions/executions.test.ts` | api |
| `src/runtime/run/holders/native-parts.test.ts` | api |
| `src/runtime/testing/copy-causes.test.ts` | api |
| `test/computed/spelled-keys.test.ts` | api |
| `src/runtime/host/boundary/extern-signatures.test.ts` | host |
| `src/runtime/host/boundary/host-identity.test.ts` | host |
| `src/runtime/host/boundary/host-resolvers.test.ts` | host |
| `src/runtime/host/boundary/host-resources.test.ts` | host |
| `src/runtime/host/boundary/starts.test.ts` | host |
| `src/runtime/host/context-constants.test.ts` | host |
| `src/runtime/host/contexts.test.ts` | host |
| `src/runtime/host/deploy.test.ts` | host |
| `src/runtime/host/instance-calls.test.ts` | host |
| `src/runtime/host/instance-ends.test.ts` | host |
| `src/runtime/host/instances/commits.test.ts` | host |
| `src/runtime/host/instances/snapshot/read-back.test.ts` | host |
| `src/runtime/host/instances/snapshot/sharing.test.ts` | host |
| `src/runtime/host/live-runs/open-runtimes.test.ts` | host |
| `src/runtime/program.test.ts` | host |
| `src/runtime/run/compiled/terminated-unwinding.test.ts` | host |
| `src/stdlib/runtime/job-serving.test.ts` | host |
| `src/compiler/checker/constructs/declarations/noted-checks/noted-checks.test.ts` | incr |
| `src/compiler/checker/home-modules.edits.test.ts` | incr |
| `src/compiler/checker/order.test.ts` | incr |
| `src/compiler/checker/revision-lifetimes.test.ts` | incr |
| `src/compiler/checker/revisions.test.ts` | incr |
| `src/compiler/checker/rules/lifetimes/edits.test.ts` | incr |
| `src/compiler/checker/types/written/names/named-types.test.ts` | incr |
| `src/codegen/build/built-module.test.ts` | lower |
| `src/compiler/lowering/functions/plain-owns-nothing.test.ts` | lower |
| `src/compiler/lowering/lowering-order.test.ts` | lower |
| `src/compiler/lowering/tables/folding/extern-folding.test.ts` | lower |
| `src/compiler/lowering/tables/folding/folding.test.ts` | lower |
| `src/compiler/lowering/tables/folding/optional-layouts.test.ts` | lower |
| `src/compiler/lowering/tables/folding/union-layouts.test.ts` | lower |
| `src/compiler/lowering/tables/keys/recursive-names.test.ts` | lower |
| `src/compiler/lowering/tables/keys/table-keys.test.ts` | lower |
| `src/compiler/lowering/tables/std/std-lowering.test.ts` | lower |
| `src/compiler/lowering/tables/type-table/type-table.test.ts` | lower |
| `src/compiler/checker/types/text/condition-text.test.ts` | msg |
| `src/compiler/checker/types/text/type-text.test.ts` | msg |
| `src/stdlib/decimal/decimal-oracle.test.ts` | oracle |
| `src/stdlib/math/math-oracle.test.ts` | oracle |
| `src/stdlib/time/iso.test.ts` | oracle |
| `src/compiler/checker/types/properties/shared-parts.test.ts` | perf |
| `src/stdlib/strings/linearity.sweep.test.ts` | perf |
| `src/compiler/checker/check-totality.test.ts` | prop |
| `src/compiler/checker/constructs/declarations/bodies/accepted-aliases.test.ts` | prop |
| `src/compiler/checker/constructs/declarations/functions/clashes.test.ts` | prop |
| `src/compiler/checker/constructs/narrowing/proposal-19-equivalence.test.ts` | prop |
| `src/compiler/checker/types/conditions/implication.test.ts` | prop |
| `src/compiler/checker/types/traits/fields/field-laws.test.ts` | prop |
| `src/compiler/checker/types/variance/variance.test.ts` | prop |
| `src/compiler/parser/grammar/layout/recovery.test.ts` | prop |
| `src/compiler/syntax/tokens/lexical/brackets.test.ts` | prop |
| `src/definition/values/equality.test.ts` | prop |
| `src/runtime/run/aliasing.test.ts` | prop |
| `src/stdlib/prelude/appending.test.ts` | prop |
| `test/algebra-oracle.sweep.test.ts` | prop |
| `test/computed/associated-properties.test.ts` | prop |
| `test/computed/computed-properties.test.ts` | prop |
| `test/computed/key-properties.test.ts` | prop |
| `test/computed/type-match-properties.test.ts` | prop |
| `test/lifetimes-soups.sweep.test.ts` | prop |
| `test/unions/absorption.test.ts` | prop |
| `test/unions/instantiation.test.ts` | prop |
| `scripts/rewrite/engine.test.ts` | tool |
| `scripts/rewrite/passes/contexts/contexts.test.ts` | tool |
| `src/cli/cli.test.ts` | tool |
| `src/cli/commands/build.test.ts` | tool |
| `src/cli/commands/home-modules.test.ts` | tool |
| `src/cli/commands/packages.test.ts` | tool |
| `src/cli/commands/run-host-process.test.ts` | tool |
| `src/cli/commands/run-host.test.ts` | tool |
| `src/cli/commands/run.test.ts` | tool |
| `src/cli/commands/test.test.ts` | tool |
| `src/compiler/alias-rewrites/index.test.ts` | tool |
| `src/editor/language-service/quick-fixes/quick-fixes.test.ts` | tool |
| `src/formatter/comments/comments-edge.test.ts` | tool |
| `src/live/built-control-flow.test.ts` | tool |
| `src/live/built-tables-literal.test.ts` | tool |
| `src/live/built-tables.test.ts` | tool |
| `src/project/packages/packages-edges.test.ts` | tool |
| `src/project/packages/packages.test.ts` | tool |
| `test/computed/computed-tooling.test.ts` | tool |
| `test/condition-rewrites.test.ts` | tool |

## Judgment calls

Placed, but on a call a P3 agent may question; the owner stays as listed unless the lead reassigns.

- `checker/check.test.ts`, `binder/bind.test.ts`: one-row-per-rule tables spanning ch04–13; given
  to p3f and p3b (the most rows), moved into each row's own section. `check.test.ts`'s
  `doc examples` cases are spec-example tests and stay.
- Parser and scanner files: only cases asserting diagnostics move (`reported('module'|'type'|…)`,
  `scanMalformed`); a fragment form (`'type'`, `'expression'`) is wrapped into a module when moved.
  Tree, token and round-trip cases stay.
- `runtime/testing/{mocks,run-tests,re-runs}.test.ts` (p3h): `.test.ista` text asserted as runner
  report lines, i.e. §18's semantics; they become conformance `.test.ista` or whole-program files.
- Runtime host tests (`runtime/host/**`, `stdlib/runtime/job-serving.test.ts`) stay as host-API
  tests although some observe language semantics (disposal order at an instance's end, context
  constants); `stdlib/runtime/delegate.test.ts` is p3h because its cases are run values.
- `wiring/body/scopes/open-locals.test.ts` is p3c (§7.1 "type arguments decided by use"), not p3d.
- `stdlib/futures/futures.test.ts`, `stdlib/prelude/iteration.test.ts`, `stdlib/ranges.test.ts`,
  `stdlib/json/json-union.test.ts` are p3i (std module behaviour), though they touch ch15, ch08/11,
  ch10 and ch04/17.
- `rules/copies/*`, `lowering/flow/last-use*.test.ts`, `runtime/run/compiled/lent-calls.test.ts`
  stay: they assert copy demands or copy counts, an implementation guarantee, not a run value.
