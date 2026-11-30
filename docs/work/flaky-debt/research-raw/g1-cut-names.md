---
description: G1 research (B137, B167, B206, B211) — why `cut-names.test.ts` "is reported by the parser alone" flakes, every currently failing cut found by an exhaustive sweep, the four mechanisms behind them and the fix at the level owning each; read before planning or fixing these rows, the cut-names property, or how the checker stays silent on a name the parser reported missing
owner: tech-lead
status: active
last_verified: 2026-11-30
last_updated: 2026-11-30
tags: [flaky-debt, checker, parser, recovery, cut-names, speculation, constants, closures]
---

# G1: names cut short report checker errors beside the parser's

Probes ran from `/tmp/g1` (scratch vitest configs importing the repo's kits, `root` set to the repo; a
`setupFiles` calling `fc.configureGlobal({ seed, path })` replays seeds against the real test).
Nothing under `src/` or `test/` was edited. Baseline: main at `e9f9bb8c7`.

## Verdict

Not one root cause: four. The flake itself is by construction: the property samples 300 of the
corpus's **8612** cuts at random (`fc.constantFrom`), and 5 of them fail today, so a run fails with
probability 1 − (1 − 5/8612)^300 ≈ **16%**.

| # | Mechanism | Rows | Owner of the fix | Failing cuts today |
|---|---|---|---|---|
| R1 | The generator makes cuts that are no cuts: the inserted `.` reads on into the next line's name, as §2.1 says it must | B137, B167, B206 (first half), B211 | the test's generator | 4 (and ≥ 20 more hidden by its span filter) |
| R2 | A lambda parameter whose pattern is cut short reports 5501 | B206 (second half) | checker, `nestedParameters` / `namedByPattern` | 0 in the corpus today (its program changed), deterministic by hand |
| R3 | A top-level const whose value holds a cut name reports 5026 | new, unfiled | checker, `rules/computation` | 1 (`const list = ItemList.<Int>{}`) |
| R4 | Type arguments holding a cut name flip to a comparison: both type-argument speculations roll back on any diagnostic | the route B206's 5501 came by | parser, `postfix.ts` + `patterns.ts` | 0 by the test's window; editor-visible cascades |

## Reproduction

Recorded seeds against the current corpus (indices into `cuts` shift whenever the corpus changes, so
old seeds go stale):

| Seed, path | Row | Now |
|---|---|---|
| -1781479670, "19" | B211 | **fails**: `5020 'Array' takes 0 type arguments, found 1. in "Int.\n  Array"` |
| -1521885457, "126" | B211 (K6) | **fails**, same cut |
| 1170543624, "81" | B206 | passes (stale index) |
| -1440770700, "70" | B206 5501 | passes: its program changed (below) |
| -1249580919, "179" | B137 | passes (stale index) |
| 697822198 | B167 | passes (stale index) |

Rather than more random seeds, every cut was checked (`/tmp/g1/repro.test.ts`, 739 s, ~86 ms per
cut). Exactly five fail:

```
#77, #93  5020 'Array' takes 0 type arguments, found 1.  "  String\n  Int.\n  Array<Int>\n"   (main, _main)
#83, #99  5020 'Array' takes 0 type arguments, found 1.  "  Int\n  Int.\n  Array<Int?>\n"     (main, _main)
#7354     5026 A top-level const needs a value compile time computes …  "const list = ItemList.<Int>{}"
```

#77–#99 are `test/corpus/arguments/one-function-type.ista` (the async-functions program of B167/B211),
whose two multi-line tuple result types put `Int` before `Array<…>` twice each.

## R1 — the generator's non-cuts

