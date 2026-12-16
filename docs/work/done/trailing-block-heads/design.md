---
description: design of trailing-block-heads — which heads take a trailing lambda (one predicate for parser, formatter and diagnostics); read before judging P1
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-12-16
last_updated: 2026-12-16
tags: [trailing-lambdas, parser, formatter, diagnostics, spec]
---

# Design

## The rule (§6.5)

A trailing lambda, in any of its three forms (`{ … }`, `fn(x): …`, the short form `g f(x)`), follows on its line
any **postfix value operand**, the one exception being the struct literal's head:

| head | takes one | example |
|---|---|---|
| camelCase name or member, its type arguments | yes (as on main) | `xs.map { … }`, `f<Int> { … }` |
| call | yes (as on main) | `g() { … }`, `g { a } { b }` |
| struct literal, `new` struct literal | **yes** | `Panel{title: "x"} {[ … ]}` |
| index | **yes** | `handlers[0] { … }` |
| parenthesized expression | **yes** | `(make()) { … }` |
| unwrap `!`, propagate `?` | **yes** | `opt! { … }` |
| tuple element | **yes** | `pair.0 { … }` |
| PascalCase name, path, or its type arguments | no: `{` builds a struct (§5.2) | `math.Point{…}` |
| literal, regex, collection literal, lambda, operator expression, `await`, … | no | |

Struct literals were never deliberately excluded (proposal 20 framed the rule as "the last segment's case
decides", never considering a literal's result as a head). Every new head is unambiguous: after a complete
postfix operand on its line, a `{` had no meaning but a struct literal after a type's name.

## One home: `canTakeTrailing` (`compiler/syntax/expressions/calls/readings.ts`)

- `canTakeTrailing(node)` is the whole head rule: `isCamelHead(node)` or `node.kind` among the postfix value
  kinds above. Every parser form already consults it (`braceParselet`, `shortFormParselet`,
  `parseDeclaredTrailing`), so the parser needs no other change; `withTrailing` builds the same tree as the
  explicit `head() { … }` (`Call{callee: head, arguments: [], trailing}`), so checker and lowering need none.
- `canFollowRegex` (parser `expression.ts`) states its reason by the rule, not by "a name-shaped left operand".
- The formatter's `leavesOutParentheses` (`formatter/expressions/trailing-lambdas.ts`) drops its own copy of
  the head rule: a call's empty `()` is left out before its trailing lambda where the callee reads the same
  without it, which is `canTakeTrailing(callee)` except a call without a trailing lambda of its own (its
  `()` would otherwise take the lambda itself, `f()() {…}` ≠ `f() {…}`). The `endsInTrailingLambda` reading
  is reused, not re-derived. An optional call keeps its `()`.

## Missing-comma hint (5642)

`[Stat{label: "a"} f(x)]` now parses as a short-form trailing lambda after the struct literal. The checker's
not-a-function report (`notFunctionReport`, value calls) gives 5642 whenever the call ends in the short form,
whatever its head: a path is named as written (`'m.a'`), any other head by its type (`'Stat'`). 5001/notFunction
stays for every call not in the short form. The callable-struct path (a struct with an `op_call` taking no
trailing lambda, `explanations.ts` `takesNoTrailing`) already reports 5642 for the short form.

As built (P1, lead-approved): 5642 is one message naming no head. A struct no `op_call` is declared for is no
callable value (`declaredFor`, `callable-structs.ts`), so `[Stat{…} draw(1)]` reports 5642 even beside another
struct's `op_call`, and any call of such a struct reports 5506 ("A Circle can't be called") instead of a 5001
argument mismatch against another struct's `op_call`.

## Spec

- §6.5 Parsing: the trailing-block head rule stated generally (the table above in prose): "after any postfix
  operand on its line — a name, member, call, index, struct literal, parenthesized expression, … — except a
  PascalCase name or path, or its type arguments, after which `{` builds a struct (§5.2)".
- §3.3 (brackets): "after a camelCase name or a call it is a trailing lambda" follows the same rule.
- Any other place listing the heads (cheat sheet, §6.2's callable struct values) is made consistent.

## Tests

Conformance cases under §6.5 for each new head in each form, the PascalCase/struct and literal negatives,
the missing-comma cases and the condition case; formatter round-trip cases beside its trailing-lambda tests.
