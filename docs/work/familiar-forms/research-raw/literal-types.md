---
description: raw output of the research scout for proposal 6 rules 3, 20: integers into `Float`/`Decimal`, a `const` keeping its literal type — read before implementing those rules; probed on main at 4d93595d, verify against current code
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-11-19
last_updated: 2026-11-20
tags: [proposal-6, research, familiar-forms, raw]
---

# Research scout: rules 3, 20: integers into `Float`/`Decimal`, a `const` keeping its literal type

Unedited output of a research agent run while planning (model: opus). Its brief follows,
then its report. The digest is `../research.md`. Where they disagree, `../decisions.md` wins.

## Brief

Goal: estimate the implementation work for Rules 3 (an integer known at compile time fits where a `Float` or `Decimal` is expected, incl. joins, overload choice, patterns, `.` literals as exact `Decimal`) and 20 (a `const` keeps its literal type, widening rules; a decided branch stays unchecked) of `docs/proposals/6-familiar-forms.md` in the Istalang toolchain repo (/Users/arash/Projects/istalang). Read those rules, implementation note 4, their behaviour-table rows, spec-change lines and decisions (7, 26, 27, 37). The spec is `docs/spec/` (NOT yet edited). Orientation: `src/compiler/AGENTS.md`, `docs/arch/architecture.md` (outline with `rg -n '^#+ '` first; read checker sections), `docs/reuse/types-and-fitting.md` and `docs/reuse/calls-and-resolution.md` (outline first). Open findings: `docs/review/spec-review-2026-11-19.md`.

For EACH rule return evidence, not prose:
1. Current state: how literal types exist today (`checker/constructs/expressions/literals/`, `types/`), how an expected type flows into an expression (`types/fitting/expected.ts`), how joins of branches/array items are computed, how overload ranking works (`resolution/`), how constants are computed at compile time (`rules/computation/`) and lowered, how `Decimal` literals/values are represented, how literal patterns match (`constructs/patterns/`), how a `const`'s type is inferred today and whether literal types already widen anywhere. Paths + symbols.
2. Touch points: every file that must change incl. lowering/codegen constant emission, LSP hover, spec, tests; and repo `.ista` code that would change meaning (e.g. `const x = 5` now `5`-typed — count top-level and local `const` with literal initializers; places relying on `Int` inference).
3. Machinery to reuse so no second rule is written (e.g. where "union member a value goes into" is decided).
4. Size: rough new+changed LOC, tag S/M/L/XL (<100/<400/<1200/>1200) and what dominates.
5. Dependencies: Rule 3 relies on Rule 20 (literal-typed const converts). Shared units with Rule 1 narrowing, Rule 13 (enum constants), Rule 15. Which first.
6. Risks: anything making the text wrong or unimplementable, with evidence — e.g. type-argument inference from a literal (`Int`), `Json` union, exactness check at ±2^53, generic bodies checked once. Probe current behaviour with `node dist/cli/main.js check <file>` on files under /private/tmp/claude-501/scratch-p6d/.

Read-only on the repo. Use `tsm` (ts-refactor skill) for TS queries, `rg` otherwise. Report under 900 words.

## Report

I estimate **Rule 20 as M (~250 LOC: ~120 source, ~130 tests)** and **Rule 3 as L (~1,000 LOC: ~600 source, ~400 tests)**. Do Rule 20 first. Before Rule 3 starts, the spec needs answers on `==`, decimal literals in calls, and where widening applies (risks below). Every probe ran against the current `dist`; the files are in `/private/tmp/claude-501/scratch-p6d/`.

## Rule 20: a `const` keeps its literal type

**Current state**
- **How a literal gets its type:** `literalOrBase` (`checker/types/unions/unions.ts`) gives the literal type only where one of its base is expected, else the base. With nothing expected, `const n = 5` is an `Int` (probe d.ista).
- **Names already carry literal types:** `const c = k` with `k: "a"` gives `"a"`.
- **`let` already widens:** `checkVariableDeclaration` (`constructs/statements/variables.ts:192`) applies `widened` (`types/unions/widening.ts`) to a `let` only.
- **Nothing else widens a literal-typed name today** (probe d.ista): `[k]` is `Array&lt;"a"&gt;`, `ident(k)` is `"a"`, `P{v: k}` is `P&lt;"a"&gt;`.
- **Written literals already widen when inferred:** they are "fresh", via `freshLiteralOf` (`rules/placeholders.ts`), the `fresh` flag in `joinedLower` (`types/inference/fillings.ts`), and the `literal` field of `CallArgument`. All of these find a literal through `writtenLiteral(node)`, which has about 10 callers.
- **The decided branch is already built:** `decidedValue`, `decisions.ruleOut` (`constructs/expressions/control/control.ts`) and `decided-conditions.ts` skip both checking and lowering. That part needs 0 LOC.

**Touch points**
- Const typing in two places: `variables.ts` and `constructs/declarations/constants.ts`.
- `writtenLiteral` becomes a "compile-time literal" that also answers for a name of a literal const. It needs the binder, so it moves above `types/`. Its callers:
  - `constructs/expressions/call-arguments.ts:73`
  - `joining-literals.ts:147`
  - `literal-fields/items.ts:177`
  - `structs/literal-types.ts:153`
  - `indexing.ts:58`
  - `operators.ts:89`
  - `types/unions/equality.ts:160`, which would get the literal through `EqualitySide`
- Inlay hints and hover need no code, but will show `: 5`.
- Spec: §4.3 (reverses "`const s = "draft"` is a `String`"), §5.1, §7.1.

**Repo impact**
- 24 top-level and 26 local `const` declarations with literal initializers in `.ista` files; about 64 more in `.ts` test strings and 11 in the docs.
- Only 2 of them are compared or matched, and neither becomes decided.
- Expect error texts in tests to change from "found Int" to "found 5".

