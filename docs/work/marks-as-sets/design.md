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
  (S1 R8a/R8b) and their converters go. Phase 1 does this over the literal atoms; phase 2 swaps the
  atoms, touching only the marks module's constructors.
- **The atoms** `Live`, `Ista` (phase 2), `Confined`, `Disposing` (phase 3) are prelude unit types
  found as well-known declarations (`foundation/language/well-known/`, `checker.wellKnownType`), by
  entity, never by name. All four declared the same way; no value is needed of them.
- **Run modes stay their own vocabulary**: `Persistence`/`Mark`/`CodeMode` strings in
  `foundation/language/well-known/marks.ts` describe concrete runs (definition, runtime). One list
  of them (CodeMode derives from it), and one converter from a checker kind to a run mode, in the
  marks module, which lowering calls. It asserts (`unreachable`) on both kinds.
- **The marks module** (`checker/types/marks/`) is the one home for reading kinds: building the
  atoms, simple-ness, a code's kind to its run mode, a kind's text for diagnostics, the one-kind
  predicate (§3), the mark-parameter predicates (§4). Nothing else reads a mark's representation.
- **`Fn`'s defaults** (`Never`, `Captures`) live in its prelude declaration; the printer,
  written-type resolution and lambdas read them through one helper.

## 2. The order goes

Every `QualifierOrder` consumer and its fate: S1 §2 table. In short: `'ordered'` arms become
nothing (the covariant arm serves); inference overrides, `orderedAsIs`, `least`/`leastAllowed`,
the rule-2 suppression for marks go; `kindAdmits` becomes `within`; `markMaking`'s join is the
ordinary union, Rule 3 judging it. Phase 2 removes the mark half; the machinery then serves
sendability only, and phase 3 deletes it with `properties/qualifiers.ts` and `TypeRules.qualifierOf`.

`Fn`'s variances are read from its prelude declaration (`takes Args, gives Result, gives Kind,
gives Send`); `form-variance.ts` keeps no second table of them.

## 3. The one-kind rule (Rule 3)

One predicate in the marks module: whether a type may hold a function type whose `Kind` holds both
kinds, walking held parts through declared fields (`typesHeld`/`foldValue`, with a view that keeps
function types; S1 §4). In generic code a `Kind` "holds both" when it unites two kind sources not
provably within one kind (`M | Live`, `M | N`); a lone mark parameter stands for one kind.

Its callers, each an existing seam: `resolution/conformance/parameter-bounds.ts` (the one place a
type argument is judged: written, instantiated, probed), written `Fn` arguments in
`written/resolve-type.ts`, settling's Rule 4 choice (`settle.ts` `upperChoice`/`admits`: skip a
bound holding both), and a lambda's inferred mark (`call-kinds.ts`). Wording reuses 5607/5615.

## 4. Mark parameters (Rule 4)

`isMarkParameter`: the parameter's conditions imply `within Persistence` (P22's implication API).
`standsForOneKind`: `in Persistence`. String sniffing (`qualifierParameterOf`) goes for marks.
5692's text names `M: Persistence`.

## 5. Settling (Rules 6, 7)

- `kind-settling.ts` keeps only its head branch: a `K in Persistence` head defaults to the calling
  code's kind. A mark parameter with no lower bound settles by its written default, else 5100; std
  mark parameters that can lack one write `= Never` (`mock`, `calls`, `holder`, …), sendability ones
  in phase 3.
- Lowering's `rootInstance` reads the written default.
- Rule 7 is one general rule in relating/binding: a `Never` lower bound bounds no member parameter.

## 6. Sendability (Rule 5, phase 3)

- `Send` normalises in `functionType`, the one constructor every path takes, substitution included
  (S2 A4). It is a pure constructor beneath the checker, so the rule comes in through a seam
  (AGENTS.md "Normalize at construction"); never split between it and its callers.
- `sendability.ts`'s level becomes the set; its join is the union, so the `?? plainSend` fallbacks
  (both copies) go. Relevance (`'no'|'depends'|'yes'`) keeps its meaning for lifetimes.
- The `Sendable`/`Inert` bridge is "`Send` is `Never`" / "within `Confined`"; `Sendable` implies
  every `DataKind<K>` by `Never` being within every `K`.
- `let` widening (§4.3, §7.1) widens a `Send` to `Captures`, as today's to plain.

## 7. Migration

One rewrite pass per behavioural phase in `scripts/rewrite/passes/` (tree-based: `LiteralType` in a
`Kind`/`Send`/`Future`/`DataKind`/`Mode` position, `in Mark`/`in Sendability` conditions), run over
.ista, embedded test sources and spec fences; the manual remainder is S2 B2's list (fragments,
printed-text assertions, TS-built types). Passes whose output the change invalidates (`kinds`,
`kind-marks` emit old spellings) are deleted with it.
