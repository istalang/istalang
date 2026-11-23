---
description: WIP language and checker design for P19, with outstanding language, compatibility and implementation questions to settle before approval.
owner: compiler
status: draft
applies_to: istalang
last_verified: 2026-11-23
last_updated: 2026-11-23
tags: [proposal-19, narrowing, planning]
---

# Narrowing design

**Work in progress.** The design builds on the [original investigation](research.md), [recorded decisions](decisions.md) and [earlier review](review-findings.md). [Proposal 19](../../proposals/19-narrowing.md) records the intended language feature. The suggestions below remain candidates for the next design session.

A read needs to know which test outcomes were required to reach it and what each outcome establishes about the value. The historical decisions cover `is not`, positive and negative branches, early exits, stable roots and dot paths, read-only enum variant fields, and redundant optional operations. The main remaining choices concern how these rules behave together.

The proposed `x is not P` negates the same membership test as `not (x is P)` and refuses a pattern that binds a name. For `??`, one candidate keeps ordinary fallback type checking and evaluates the fallback only when the operand holds `none`. For an optional chain, the candidate preserves its optional result, flattening and copy semantics. The generic warning boundary remains open below. P6 Rule 11 defines the optional and Result propagation paths.

## Fact contract

On baseline `b0b5024d0`, `checkIs` and `checkMatch` already share the pattern walk. Its `Take` produces guaranteed coverage and a matrix row. `remainingOf` combines exclusions over preceding cases. The binder tracks visibility of introduced names. Lowering runs after checking, so a narrowing lookup must remain available when a postponed expression is checked. [Pattern checker](../../../src/compiler/checker/constructs/expressions/control/match.ts) · [Pattern takes](../../../src/compiler/checker/constructs/patterns/walk/takes.ts) · [Remaining cases](../../../src/compiler/checker/constructs/patterns/exhaustiveness/remaining.ts)

The candidate contract is `factsAt(use, pass) → Region`. A region is unreachable or carries immutable facts. A value path uses bound root identity and an ordered sequence of proved stored field names or tuple positions. Preserve the semantic name of a struct field across changes in physical offsets. `assume(base, evidence)` extends one edge and `join(routes)` retains what follows from all reachable routes. On a join with an unrestricted predecessor, its incoming type participates in the result. Key completed reads by checked snapshot, occurrence, pass and incoming facts. Recompute a speculative read that depends on an unsettled variable after rollback.

N2a would consume value facts on plain names, N2c would add stored paths and N3 would add possible enum tags. An enum fact carries its receiver type and surviving tags. A checked narrowed read records the semantic source, selected result and any required projection. Instantiation resolves those records through existing body facts. The exact first-fork interface remains open below.

## Positive evidence, exclusions and budgets

A positive type test on stable `x: Int | String` establishes `Int` where `x is Int` succeeds. On failure it leaves the existing type difference. `x == none` and `x != none` contribute the same pair of outcomes, including when the operands are reversed. This rule follows built-in equality with `none` and introduces no general equality-based narrowing. Membership ignores conversions, so a value of `(None,)` compares unequal to `none`.

Many patterns describe a set that no user-level type denotes. For `Rejected(by, ...)`, a successful tag test establishes the variant and its payload even though `surelyOf` can yield `Never`. That `Never` describes how much a later case can safely subtract. On the true side keep the enum type plus its variant evidence. On the false side remove the tag only when the entire variant was covered. Apply the same rule to a tuple with a tested child and to an opaque struct with a tested field. For alternatives retain only consequences justified by every successful alternative, combining possible types/tags where the representation allows it.

Use P21's subject-specific membership, meet, difference and existing coverage budgets. A failed, refused or over-budget proof never invents an unreachable edge. An undecided generic test can still carry a symbolic fact conditional on its actual runtime success where the checked test supports one. Substitution may collapse a union or make a checked test decidable. An ill-formed pattern keeps its primary diagnostic. Matrix guards remain guards. [Coverage policy](../../../src/compiler/checker/types/algebra/coverage.ts) · [Trait-pattern tests](../../../test/unions/any-patterns.test.ts)

## Computing facts at a use

Identify a value by its bound entity and canonical stored path. Resolve a field or position through the existing checked access, respecting shadowing and scope. Keep positive and negative outcomes per checked test and field pass. At a read, follow the enclosing syntax regions and reachable preceding exits. Cache the result through existing body/entry lifetimes, keyed by site and pass and scoped to the current checked snapshot. A postponed lambda querying captured immutable values sees the facts guaranteed where its expression was created. A local function declaration must agree with the equivalent lambda at its declaration site. Reads outside the region see the declared type. [Binder flow](../../../src/compiler/binder/module/flow.ts) · [Pass tables](../../../src/compiler/checker/contexts/passes.ts)

| Construct | Facts at its use sites |
| --- | --- |
| `not A`, `A and B`, `A or B` | Negation swaps outcomes. The RHS of `and` sees A true, the RHS of `or` sees A false. For `and` true, accumulate both positive outcomes. For `and` false, join the A-false route and the A-true/B-false route. Apply the dual rule to `or`. Join only reachable routes. For one value, union possible types at a join. A route with no new fact contributes its incoming type. |
| `if / elif / else` | Each later test inherits the failures required to reach it. At the continuation join the branches that can reach that statement, including the implicit else. Thus `if a is None or b is None: return` establishes presence of both. |
| Exit, loop, nested function | Track normal completion separately from a block's last expression type. An earlier unconditional `return` still exits if text follows. Include calls typed `Never`, and resolve labelled `break` and `continue` to their own targets. A loop body sees its guard true. A break can reach the loop's continuation without the guard ever failing. A return from a nested function exits that function alone. |
| Match and comprehension | The case guard sees successful pattern facts, the case body also sees the guard true, and the next case sees only provable exclusions. A comprehension's produced expression sees its filter true. An introduced binding retains ordinary binder visibility even where a negative outcome teaches something about an existing name. |