## Rule 3: compile-time integers into `Float` and `Decimal`

**Current state**
- `IntegerLiteral` goes through `literalOrBase`; `FloatLiteral` is always `floatType` (`constructs/expressions/expressions.ts:50-52`).
- Unions: `memberBuilt`/`formAdmits` (`constructs/expressions/postponed.ts`) pick the union member a value is built as.
- Joins: `agreedType` (`rules/agreement.ts`) and `commonType` (`types/unions/common-type.ts`).
- Overload ranking: the tiers in `resolution/choosing/choice.ts`.
- Constant values:
  - `literalForm` (`checker/surface/constant-form.ts`) is shared by the flow builder (`rules/flow/build/expressions.ts`) and by `Computation.#own` in `rules/computation/index.ts`.
  - Lowering's `constantValue` is in `lowering/tables/constants.ts`.
- `Decimal`:
  - It is an `extern struct` in `src/stdlib/decimal/decimal.ista`, with payload `[units, scale]`, normalized by `_of`.
  - It is not in `wellKnown` or `languageModules`.
- Literal patterns: `literalTypeOf`/`literalSelected` in `constructs/patterns/walk/members.ts`, and `literalKey` in `exhaustiveness/shapes.ts`.

**What it reuses**
- `literalOrBase` stays the one home for a literal's type.
- `formAdmits` gets an "Int member first" preference, the way `[]` prefers arrays today. That gives "`Float | Decimal` takes neither" for free.
- `literalForm` stays the one home for a literal's value.
- Nothing is added to `types/fitting/`.

**Touch points and rough LOC**
- `literalOrBase`, a split variant for inference, and the exactness check (`Number` round-trip; Infinity is refused): ~70
- A `Decimal` well-known entry: ~20
- `FloatLiteral` keeps its digits; today the scanner stores only `Number(text)` (`scanner/numbers.ts:107`). This changes the syntax contract: ~25
- `checkName` and the flow's variable read emit a constant for a literal const read as `Float`: ~45
- `literalForm` gains `Float` and `Decimal`; the `Unary` case in `Computation.#own` currently skips the type; a new `ConstantForm` kind plus `typesIn` and `constantValue`: ~70
- Overload rank (taken as is beats converted): `Application` must record converted literals: ~50
- Joins: `Produced` gets an integer flag, then `commonType` and the agreement re-record the literal: ~90
- `==` (`types/unions/equality.ts`): ~30
- Patterns and exhaustiveness keys: ~35
- Diagnostics (inexact, takes neither): ~30
- Spec: §3.1, §3.4, §4.1, §4.2, §6.3, §8.1, §11.3

## Dependencies
- Only Rule 3's "`const` converts" part needs Rule 20. Literals, overloads, joins, patterns and `Decimal` don't.
- Rule 1 also edits `checkName` and the name flow.
- Rule 13 also edits `ConstantForm`, `Computation` and `constantValue`. Run 13 and 3 one after the other, not in parallel.
- Rule 15 is in the same pattern walk but different leaves.
- Order: **20, then 3**. Rule 1 and Rule 13 can go before or after, but not at the same time as Rule 3.

## Risks
1. **Type-argument inference.** `joinedLower` calls `literalOrBase(value, upperBounds)`. Extending it as-is would infer `T = Float` in `const f: Float = ident(2)`, which breaks "a type parameter inferred from one is `Int`" (it is error 5001 today, as it should stay). The function has to split.
2. **Overload ambiguity.** The prelude has `add` for (Int, Int), (Int, Float), (Float, Int) and (Float, Float), with the same pattern for the other operators, plus `math.sqrt(Int)`/`sqrt(Float)` and decimal's (Decimal, Int)/(Decimal, Decimal).
   - Under Rule 3, `x + 1` and `1 + 2` get several applicable candidates.
   - The "most specific" rule can't separate them, since `Int` doesn't fit `Float`.
   - The new rank is required, and it also costs time in overload choice.
3. **`==` isn't covered.** Today `x == 1` with `x: Float` is warning 5421, "always false", and the branch is dropped (probe e.ista). `case 2:` compares with `==`, so Rule 3 must state `==` too, or the two disagree.
4. **The `.` literal reaches calls.** `test/corpus/numbers/invalid-decimal-floats.ista` expects `price + 1.5` and `price &lt; 0.5` to be errors. Under Rule 3 they check as an exact `1.5` through `add(Decimal, Decimal)`, which contradicts decimal.ista's "never a float" note. `Decimal(2.5)` is still an error, since there is only `from(Int)`.
5. **Decimal's value at compile time.** Top-level constants are pure values, so normalizing `[units, scale]` in TypeScript would be a second home for `_of`. Lowering would also have to know the natives' payload layout. Either pass both in through a seam, or settle for that duplication.
6. **Float literal types.** Rule 20 lists `Float` among the widened types, but §4.3 has no `Float` literal types. As a result `const p = 12.50; const d: Decimal = p` fails while the `Int` version works.
7. **Where widening applies.** Rule 20 doesn't say whether every literal-typed value widens (that changes the annotated cases above) or only an unannotated `const`, as in TypeScript, which needs per-name freshness.
8. **Warnings.** `const mode = "dev"; if mode == "prod":` gives warning 5421 on every build, as an annotated const does today (probe b.ista). Decision 37 doesn't say whether that warning should stay.
9. **Nested joins** such as `[[1], [2.5]]` and `[(1, "a"), (2.5, "b")]` aren't specified.
10. **Generic bodies are fine.** A literal against `T in Int | Float` is already an error (probe g.ista), so checking a body once loses nothing.
