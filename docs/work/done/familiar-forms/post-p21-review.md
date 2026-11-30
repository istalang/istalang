---
description: independent review of P6 decisions and spec after P21, with confirmed gaps, intentional surprises and batch readiness. Read before approving the numeric and home-module batches.
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-11-23
last_updated: 2026-11-23
tags: [proposal-6, proposal-21, review, familiar-forms]
---

# P6 decision and spec review after P21

Claude reviewer `p6review-fofe` reviewed the working-tree proposal against the spec twice, including a second pass explicitly allowed to overturn previous answers. Its **changes required** verdict refers to the earlier draft, which treated two exact decimal inputs as different singleton types even when they materialized as one Float. The current [proposal](../../../proposals/done/6-familiar-forms.md) and [decisions 75–83](decisions.md#decisions-after-the-independent-review) include the two subsequent user decisions restoring branches and futures aliases (82–83).

**Final independent check: PASS on the draft through decision 81.** Decisions 82–83 followed that review. Its remaining observation concerned `x: Float | Decimal`. The lead verified with the source CLI that `x == 1.5` and `case 1.5:` both succeed on the Float member and both fail on the equal-looking Decimal member. Rule 3 now states that explicitly: extracting the literal into a constant annotated with the same union preserves the result.

## Disposition after the second review

| Issue | Resolution in the revised draft |
| --- | --- |
| Numeric identity, equality, patterns and coverage (C1, C2, C10) | Any integer-singleton producer can supply the exact integer, with its effects preserved. Keep fractional digits in the compile-time constant. Float matching binds a Float; a fractional expression is valid in a pattern, not in a type annotation. Thus runtime narrowing cannot reconstruct a source spelling, and §11.4 needs no special finite fractional coverage or ambiguous JSON decoder. |
| Float collisions and the reviewer’s alternative (N2) | The reviewer retracted reconstructing exact decimals from arbitrary fractional singletons and suggested using the shortest round-trip spelling. The shortest text for the binary Float nearest 0.1 is indeed `0.1`, but the exact binary value is 0.1000000000000000055511151231257827021181583404541015625. Round-trip spelling proves Float stability, not exact decimal equality. Keeping exactness at construction avoids assigning either decimal to a value reached by a runtime test. Exact constants with a default Float type have a precedent in the [Go specification](https://go.dev/ref/spec#Constants). |
| Order-independent join (N4) | Consider every producer together. In `[1, 2.5, price]`, a materialized Decimal price selects the exact Decimal construction for the constants. In `Float \| Decimal`, a fraction takes its default Float base. A general Float beside a materialized Decimal still needs an explicit choice. |
| Public callback lookup (C3) | Re-export moved public prelude names. `xs.map(length)` survives without introducing a second name search driven by an expected function type. `trim` still needs an import when passed bare. |
| Raw text and names (C4, S2, S3) | Triple quotes keep raw text in documentation and expressions. Raw multiline backslashes also have a precedent in [Kotlin strings](https://kotlinlang.org/docs/strings.html#multiline-strings). Decision 83 restores aliases in both domains. Their targets are the array predicates `some/every` and the asynchronous combinators `futures.any/all`; the latter names reflect [Promise.any and Promise.all](https://tc39.es/ecma262/multipage/control-abstraction-objects.html#sec-promise.any). Print the value spelling `none`. |
| Branches (S1) | The reviewer preferred checking ordinary unreachable arms. Decision 82 restores §§11.1–3: a type-decided branch or ruled-out case is skipped, including in a field-loop pass. The constants batch covers this with regression cases. |
| Smaller issues (C5–C9, C11, D1–D2, P1) | The proposal clarifies regex starts, the `op_call` naming exception, the `//` migration diagnostic, warned targets and Decimal representability. The plan sequences the compile-time std service before its numeric consumer. The proposal owns the language rule, with earlier alternatives labeled as history. |
| Syntax suggestions and ranges (S4, S5) | Keep warning-only calls that suggest assignment or slice syntax. A function value has no assignment expression to substitute, and a rewrite of labels or evaluation order needs proof. Keep the inclusive Range end. A saved slice has to distinguish `0..=-1` from `0..0`. |

## First review record

The following findings and recommendations describe the **earlier draft**. The disposition above is current.

## Findings affecting implementation

| Priority | Finding | Recommended resolution |
| --- | --- | --- |
| High · numeric literals (C1) | Rule 3 supplies an expected Decimal for overloaded operations such as `price + 1.5` and `price < 1.5`. Its pattern and equality paragraph specifies an **integer** pattern. It leaves `price == 1.5`, `case 1.5:`, and comparison with a literal-preserving constant underspecified. | Give an eligible literal or constant the expected numeric type from the other equality operand or the subject of a literal pattern. Test both operand orders, `!=`, a constant in a guard, Decimal fractions and an inexact integer against Float. Keep Rule 15’s distinction between a bare binding and a comparison pattern. |
| Medium · home modules (C3) | With `xs: Array<String>`, `xs.map(length)` currently works without an import. Rule 4 moves String’s `length` to `strings`. Finding a function from a call argument’s home and finding a bare callback are different lookups. The proposal mentions a possible import but gives no before/after row. | Document `import length from 'strings'` for the bare callback and cover it in the compatibility table. The reviewer also offered searching homes from an expected callback signature. That would introduce a new lookup rule in §13.1. |
| Medium · fractional coverage (C10) | For `r: 0.5 \| 0.25`, do the two corresponding cases exhaust the match? Rule 3 rules out deciding a fractional comparison from exact type keys. Exhaustiveness asks whether any subject can reach the end. Distinct decimal spellings can also round to the same Float. | Specify and test coverage for distinct and colliding rounded values. Counting both explicitly covered members of a finite union need not imply that different exact keys compare unequal. Keep Decision 71’s ambiguity rule for untagged JSON decoding. |
| Medium · batch dependency (P1) | The lexical and numeric batches extend one compile-time std service. The [plan](plan.md) lets the numeric batch start after enum constants. The [implementation notes](research.md) give the service ownership and operation semantics in prose. | Pin the shared type and result/error signatures before concurrent work, or make the lexical batch an explicit predecessor. Only the numeric branch needs the Decimal operation. |
| Lower · exact Decimal size (C9) | Rule 3 promises exact Decimal construction for exponent spellings. For `const d: Decimal = 1e999999999`, the implementation notes allow a representability diagnostic, but the proposal does not say when it applies. | State the failure contract for materializing a Decimal. Keep the type identity compact and avoid changing ordinary Float scanning as a side effect. |

The lead repeated the relevant probes with the source CLI and shipped std. For a Decimal parameter, `price + 1.5`, `price < 1.5` and `price == 1.5` each reported 5016. A fractional pattern against it reported 5422. A program evaluating `["abc"].map(length)[0]` through a local array returned 3 with no import. These results establish the pre-P6 baseline.

## Intentional choices that may surprise developers

- **The origin of a literal matters (C2, Decision 74).** Given `fn two() -> 2`, `const a = 2` and `const b = two()` have the same visible type. Only `a` supplies a number to construct as Float. The reviewer preferred accepting any singleton-typed expression and evaluating it once for effects. At the first review, Decision 74 limited the construction to written literals and constant aliases. The second review reopened it.
- **A constant can hide a type error until its value changes (S1, Decision 37).** With `const mode = "dev"`, the checker skips the body of `if mode == "prod"` and warns at the comparison. Changing the flag can expose errors. The reviewer preferred checking the dead branch in this case. The current rule follows §11.1’s handling of decided conditions.
- **Array and future aliases describe different operations (S2, Decision 50).** Array `some` applies a predicate. The proposed `futures.some` waits for a successful future. The reviewer preferred omitting the future aliases. The two domains are already distinguished by lookup: §13.1 does not search the module of a type nested inside `Array<T>`. The guessed unqualified overload collision in the review therefore does not follow from the spec.
- **The text of `none` is `"None"` (S3, Decision 33).** Lowercase would match the source spelling and the printing of `true` and `false`. The capitalization is deliberate.
- **Aliases and syntax suggestions get different treatment (S4).** A safe function alias is reformatted. `m.set(k,v)` and `xs.slice(a,b)` warn and keep their spelling. A rewrite to assignment must preserve expression context and evaluation order. The reviewer’s syntax-rewrite suggestion would require its own contract.
- **A Range preserves its written endpoint (S5, Decisions 66 and 73).** `0..=2` and `0..3` iterate the same integers and compare unequal. `xs[0..=-1]` selects through the last item, while the same range has no integer to iterate. This follows the approved distinction between sequence positions and integer bounds.

## Smaller corrections and documentation ownership

| Finding | Correction |
| --- | --- |
| C4 · docstrings | List the compatibility change for currently raw docstrings. Under Rules 14 and 21, a single backslash before `d` becomes an unknown escape, while `C:\tmp` silently gains a tab. |
| C5 · regex starts | Present the token list as examples of expression-start positions. Include a keyword, a brace and template interpolation, alongside the separate multiline bracket rule. |
| C6 · operator names | Include `op_call` in the naming exception referenced by §5.2, while assigning callable-struct behavior to Rule 24. |
| C7 · removed floor-division operator | An error suggesting only `math.div` and `math.floorDiv` sends Decimal callers to the wrong module. Suggest the unqualified calls that argument-dependent lookup resolves. |
| C8 · aliases and warnings | Rule 2 promises the target’s messages. Make the acceptance case explicit: a committed call to an alias of a warned target, or a use as a value, warns once. |
| C11 · examples and cross-references | Write “a Result holding no disposable.” Distinguish reverse creation order from an ExitStack’s registration order. Give tuple-element and inferred-lambda-result examples for widening and link the proposal to this review. |
| D1–D2 · DRY and cohesion | Link P21’s prospective numeric-join paragraph to P6 Rule 3. Keep the normative wording in P6 and label older Q&A as history so it cannot be mistaken for a competing decision. |
