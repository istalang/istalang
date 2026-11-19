---
description: raw output of the research scout for proposal 6 rules 6, 7, 8, 9, 22: `%` and `//`, slices clamping, rounding, open ranges, `none` printing — read before implementing those rules; probed on main at 4d93595d, verify against current code
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-11-19
last_updated: 2026-11-20
tags: [proposal-6, research, familiar-forms, raw]
---

# Research scout: rules 6, 7, 8, 9, 22: `%` and `//`, slices clamping, rounding, open ranges, `none` printing

Unedited output of a research agent run while planning (model: sonnet). Its brief follows,
then its report. The digest is `../research.md`. Where they disagree, `../decisions.md` wins.

## Brief

Goal: estimate the implementation work for Rules 6, 7, 8, 9 and 22 of `docs/proposals/6-familiar-forms.md` in the Istalang toolchain repo (/Users/arash/Projects/istalang). Read only those rules, their rows in "What changes in behaviour", their "Spec changes" lines, and the decisions citing them. The spec is `docs/spec/` (NOT yet edited for the proposal). Orientation: `AGENTS.md`, `docs/arch/architecture.md` (outline with `rg -n '^#+ '` first, read only relevant sections), `docs/reuse/stdlib-and-natives.md`, `docs/reuse/values-and-equality.md`. Open review findings: `docs/review/spec-review-2026-11-19.md`, `docs/review/proposal-issues-2026-11-19.md`.

Areas: `%`/`//` operators and `FloorDivisible` (scanner token, prelude, checker operator table, lowering, codegen, natives), integer/Decimal division, slices and slice assignment (arrays and strings), `Rounding` default in `math`, `decimal`, `toFixed`, `decimal.divide`, range iteration (`iterate` on ranges, open-ended ranges), `none.toString()` and `Stringable` for `T?` (template `${x}` error 5060), in `src/stdlib/`, `src/runtime/`, `src/codegen/`, `src/compiler/`.

For EACH rule return evidence, not prose:
1. Current state: the mechanism today (paths + symbol names); where the behaviour is decided (native TS, .ista, codegen, constant folding in the checker `rules/computation/`?). Note if the same rule lives in more than one place (e.g. compile-time folding AND runtime) — all must change.
2. Touch points: every file that must change, incl. spec chapters, tests, and repo `.ista` code/corpus/examples relying on the old behaviour (rg counts of `//`, `%` on possibly-negative, `round(`, `FloorDivisible`, `floorDiv`).
3. Machinery to reuse; duplication or missing seams you pass.
4. Size: rough new+changed LOC, tag S (<100) / M (100–400) / L (400–1200) / XL (>1200), and what dominates.
5. Dependencies on other rules (e.g. Rule 6's `Remaindering` requiring `op_remainder` depends on Rule 19's `op_` rename; Rule 22 and Stringable).
6. Risks: anything making the proposal text wrong or unimplementable, with evidence. You may probe current behaviour with `node dist/cli/main.js check|run <file>` on files you write in /private/tmp/claude-501/scratch-p6b/.

Read-only on the repo. Prefer `rg`; for TS symbol queries the `tsm` CLI (ts-refactor skill) works. Report under 700 words.

## Report

**Rules 6, 7, 8, 9, 22: implementation estimate.** Rules 6, 7, 8, 9 and 22 together are about M to low L (roughly 700–900 new+changed LOC). The static `//` rewrite and the test churn dominate. All paths are under `/Users/arash/Projects/istalang`. I probed with `node dist/cli/main.js` on files in the scratch dir.

## Rule 6: `%` truncates, no `//`, `div`/`floorDiv`/`mod`, `Remaindering`

**Current state**
- **Today's `%` floors.** It is the opposite of the proposal's.
  - `src/runtime/run/primitives.ts` has `floorDivide` and `remainder` (defined as `dividend - floorDivide(..)*by`).
  - `src/codegen/primitives.ts` has `intFloorDivide` and `intRemainder`, and `src/codegen/emit.ts:45-46` imports them.
  - `src/definition/instructions/primitive-ops.ts:60-61` keys `prelude.of('floorDivide'|'remainder','Int','Int')`.
  - `test/golden/extern-keys.txt:69` records the key.
