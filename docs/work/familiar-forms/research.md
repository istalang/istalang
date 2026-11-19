---
description: per-rule implementation research for proposal 6 (familiar forms) — current mechanism, touch points, size, dependencies and risks of each of its 24 rules; read before planning or implementing any of them
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-11-19
last_updated: 2026-11-19
tags: [proposal-6, research, familiar-forms]
---

# Proposal 6 — implementation research

Probed against `main` at `4d93595d`. Each research agent's full brief and report is in
`research-raw/`, one file per group of rules. Sizes are new + changed LOC including tests:
S < 100, M < 400, L < 1200, XL above. Paths are under `src/` unless rooted elsewhere.

## Sizes

| Rule | Size | ~LOC | Dominated by |
|---|---|---|---|
| 1 `is not`, narrowing | L | 1100 | a fact store by region (none exists), narrowed reads in the flow builder |
| 2a `@Warn`, `unique`, `Map.set` | M | 200 | tests; the warning in `judgedCall` and function values |
| 2b `@AliasFor`, formatter, LSP | L+ | 1100 | `ista fmt` and LSP formatting given a checked program; code-action provider |
| 3 compile-time ints into `Float`/`Decimal` | L | 1000 | overload rank, joins, exactness, `Decimal` constants |
| 4a `export … from` | L | 770 | binder chains, `export *` cycles, one exports reader for 7 sites |
| 4b primitive homes, lookup, clash | L | 470 | primitives as `extern struct`s, clash vs home modules |
| 5 operator lines indented, formatter `,` | M | 250 | item-start indentation the list loop doesn't track |
| 6 `%` truncates, no `//`, `div`/`floorDiv`/`mod` | M | 400 | 26 `//` sites; `%` audit in `time.ista`, `decimal.ista` |
| 7 slices clamp | S | 120 | `stdlib/positions.ts` `selectionOf`, `splicesOf` |
| 8 rounding default | S | 15 + tests | six `.ista` defaults (not `decimal.ista`'s 2-arg `divide`) |
| 9 open ranges iterate | S | 40 + tests | `_steps`/`bounded` with an optional count |
| 10 variant facts | M | 400 | `FieldRead` variant kind, enum-variant remaining |
| 11 `?` on optionals | M | 230 | `propagate.ts`, `returns.ts`, three diagnostics |
| 12 deferred calls | M/L | 300 + 450 tests | desugar rewrite 271 → ~90; parse starts; tests rewritten |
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
- **1 → 10:** variant facts read Rule 1's fact store.
- **12 → 18 → 24:** `hold onExit { … }` needs 12's block form; `hold start { await … }` needs async lambdas from `await`; 18's removals can land on `hold.it e`, and 24 turns it into `hold e`.
- **21 → 14:** one escape set.
- **4a → 4b → 23:** the prelude re-exports primitives; `Regex` found through its home.
- **5 ↔ 23:** a line-leading `/` in brackets.
- **13 vs 3:** both edit `ConstantForm`, `Computation`, `lowering/tables/constants.ts` — sequential.
- **1 vs 3:** both edit name reads (`access/names.ts`, flow `named`) — small overlap.
- **17 → 18:** `Holder.kept`, `Deferred.run` become `_` fields once 17 lands (not blocking).

## Per rule: mechanism today and risks

**1, 10, 11 (narrowing, `?`).** `is` regions are the binder's (`binder/module/flow.ts`); the checker has
no narrowing (`decided-conditions.ts`: "Nothing narrows"); a name's type is per entity
(`access/names.ts` `variableType`). The flow IR is built after checking, so regions must be derived
from the tree: at a read, walk its ancestors over test results recorded on each `Is` node (derive,
not a push/pop stack: postponed lambdas are checked after their branch). `decidedValue` already
composes `not`/`and`/`or`; share its shape. A narrowed `T?` read needs a `member` step in the flow
builder (`readAlong`), so note 2's "lowering needs nothing" is wrong. Hover is free; member
completion needs a per-receiver variant fact. Narrowing turns today's `x ?? 0` after
`if x is None: return` into error 5406, and a later `case None` into warning 5422. `?` today:
`control/propagate.ts`, `closures/returns.ts`, `rules/flow/build/control.ts` (reuse `presentOr`).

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
`_of` unless passed in through a seam.

**4.** Primitives live in the binder's outermost scope (`binder/module/scope.ts`); argument-dependent
lookup is the checker's (`resolution/choosing/candidates.ts`: `argumentDependent`,
`declaringModule`, private). Exports are read directly at 7 sites. Clashes compare against the
prelude only (`constructs/declarations/functions/clashes.ts`). Witness search must keep the prelude:
today a user trait is met by `String` through the prelude's `length`, which breaks once `String`'s
home is `strings`.

