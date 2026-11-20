---
description: per-rule implementation research for proposal 6 (familiar forms) — current mechanism, touch points, size, dependencies and risks of each of its rules; read before planning or implementing any of them
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-11-19
last_updated: 2026-11-20
tags: [proposal-6, research, familiar-forms]
---

# Proposal 6 — implementation research

Probed against `main` at `4d93595d`. Each research agent's full brief and report is in
`research-raw/`, one file per group of rules; the narrowing one (it also covers Rule 11) moved to
`../narrowing/research-raw/narrowing.md`. Rules 1 and 10 are now proposal 19's
(`../narrowing/research.md`) and Rule 12 proposal 20's (`../trailing-lambdas/research.md`). Sizes are new + changed LOC including tests:
S < 100, M < 400, L < 1200, XL above. Paths are under `src/` unless rooted elsewhere.

## Sizes

| Rule | Size | ~LOC | Dominated by |
|---|---|---|---|
| 2a `@Warn`, `unique`, `Map.set` | M | 200 | tests; the warning in `judgedCall` and function values |
| 2b `@AliasFor`, formatter, LSP | L+ | 1100 | `ista fmt` and LSP formatting given a checked program; code-action provider |
| 3 compile-time numbers into `Float`/`Decimal` | L | 1000 + 600 | overload rank, joins, exactness, `Decimal` constants; since: `==` on literals, decimal operands, fractional literal types |
| 4a `export … from` | L | 770 | binder chains, `export *` cycles, one exports reader for 7 sites |
| 4b primitive homes, lookup, clash | L | 470 | primitives as `extern struct`s, clash vs home modules |
| 5 operator lines indented, formatter `,` | M | 250 | item-start indentation the list loop doesn't track |
| 6 `%` truncates, no `//`, `div`/`floorDiv`/`mod` | M | 400 | 26 `//` sites; `%` audit in `time.ista`, `decimal.ista` |
| 7 slices clamp, negatives count from the end | S/M | 270 | `stdlib/positions.ts` `selectionOf`, `splicesOf`; the single-index path |
| 8 rounding default | S | 15 + tests | six `.ista` defaults (not `decimal.ista`'s 2-arg `divide`) |
| 9 open ranges iterate | S | 40 + tests | `_steps`/`bounded` with an optional count |
| 11 `?` on optionals | M | 230 | `propagate.ts`, `returns.ts`, three diagnostics |
| 13 enum constants | S/M | 150 | `ConstantForm` variant kind, `Computation` call case |
| 14 `"""` as text | M | 300 | scanner escapes, parser literal, formatter rewrite to template |
| 15 pattern over constant | S | 80 | binder probe + link-time check |
| 16 JSON fills defaults | L | 400 | defaults are static per call site; decoder needs presence at run time |
| 17 `_` fields private | M/L | 400 | ~8 field-naming sites without one resolution point |
| 18 explicit lifetimes | L | 150 new, −680 source, −450 tests | ~500 `.ista` lines migrated, judgment per site |
| 19 `op_` names | L (mechanical) | ~390 sites | renames; one name table is the only new logic |
| 20 `const` literal types | M | 250 | `writtenLiteral` → compile-time literal (≈10 callers) |
| 21 escapes `\r` `\0` `\xNN` | S | 40 | `scanner/strings.ts` `simpleEscapes`, `scanEscape` |
| 22 `none` prints `None` | S | 20 | one prelude `toString(self: None)`; union conformance exists |
| 23 regex literals | L | 700 | scanner decides `/` by previous token; node through ~10 phases |
| 24 `op_call` | M | 350 | struct callee → `ResolvedCall` with receiver; flow/lowering unchanged |

## Dependencies

- **19 → 6:** `Remaindering` requires `op_remainder`; `floorDivide` is deleted by 6, not renamed.
- **19 → 24:** `op_call` needs the `op_` naming exception (`fn op_call` is 4013 today).
- **20 → 3:** only the "`const` converts" part.
- **19 → 24 → 18:** with `op_call` in place, the lifetimes migration writes `hold e` once. Rule 18's block forms (`hold onExit { … }`, `start { await … }`) come with proposal 20, which needs no code here.
- **21 → 14:** one escape set.
- **4a → 4b:** the prelude re-exports primitives. Rule 23 needs neither: `regex` is loaded in every program, and `Regex` already has its home.
- **4a → 18:** the prelude re-exports `holder`, `onExit` and `start` from `lifetimes`.
- **Proposal 21 → all:** every batch starts after it; Rules 3 and 20 are built on its engine and join, and Rule 18's `holder()` gets its mark from its use-site inference.
- **5 ↔ 23:** a line-leading `/` in brackets.
- **13 and 3:** both edit `ConstantForm`, `Computation`, `lowering/tables/constants.ts`, so they are one batch.
- **Proposal 19 vs Rules 3 and 20:** both edit name reads (`access/names.ts`, flow `named`) and trigger the "always true" warning — a merge overlap; whichever lands second keeps one message.
- **17 → 18:** `Holder.kept`, `Deferred.run` become `_` fields once 17 lands (not blocking).

## Per rule: mechanism today and risks

**11 (`?` on optionals).** `control/propagate.ts`, `closures/returns.ts`, `rules/flow/build/control.ts`
(reuse `presentOr`). `x?` on a non-optional reports what `??` does (5406) until proposal 19 makes
both warnings.

**2.** Annotations are tables (`checker/rules/annotations/placements.ts`, `named.ts`). A body-less
header is parse error 2001 today. Calls go through `judgedCall`
(`resolution/applying/call-kinds.ts`); values through `recordValue`. `ista fmt` and LSP formatting
format a tree alone (`cli/commands/fmt.ts`, `lsp/providers/formatting.ts`); no code-action provider
exists. The proposal's `any` header doesn't match `some`'s marked signature
(`M fn some<T, M in Mark>(… Fn<(T,), Bool, M>)`). A rename must be recorded only where the target's
name resolves to the same function at the use.

**3, 20.** `literalOrBase` (`types/unions/unions.ts`) is the one home of a literal's type; `let`
widens (`types/unions/widening.ts`); written literals are "fresh" through `writtenLiteral` (≈10
callers), which must become "compile-time literal" (a name of a literal `const` too). The decided
branch is already unchecked (`decisions.ruleOut`): 0 LOC. Rule 3: `formAdmits` gains an Int-first
preference; `literalForm` gains `Float`/`Decimal`; `FloatLiteral` must keep its digits (scanner keeps
only `Number(text)`); overload choice needs a "taken as is beats converted" rank (the prelude's
mixed `add(Int, Float)` etc. otherwise tie); `joinedLower` must split so a type argument inferred
from a literal stays `Int`. `Decimal` normalization at compile time would be a second home of
`_of` unless passed in through a seam: the std seam on `ProgramOptions` (plan, Contracts). The conversion is a step in
checking, not a fit (`../type-algebra/decisions.md`): literal types join before values are built.

**4.** Primitives live in the binder's outermost scope (`binder/module/scope.ts`); argument-dependent
lookup is the checker's (`resolution/choosing/candidates.ts`: `argumentDependent`,
`declaringModule`, private). Exports are read directly at 7 sites. Clashes compare against the
prelude only (`constructs/declarations/functions/clashes.ts`). Witness search would have to keep the prelude:
today a user trait is met by `String` through the prelude's `length`, which breaks once `String`'s
home is `strings`. The human's answer moves a primitive's functions to its home with it
(`second-review.md`, choice 1), so the home finds them.