- **Operator wiring.** `src/compiler/syntax/expressions/operators.ts:99-100` maps `'//'` to `call('floorDivide')` and `'%'` to `call('remainder')`. The token lists are in `src/compiler/syntax/tokens/index.ts:85`, `src/formatter/expressions/clarifying-parentheses.ts` and `src/compiler/parser/parse.test-kit.ts:177`.
- **Prelude.** `prelude.ista:1078-79` declares the externs, and `prelude.ista:1200` declares `trait FloorDivisible` (`floorDivide` and `remainder`).
- **Decimal.** `decimal.ista:147-164` defines `floorDivide` and `remainder` for Decimal, written in `.ista`.
- **No checker or compile-time folding exists.** I found no hits under `compiler/checker` or `compiler/lowering`, and `FloorDivisible` is not named in the checker. The behaviour lives in one runtime native plus the codegen helper, and I found no second implementation. The runtime and codegen paths share the native ops list, so they change together.
- **`math` has no `div`, `floorDiv` or `mod` today.** `math.ista` has only `abs`, `round`, `floor` and `ceil`.

**Touch points**
- Natives and ops: `runtime/run/primitives.ts`, `codegen/primitives.ts`, `codegen/emit.ts`, `primitive-ops.ts`, the golden file.
- Prelude: `prelude.ista` (the trait becomes `Remaindering`) and `prelude.test.ista:191,222`.
- Syntax: remove `//` from the scanner tokens, `operators.ts`, the formatter, the VS Code grammar (`test/vscode-grammar.test.ts` pins its reserved words to the scanner's), and the parse test-kit. Add a compile error naming the two functions (a new diagnostic).
- New `math.ista` functions: `div`, `floorDiv`, `mod`, each for Int. For Decimal, `decimal.ista` declares them itself (see Risks).
- `//` call sites: about 26 non-comment lines in `.ista` files. The 16 in `time.ista` are calendar maths that need floor semantics, so they become `math.floorDiv` and `math.mod`; the `%` there also needs checking. `decimal.ista` has about 8, and `decimal.test.ista` 5. `strings.ista` has 2 (non-negative, so they could use `div`), `prelude.ista:988` has 1, and the corpus has `test/corpus/run/{arithmetic,panic,panic-remainder,control}.ista`, `boundary/json-write.ista` and `concurrency/instances.ista`. `%` on possibly-negative values also needs an audit: `decimal.ista` has 7 sites, `time.ista` 10, plus `examples/FormBuilder/computed.test.ista`.
- Spec: §10.2, §8.4, §3.4, §10.3 and the cheat sheet. `docs/spec` has `//` or `floorDiv` hits in about 8 chapters.
- Tests: the arithmetic corpus and `decimal.test.ista` (`:59,:184`).

**Reuse and seams**
- Reuse `nonZero` (the panic for division by zero) in `primitives.ts`, and the existing Decimal `_ratio` helper.
- The truncating `div` and remainder are one-line bigint ops (`/` and `%`), so drop the floor-based `remainder`.
- Nothing is duplicated, but there is no pattern yet for a std module (`decimal`) adding overloads of another module's (`math`) names (see Risks).

**Size: M (about 350–450 LOC)**
- Natives and ops about 50.
- `.ista` functions about 80.
- Syntax removal and diagnostic about 60.
- Static `//` rewrite about 40 lines.
- Tests about 150.
- Spec about 80.

**Dependencies**
- `Remaindering` requires `op_remainder`, so Rule 19 (the `op_` rename) must land first or together.
- Without Rule 19 the trait would require `remainder`, and the new truncating native's name would clash with the prelude `remainder`, which today is the operator function.
- Do the two together.

## Rule 7: slices clamp

**Current state**
- Native only. `src/stdlib/positions.ts` has `selectionOf` (line 71), which panics unless `0&lt;=start&lt;=end&lt;=length`, and `selected`/`splicesOf` for the assignment form.
- `sliceBounds` and `sliced` already clamp, but only for `.slice(start,end)`, and they count negative indexes from the end.
- `ranges.ts` `bounded` and `countOf` are used for stepped ranges.
- Strings share the same helpers (`src/stdlib/strings/natives.ts`, `prelude/arrays.ts`, `prelude/strings.ts`).

**Touch points**
- `positions.ts` (`selectionOf`, `splicesOf`) and `positions.test.ts`.
- Corpus slice tests that expect a panic.
- Spec §19.3 and §10.2.

**Size: S, about 40 LOC changed and 80 of tests**
- The single home for arrays and strings is already in place.

## Rule 8: `HalfAwayFromZero` default

**Current state**
- Five `.ista` defaults, no native.
  - `math.ista:31`.
  - `decimal.ista:63` (`toFixed`) and `:180` (`Decimal.round`).
  - `decimal.ista:134,140,143` (the 4-argument `divide`).
- `decimal.ista:122` hardcodes `Rounding.HalfEven` inside the 2-argument `divide`. That is the 34-digit rounding the proposal says stays.

**Touch points**
- The six defaults above.
- Oracles: `math/rounding-oracle.test-kit.ts`, `decimal-oracle.test.ts` and `math-oracle.test.ts`.
- `math.test.ista` and `decimal.test.ista` (about 26 `round`/`toFixed`/`divide` hits), `test/suites/functions.test.ista:55`, and `test/corpus/numbers/decimal-outcome.ista`.
- Spec §19.2 and §3.4.

**Size: S (about 15 LOC plus test edits)**
- Careful editing only: change the 4-argument defaults but not line 122.

## Rule 9: open-ended range iteration

**Current state**
- `prelude.ista:1015` `iterate(self: Range)` calls the native `_steps` (`range-natives.ts:16`), which calls `bounded(range, ..)` and panics unless both ends exist.
- `_cursor(count, item)` at `:1035` takes a finite `count`.
- `ranges.ts:51-54` holds the panic text.
- The loop lowering goes through the generic `iterate` cursor (`checker/rules/flow/build/loops.ts:47`), so there is no range fast path to change.
- `prelude.test.ista:138-141` has `openEnd` with `for i in 3..:`. I did not check whether it asserts the panic.

**Touch points**
- `_steps` and `bounded` (count becomes optional), and a `_cursor` that has no count. That is either a count of `Int?` or a second cursor, so use the optional count rather than a copy.
- A start-less range still panics.
- Tests for `3..`, `10.. by -1` and `[for i in 0..:]`.
- Spec §8.4 and §19.3.

**Size: S (about 40 LOC plus tests)**
- Persistence is free: the cursor is a closure over start and step.

## Rule 22: `none.toString()` is `"None"`

**Current state**
- The prelude has `toString` externs and methods for Int, Float, Bool and String (`prelude.ista:1128-1134`). `None` is a primitive type (`foundation/language/primitives.ts`), and `T?` is `T | None`.
- Union conformance already exists (`checker/resolution/conformance/union-traits.ts`), which presumably checks each member, so adding `fn toString(self: None) -&gt; String: "None"` should be enough.
- Error 5060 is emitted from `checker/desugaring/templates.ts`. I confirmed it fires today on `${x}` for `x: Int?`.

**Touch points**
- One prelude function plus tests (`checker` test, template corpus).
- Spec §3.1, §8.4, §19.3.
- Probably a diagnostic-catalog test that uses 5060 with an optional.

**Size: S (under 20 LOC)**
- Template and `+` use the same `Stringable`, so `"a" + x` with an optional gets the change too, but the spec doesn't say so.
- No dependency on other rules. Rule 11 (`?`) is independent.

## Risks (proposal text)
1. **Rule 6 names `rem` but never defines it.** The invariant `a == div(a,b)*b + rem(a,b)` uses `rem`, which is not in the list of functions. It is presumably `%`. Also "all four panic" is `div`, `floorDiv`, `%` and `mod`.
2. **`math.div` and `math.mod` for Decimal ("Decimal follows Int").** `math` cannot import `decimal`, since `decimal` imports `math` (`decimal.ista:13`). The Decimal overloads must live in `decimal`, extending `math`'s names. Rule 4's argument-dependent lookup may cover this, but the proposal does not say so.
3. **Rule 7 says nothing about negative range bounds.** `xs[-3..]` clamps to the whole array, which silently differs from Python and from `.slice`. Backward stepped ranges (`xs[5..0 by -1]`) have no stated clamp. The current rule is `-1&lt;=end&lt;=start&lt;length`.
4. **Rule 6 changes the meaning of `%` on negatives.** Everything in `time.ista` and `decimal.ista` that relies on floor semantics, for example `decimal.ista:35`, `:243-244`, `:257` and `time.ista:52-58`, must be reviewed one by one, since a missed `%` still compiles.

I did not open the two review docs closely. A grep for these rules found only `spec-review-2026-11-19.md:23`, which mentions `${x}` on an optional (Rule 22).