**Mechanism.** `cutsOf` inserts `.` after a named type's last name. In
`-> (\n  String\n  Int.\n  Array<Int>\n …)` the tuple's items are broken over lines. §2.1
(`docs/spec/02-lexical-structure/01-source-text.md`, *Continuation*): inside a bracketed list "a line
break separates two items … where the item before it could end there"; after `.` it can't, so the
break is whitespace. The parser follows it exactly: `parseQualifiedName` (`parser/grammar/parts/names.ts`)
eats `.` and then `parser.identifier()`, the cursor reading past the break (the rule's home is
`parser/grammar/layout/item-breaks.ts`, banner: "After an operator, a `.` … nothing asks, so the break
is read past"). The result is `Int.Array<Int>`: **no parse error at all**. The checker then reads
`Int.Array` as an associated-type path (§5.2) and `namedType` (`checker/types/written/resolve-type.ts`)
rightly reports 5020 (an associated type takes no type arguments) over the node's span, which starts at
`Int`, and 5132 "Int has no associated type 'Array'" over `Array`, which the test's window skips.

So the parser's recovery is right, the checker's two errors are right, and the test's premise ("the
parser reports the missing name") does not hold for this input. The fix belongs to the test.

**The family is wider than the failures.** Parsing every cut and asking whether the parser reports at
the cut (`/tmp/g1/parseonly`) finds, besides the 106 cuts `joinsNext` already drops, cuts whose text
parses with nothing reported near the cut:

- dot read on across a list's line break: `String.\n  Int` (×2), `Int.\n  Int` (×2),
  `Int.\n  Array<…>` (×4), `Decision.\n    Marker`, `snapConst.left.\n    snapConst…`,
  `sized.\n    widened…`, `b->\n    nodes()`; across a space: `pool. encode("file")`;
- a member removed from an optional call leaves a valid optional call: `o?.(3)`, `op?.(5)`,
  `p?.()`, `x?.()`, `maybe?.()`, `missing?.()`, `address?.()`, `arr?.()`, `mp?.()`, `deref()?.(`;
- a dot read on into a field's name inside struct braces, reported further on, not at the cut:
  `needed: Int.\n  log: …` (`Int.log`, then "Expected ',' … found ':'"), `form: S.\n  data: …`.

They pass today only because the checker's diagnostic happens to start outside
`[from, at]` (5132 on the member) or there is none. Any change to where a diagnostic is anchored turns
them red.

**Fix (test only, small, ~15 lines in `src/compiler/checker/cut-names.test.ts`).** Keep a cut only
when the parser reports at it: parse the cut text and require a parse diagnostic whose span starts at
or after `at` with only whitespace between (`text.slice(at, d.span.start).trim() === ''`). That
derives "is a cut" from the parser instead of mirroring lexical rules, so it subsumes `joinsNext`
(delete it) and drops every non-cut above while keeping the real ones (`Int.)`, `Shared.<Lease?>`,
`for k., v`, `echo<String.>(`). Parse diagnostics are plain `TextSpan`s (`spanIn` throws on them).
The banner's sentence "The parser reports the missing name" becomes the filter's stated reason.

**Red first.** A deterministic case beside the property: `cutsOf` of
`fn f() -> (\n  String\n  Int\n  Array<Int>\n):\n  ("a", [1])\n` holds no cut whose text reads
`Int.\n  Array` — red today (the cut is generated), green after. Then replay seed -1781479670,
path "19": green.

**Spec.** No change wanted: a qualified name may span a line break inside brackets by §2.1, and
`Int.Array<Int>` is a legal associated-type spelling. Making a trailing `.` end a list item would be
a language change for an editor-only nicety.

## R2 — a lambda parameter whose pattern is cut short reports 5501

**Mechanism.** `nestedParameters` (`checker/constructs/closures/nested-functions.ts`) types a parameter
by its annotation, else the type its pattern names (`wholeWrittenTypeOf` → `namedByPattern`,
`checker/constructs/declarations/functions/signatures.ts`), else the expected slot, else reports 5501.
`namedByPattern` accepts the pattern's type only where `entityOf(module, lastName(path))` is a type; a
cut path's last name is the empty identifier, which binds nothing, so the type is dropped and, with no
expected function type, 5501 is reported over the parameter (whose span starts at the cut's `from`).
A cut `NamePattern` (`fn(Int.)`) never names a type at all (`typingPattern` reads only struct patterns)
and lands on 5501 the same way. Reproduced by hand, no corpus needed:

```
const f = fn(Pair.{a}): a        → 5501 [49–57] + 2001 "Expected a name, found '{'"
const f = fn(Int.) -> Int: 1     → 5501 [26–30] + 2001 "Expected a name, found ')'"
```

B206's sample came from `held<(ista async fn(Int.) -> Int)?>(plain)` in
`test/corpus/arguments/async-fits.ista`; `2fe524824` (upcast `as`) rewrote it to
`plain as (ista async fn(Int) -> Int)?`, so the corpus no longer reaches R2 and the row's seed went
green without a fix.

**Fix (checker, small, ~5 lines).** A parameter whose pattern names something through a missing name
is typed with the error type, silently, as the pattern walk already does for the cut `NamePattern`
(`constructs/patterns/walk/pattern-kinds.ts:62`, "`a.` cut short … names nothing: the parser reported
it"). In `nestedParameters`, before reporting 5501: a pattern whose head path is cut short gives
`errorType` without a report. Struct pattern: let `namedByPattern` return `named` when its last name is
missing, so `namedType`'s existing `members.some(isMissingName)` returns `errorType` silently.

**Red first.** In `cut-names.test.ts`'s "a pattern whose type is cut short" group:
`const f = fn(Pair.{a}): a` and `const f = fn(Int.) -> Int: 1` report the parser's 2001 alone
(`reportedOnce`).

## R3 — a top-level const holding a cut name reports 5026

**Mechanism.** `Computation.#named` (`checker/rules/computation/index.ts`) refuses a `MemberAccess`
whose target has a type (`p.` with `p` a const) and otherwise falls to `#namedTypeValue`, which
refuses anything not a literal type or a fieldless struct, the error type included (`Int.`,
`ItemList.<Int>{}`). `refused` becomes 5026 over the node. The `Outcome` union already has the right
variant, `unknown` ("already in error", `forms.ts`), used for `Missing`/`Invalid`, but no path maps an
error-typed expression to it.

```
const x = Int.                        → 5026 + 2001
const x = p.        (p a const)       → 5026 + 2001
const list = ItemList.<Int>{}         → 5026 + 2001     (corpus cut #7354)
fn main(): const list = ItemList.<Int>{}   → 2001 alone  (local consts aren't computed)
```

**Fix (checker, small, ~3 lines).** In `Computation.of`, an expression whose checked type is the error
type is `unknown`: an error type always stands for an error reported where it arose. That is one rule
in the walk's entry, not an `isMissingName` check per node kind, and it also covers any other
error-typed operand a const holds.

**Red first.** `const x = Int.` at top level reports the parser's 2001 alone (in `cut-names.test.ts`,
or `rules/computation/index.test.ts`). File it as its own tracker row.

## R4 — type arguments holding a cut name flip to a comparison

**Mechanism.** `name<…>` in an expression is read as type arguments only inside
`parser.speculate` (`postfix.ts` `parseTypeApplication`), and `speculate` (`parser/parser.ts:273`)
rolls back whenever the attempt reported anything. A cut inside the brackets reports "Expected a name",
so the whole reading is dropped and `echo < String. > ("hi")` is parsed as comparisons; besides,
`namesTypesOnly` sees the empty name as not cased as a type and refuses too. A pattern's type arguments
(`patterns.ts` `parsePatternTypeArguments`) speculate the same way.

```
drop echo<String.>("hi")          → 5503 'echo' names several functions … + 5713 + 2001
held<(ista async fn(Int.) -> Int)?>(plain)
                                  → 5503 + 5406 + 5016 '>' isn't defined … + 5501 + three 2001s
case Box<Int.>{value as n}: drop n → 2001 ×3, 2012, 4000 'value' is not declared, 4000 'n' …
```

The test misses all but the 5501 because they start before the cut's `from`, but an editor shows
them while the user types a type argument. This is how B206's 5501 was reached.

**Fix (parser, medium; separate item, not needed to unflake).** The speculation should commit on
shape, not on silence: accept type arguments that closed with `>`, whose names are cased as types with
a missing name counting as neither, and that `endsTypeArguments`, keeping their diagnostics. That needs
a `speculate` that keeps what the accepted attempt reported (or the acceptance predicate run before the
roll-back decision). Both call sites should share one "type arguments after a name" decision (see
Quality, 3). Red first: a parser test that `echo<String.>("hi")` parses as a call of a
`TypeApplication` with exactly one diagnostic, at the cut; and the pattern counterpart.

## Plan

1. **R1** generator filter + its deterministic case (test-only; closes B137, B167, B211, B206's first
   half). Size small.
2. **R2** checker silence for cut parameter patterns (closes B206's second half). Small.
3. **R3** error-typed operands are `unknown` in const computation; file as a new row. Small.
4. Acceptance: rerun the exhaustive sweep (`/tmp/g1/repro.test.ts` pattern, ~12 min) — zero failing
   cuts, so the 300-sample property can't flake on today's corpus.
5. **R4** parser speculation as its own tracker row (medium); optional for the flake.

Order: 1–3 are independent; do 1 first since it alone removes 4 of the 5 failures.

**Risks.** R1's filter, if written too strictly (requiring the diagnostic exactly at `at`), would drop
real cuts before a line break; the whitespace-only rule avoids that, and the kept count should stay
near 8.5k of 8612 (check it once). R3's rule assumes the error type is never produced silently without
a diagnostic, the checker's existing invariant; a breach would hide a 5026, never add one. R4 changes
how ambiguous `<` reads in broken code only, but touches a hot disambiguation: needs the precedence
property tests and the parser's fuzzing.

**Option, not recommended now.** Sweeping all 8612 cuts deterministically in the `slow` tier (sliced,
`test/slices.ts`) would catch new families on every `verify` instead of by sample, at ~12 CPU-minutes.
Worth it only if cuts keep regressing after 1–3.

## Quality flags met on the way

1. **"Silent after a missing name" has no home.** Each consumer re-decides it: `isMissingName` checks in
   `resolve-type.ts:221` and `:276`, `pattern-kinds.ts:62`, `named-members.ts:36`, `callee-reads.ts:32`,
   `member-access.ts:285`, `struct-constraints.ts:73`, the binder's `qualified-paths.ts:22`; R2 and R3 are
   two consumers that forgot. Prefer deriving silence from the error type (R3's rule) over more
   per-site name checks; the path form `isMissingName(lastName(path))` repeats in three places
   (`pattern-kinds.ts`, `named-members.ts`, parser `trailing-lambdas.ts`) and wants one helper beside
   `isMissingName` in `syntax/tree/node.ts` (`cutShort(path)`).
2. **`Computation` has an "already in error" outcome but reaches it only for `Missing`/`Invalid`
   nodes**; error-typed names fall through to `refused` (R3).
3. **Two speculations decide one question differently.** Expression type arguments
   (`postfix.ts`: `namesTypesOnly` + `endsTypeArguments`) and pattern type arguments
   (`patterns.ts`: `continuingOperators`) each decide "is this `<` type arguments after a name" with
   their own rule, and both inherit `speculate`'s all-or-nothing roll-back (R4). One home for the
   decision, parameterized by what may follow, would remove the double standard.
4. **The test mirrors the lexer.** `joinsNext` re-encodes when a dot joins the next token (`..`,
   `?.[`) instead of asking the parser; R1's filter replaces it.
5. **A property over a finite constant set.** `fc.constantFrom(...cuts)` with `numRuns: 300` gives
   random partial coverage of a deterministic, enumerable space; failures surface by luck and seeds go
   stale whenever the corpus changes (four of six recorded seeds no longer reproduce). After 1–3,
   either accept that (the exhaustive run is the acceptance check) or move to the sliced sweep above.
6. **Cost per cut** is ~86 ms because each cut rechecks a whole corpus program; most of the 300 samples'
   time is checking code the cut doesn't touch. Not worth optimizing for this test alone.