**5, 14, 21, 23.** Escapes have one home (`scanner/strings.ts`). Docstrings are raw tokens
(`templates.ts` `scanDocstring`); `const t = """…"""` is error 2101 (`layout/index.ts`). An
indented lone `"""…"""` body is taken as the docstring (`layout/bodies.ts`). `breakSeparatesItems`
(`layout/item-breaks.ts`) is a pure probe: the indentation error is reported where the token is
consumed. The formatter's list separators have one home (`formatter/layout/lists.ts` `commaList`).
Regex: the scanner must decide `/` by the previous token (a parser rescan would have to unrecord
comments and strings); amend its "context-free" banner. Extract `compile()` from
`stdlib/regex/natives.ts` to a module the checker may import, so re2js has one entry point. re2js
accepts `(?ims)`. A regex literal needs `regex` loaded with no import; the prelude importing it
would pull `json` into every program.

**6–9, 22.** `%` floors today, in one native (`runtime/run/primitives.ts`, `codegen/primitives.ts`,
`definition/instructions/primitive-ops.ts`); no compile-time folding. `math` has no `div`/`mod`;
`math` can't import `decimal`, so `Decimal`'s `div`/`mod` are declared in `decimal`. Slices have one
home (`stdlib/positions.ts`). Range iteration goes through `_steps`/`_cursor` (`prelude.ista`,
`range-natives.ts`). Error 5060 is in `checker/desugaring/templates.ts`; `"a" + x` on an optional
changes too.

**12, 18, 24.** Deferred calls are desugared in the checker (`checker/desugaring/deferred-calls.ts`)
to `Call.given` + a lambda over hoisted constants; lambdas already share captured `let`s through
cells and durable `retry` runs with them. A deferred lambda doesn't become async on `await` today
(5022). `&` is refused in a deferred call (5643) but allowed in a lambda. `hold` modifiers,
`hold(name)`, labels and `drop` run through syntax, `constructs/statements/loops.ts`,
`checked-body.ts`, flow `keep`, `lowering/flow/hold-lists.ts`; nothing in the runtime. Must-use
(`rules/disposal/must-use.ts`) already checks at any depth; `_ =` must reuse its holding predicate.
`defer` is std (`prelude.ista`); `onExit` is it renamed, and requires `Unit` today. Calling a struct
value is 5506 (`constructs/closures/value-calls.ts`); `op_call` becomes a `ResolvedCall` with the
callee as receiver, which flow and lowering already handle. Usages to migrate: ~170 `hold …`,
~290 `_ =`, ~40 `drop <expr>`, ~70 `defer`, 73 `spawn` deferred calls in `.ista` (+ TS-embedded).
`{` after a camelCase name makes `if ready {` and `[a b]` deferred blocks.

**Trailing-lambda parameters (added 2026-11-20, see `decisions.md` 21–25).** Names live in the
type: tuple items get optional labels (`(x: Int,)`), `Fn`'s Args tuple carries them, and the short
form `M fn(it: T) -> U` maps to `Fn<(it: T,), U, M>`. Labels never decide fitting, overload
distinctness or keys (positions stay `keyof`, proposal 12); they must survive substitution, joins of
equal labels, and printing. A trailing lambda's scope comes from its expected `Fn` type, so its body
waits as an untyped lambda's does. The spec's tuples chapter (`04-types/05-tuples.md`, "No named
tuples") is rewritten. Std `Fn<…>` shapes: 18 one-parameter, 3 comparers, 1 `reduce`, 18
zero-parameter, 5 packs.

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

## Proposal text to fix

- Note 2: lowering needs a narrowed-read step in the flow builder; `rules/flow/forward.ts` is now
  `rules/flow/solve.ts`, which runs after checking. Note 3: `checker/rules/annotations/`.
- Note 3: "`ista fmt` and the language server's formatting both have [the checked program]" is
  false today; Rule 2b builds it.
- Note 5: JSON defaults "through the one place" needs a run-time omitted argument.
- Behaviour table: `trim(s)` is 5103 today, the `@AliasFor` header 2001.
- Rule 2: the `any` example signature must carry `some`'s mark.
- Rule 6: `rem` is undefined (it is `%`).
- Rule 23: the sentence on a line-leading `/` is garbled.
- "Lost" misses narrowing turning `??` / `?.` / `case None` on a narrowed name into 5406 / 5422.
