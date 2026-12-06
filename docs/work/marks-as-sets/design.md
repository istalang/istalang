---
description: design contract for implementing proposal 23 — the one representation of kinds and sendabilities, where each rule lives in the checker, the seams, lowering's reading, the migration passes; read before any marks-as-sets phase
owner: tech-lead
status: active
applies_to: src/compiler/checker, src/compiler/lowering, src/stdlib/prelude, scripts/rewrite
last_verified: 2026-12-06
last_updated: 2026-12-06
tags: [design, proposal-23, marks, sendability]
---

# Design: marks as sets of kinds

File-level evidence: `research-raw/scout-marks.md` (S1) and `research-raw/scout-sendability-migration.md`
(S2); section refs below are theirs.

## 1. One representation per concept

- **A set of kinds is one checker `Type` within `Persistence`**, everywhere in the checker: a code's
  mark, a value's kinds, a `DataKind` argument, a future's mode. Simple is `Never`. Lists of kinds
  (S1 R8a/R8b) and their converters go in phase 2: today's lists encode `DataKind`'s exact reading,
  which Rule 8 changes, so this is behaviour, not structure. Phase 1 only routes readers.
- **The atoms** `Live`, `Ista` (phase 2), `Confined`, `Disposing` (phase 3) are prelude unit types
  found as well-known declarations (`foundation/language/well-known/`, `checker.wellKnownType`), by
  entity, never by name. All four declared the same way; no value is needed of them.
- **Run modes stay their own vocabulary**: the strings in `foundation/language/well-known/marks.ts`
  describe concrete runs (definition, runtime). The TS `Mark` folds into `CodeMode` (one list of
  run modes; the language deletes the word `Mark`); the TS `Persistence` is a run's kind, the same
  concept as the prelude's at run level. One converter from a checker kind to a run mode, in the
  representation file below, which lowering calls. It asserts (`unreachable`) on both kinds.
- **Two homes, split by layer.** The printer (`types/text`) and `modifiersOf`/`fnType`
  (`types/type`) sit beneath `types/marks` and must read a kind, so the *representation* (building
  the atoms, simple-ness, which kind a type is, the run-mode converter, `Fn`'s defaults) has one
  file in `types/type/functions/` (today's `mark-orders.ts` minus its orders, renamed for what it
  holds: `code-kinds.ts`). The *semantics* (a function's kind, the one-kind predicate §3, the mark-parameter
  predicates §4) stay in the marks module (`checker/types/marks/`). Nothing else reads a mark's
  representation. Beneath the checker-backed layers the atoms are recognized as the printer
  recognizes `Future` (`text/function-spellings.ts` `ownFutureValue`): a prelude declaration's
  reserved name (§13.1); above them, by `checker.wellKnownType`.
- **Run modes**: foundation's `marks` list becomes `codeModes` (type `CodeMode`); `definition`'s
  `codeMode` enum and `call-rule.ts` derive from it.
- **`Fn`'s defaults** (`Never`, `Captures`) are written in its prelude declaration and restated once
  as `fnDefaults` (`types/type/functions/function-qualifiers.ts`), since the printer has no program;
  a test pins the constant to the declaration.

## 2. The order goes

Every `QualifierOrder` consumer and its fate: S1 §2 table. In short: `'ordered'` arms become
nothing (the covariant arm serves); inference overrides, `orderedAsIs`, `least`/`leastAllowed`,
the rule-2 suppression for marks go; `kindAdmits` becomes `within`; `markMaking`'s join is the
ordinary union, Rule 3 judging it. Phase 2 removes the mark half; the machinery then serves
sendability only, and phase 3 deletes it with `properties/qualifiers.ts` and `TypeRules.qualifierOf`.

`Fn`'s variances are written in its prelude declaration (`takes Args, gives Result, gives Kind,
gives Send`), the language's statement of them. The implementation's one home stays
`form-variance.ts`, beneath the algebra, which has no program to read a declaration from; `Fn` is
never nominal (`fnType` builds a `FunctionType`). A test pins the declaration to the table.

## 3. The one-kind rule (Rule 3)

The rule is about declarations, not values: which of a declaration's type parameters reach a
`Kind` slot, through fields and nested declarations (`Box<M>` holding `Fn<(), Int, M>`, `Outer<T>`
holding `Box<T>`). Derive that once per declaration, memoised, reusing variance's walk
(`types/variance/variance.ts` `reach`/`derivedHeld`), which already walks exactly this structure.
Then one predicate in the marks module, "this kind type holds both kinds" (`Persistence`,
`M | Live`, `M | N`: two kind sources not provably within one kind; a lone mark parameter stands
for one kind), is asked of the argument at each such parameter and of a written `Kind`.

Its callers, each an existing seam: `resolution/conformance/parameter-bounds.ts` (the one place a
type argument is judged: written, instantiated, probed), written `Fn` arguments in
`written/resolve-type.ts`, settling's Rule 4 choice (`settle.ts` `upperChoice`/`admits`: skip a
bound holding both), and a lambda's inferred mark (`call-kinds.ts`). No new value walk. Wording reuses 5607/5615. Joins need no check: `Box<Live>` and `Box<Ista>`
have no join (`fitting/join.ts` builds no new union), so `[liveBox, istaBox]` is already 5301.

## 4. Mark parameters (Rule 4)

`isMarkParameter`: the parameter's conditions imply `within Persistence` (P22's implication API).
`standsForOneKind`: `in Persistence`. String sniffing (`qualifierParameterOf`) goes for marks.
5692's text names `M: Persistence`.

## 5. Settling (Rules 6, 7)

- `kind-settling.ts` keeps only its head branch: a `K in Persistence` head defaults to the calling
  code's kind. A mark parameter with no lower bound settles by its written default, else 5100; std
  mark parameters that can lack one write `= Never` (found by 5100 under verify: `mock`, `calls`,
  `holder` today), sendability ones in phase 3.
- Lowering's `rootInstance` reads the written default.
- Rule 7 is one general rule in relating/binding: a `Never` lower bound bounds no member parameter.

## 6. Sendability (Rule 5, phase 3)

- `Send` normalisation: none (plan.md "Decisions" 1, option c). `functionType` is the one
  constructor every path takes, substitution included (S2 A4), but it and `withTypeChildren` sit
  beneath the algebra with no rules; normalising there threads a rule through about 24 call sites.
  Hiding `Disposing` doesn't avoid it: `Captures - Confined` names it (probed).
- `sendability.ts`'s level becomes the set; its join is the union, so the `?? plainSend` fallbacks
  (both copies) go. Relevance (`'no'|'depends'|'yes'`) keeps its meaning for lifetimes.
- The `Sendable`/`Inert` bridge is "`Send` is `Never`" / "within `Confined`"; `Sendable` implies
  `DataKind<Never>`, and trait covariance gives every `DataKind<K>`.
- `let` widening (§4.3, §7.1) widens a `Send` to `Captures`, as today's to plain.

## 7. Migration

One rewrite pass per behavioural phase in `scripts/rewrite/passes/` (tree-based: `LiteralType` in a
`Kind`/`Send`/`Future`/`DataKind`/`Mode` position, `in Mark`/`in Sendability` conditions), run over
.ista, embedded test sources and spec fences; the manual remainder is S2 B2's list (fragments,
printed-text assertions, TS-built types). Passes whose output the change invalidates (`kinds`,
`kind-marks` emit old spellings) are deleted with it.