**5, 14, 21, 23.** Escapes have one home (`scanner/strings.ts`). Docstrings are raw tokens
(`templates.ts` `scanDocstring`); `const t = """…"""` is error 2101 (`layout/index.ts`). An
indented lone `"""…"""` body is taken as the docstring (`layout/bodies.ts`). `breakSeparatesItems`
(`layout/item-breaks.ts`) is a pure probe: the indentation error is reported where the token is
consumed. The formatter's list separators have one home (`formatter/layout/lists.ts` `commaList`).
Regex: the scanner must decide `/` by the previous token (a parser rescan would have to unrecord
comments and strings); amend its "context-free" banner. The checker may import no std, so it checks
a pattern through a function the compiler's builder passes in (the human's answer), wrapping
`compile()` of `stdlib/regex/natives.ts`, re2js's one entry point. re2js accepts `(?ims)`. `regex` joins the std modules every program loads (`ProgramOptions.roles`); `json`, the reason
once given against it, already is one. The pattern check comes through the std seam.

**6–9, 22.** `%` floors today, in one native (`runtime/run/primitives.ts`, `codegen/primitives.ts`,
`definition/instructions/primitive-ops.ts`); no compile-time folding. `math` has no `div`/`mod`;
`math` can't import `decimal`, so `Decimal`'s `div`/`mod` are declared in `decimal`. Slices have one
home (`stdlib/positions.ts`). Range iteration goes through `_steps`/`_cursor` (`prelude.ista`,
`range-natives.ts`). Error 5060 is in `checker/desugaring/templates.ts`; `"a" + x` on an optional
changes too.

**18, 24.** `hold` modifiers, `hold(name)`, labels and `drop` run through syntax, `constructs/statements/loops.ts`,
`checked-body.ts`, flow `keep`, `lowering/flow/hold-lists.ts`; nothing in the runtime. Must-use
(`rules/disposal/must-use.ts`) already checks at any depth; `_ =` must reuse its holding predicate.
`defer` is std (`prelude.ista`); `onExit` is it renamed, and requires `Unit` today. Calling a struct
value is 5506 (`constructs/closures/value-calls.ts`); `op_call` becomes a `ResolvedCall` with the
callee as receiver, which flow and lowering already handle. Usages to migrate: ~170 `hold …`,
~290 `_ =`, ~40 `drop <expr>`, ~70 `defer`.

**13, 15, 16, 17.** Constants and annotation arguments share `computeConstant`
(`checker/rules/computation/index.ts`); a variant call falls to 5026. Reuse `calledVariant`,
`#default`. Rule 15: bare names bind in `binder/constructs/patterns.ts`; top-level names resolve at
link time (`binder/link/index.ts`). Rule 16: the decoder is synthesized IR
(`lowering/synthesized/boundary/decoder.ts`); left-out defaults are computed in the fields
function's prologue from a static `omitted` argument, so run-time presence needs a new argument
kind (definition schema, codegen). Rule 17: top-level `_` privacy is `module-scope.ts` +
`link/exported.ts` (`isTestModule`); fields have no check, and ~8 sites name a field
(member access, literal fields, patterns, variant arguments, keys, keyed index, completion);
`FieldMember.declared.module` gives the predicate.

## Proposal text fixed

The research's corrections to the proposal's text were folded in on 2026-11-20: the formatter given
no checked program today, JSON defaults needing a run-time omitted argument, the behaviour table's
codes (`trim(s)` is 5103, the `@AliasFor` header 2001), `any`'s mark, `rem` (it is `%`), and Rule
23's garbled sentence. The narrowing ones went with proposal 19.