Implement condition structure once where binder/checker can share syntax traversal as their callers require. Keep the typed facts in the checker. Its existing decided-condition reader still decides whether a branch is checked and lowered. Use immutable predecessor summaries and local joins so nested boolean expressions do not enumerate all truth assignments. Cache only completed reads. Cross-module edits, nested field passes and delayed checking must agree with a clean build. [Current condition evaluator](../../../src/compiler/checker/constructs/expressions/operators/decided-conditions.ts) · [Block checking](../../../src/compiler/checker/constructs/statements/statements.ts)

## Reading a narrowed value

The declared variable type stays available for writes, capture and diagnostics. For a successful `x is Int` on `any(Stringable)`, project the boxed value for the integer use. A failed test keeps the box for the residual `any(Stringable) - Int`. At a value read the checker records the semantic source and selected result, and for a proven variant the declaring enum, variant and member. After substitution a flow read can project a present optional, select an arm of a union, downcast a trait object, read a variant payload, or reuse the already-correct representation. Evaluate the receiver once. Preserve ownership, copy and lifetime behavior for direct and captured reads. `FieldRead` already distinguishes a stored field from a trait requirement, which a getter can satisfy. `PartStep` already supports selecting a variant payload. Reuse that machinery for `x.by` and `r.by`, including member completion at a partially typed receiver. [Field access](../../../src/compiler/checker/surface/checked-field.ts) · [Pattern parts](../../../src/compiler/checker/surface/checked-pattern.ts) · [Flow reads](../../../src/compiler/checker/rules/flow/build/parts.ts)

Issue the final-`elif` suggestion only when a reachable last test is proved true in its remaining region and replacement with `else` preserves evaluation effects and any bindings the body uses. Use 5422 for a pattern impossible given the narrowed subject, 5401 when preceding cases already exhaust it, and one redundant-optional warning per relevant source operator. Pin severity, spans and edits in tests. The proposal's general warning wording alone cannot make a binding-removing fix safe.

## Open questions

The November 20 review and the four November 23 reviewers raised the following issues. Existing human decisions are recorded in [decisions.md](decisions.md). Alternatives that would change one of those decisions need a new language decision.

| Question to settle | Evidence, options or consequence |
| --- | --- |
| How do we distinguish an unpackable optional, a proved-present value and an unknown generic? | An unconstrained `T` may contain `None`. Decide when to retain 5406, including when a proof exhausts its budget. Decide how a presence test on `T?` exposes the residual `T - None`, and how narrowing affects that residual. P6 Rule 11 settled propagation for boxed trait objects and the explicitly mixed Result/None error. Enumerate `??`, all optional-chain starts and postfix `?`. For `!`, choose the severity and number of diagnostics on an already-present value. |
| What types escape into inference? | `let y = x` after a presence check can lose optionality. A countdown initialized from `Int - 0` or an inferred array of that type can reject zero later. Decide whether mutable destinations widen flow-derived exclusions, how explicit annotations behave, and which changed overloads, trait choices or instantiations are intentional. P19’s “nothing stops compiling” claim needs revision. |
| Which bindings and paths are stable? | Specify ordinary module constants, per-context `ista const`, per-instance extern constants, destructured `let`, pattern binders, and captures. An accessor may be a getter. Decide if a literal subscript with proved storage should agree with dot syntax. Keep dynamic indices, calls and handle reads distinct. For a sendable closure over a narrowed union, decide which value is captured and which type is used for sendability and disposal. |
| Where does a fact hold? | Cover comprehension filters, match guards and subjects, a fallthrough after an exiting `else`, and lexical captures of local `fn` declarations and equivalent lambdas. Specify how a chained comparison such as `none != n < 3` propagates evidence about its middle operand while evaluating it once. |
| How strong is positive or negative variant evidence? | Excluding `Approved` from `Decision \| Int` still permits an integer. Settle when the entire receiver is known to have one tag, the effect on a nested match’s exhaustiveness and member completion, partial payload tests, guards and joins. Use existing field/getter/method collision rules. |
| Should the final `elif` suggest `else`? | The string-returning proposal example fails the shipped rule requiring `Unit` without an explicit `else`. Options include correcting the example or revisiting totality or the warning. An edit to `else` can discard effects or bindings and silently cover future variants. Keep 5401 for prior coverage distinct from 5422 for an impossible subject. Decide which message wins for `x is not limit` when the constant-shadowing rule also applies. |
| What can fork concurrently? | P6 delivers optional postfix propagation once (D1); P19 owns the redundant-operation warnings (N1). Decide the start and integration edges for N1/N2a, exact checked-read API and diagnostic ownership for N2b/N2c, numerical performance gates, and editor acceptance: hover at a use and inlay hints at declarations. |

Correct the normative proposal and its behavior examples after these choices are finalized. The [baseline probes](research.md#baseline-probes) give reproducible evidence for the compatibility discussion.
