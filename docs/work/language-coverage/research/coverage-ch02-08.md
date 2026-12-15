---
description: Raw test-coverage map of spec chapters 02-08 (lexical structure, literals, types, declarations, functions, variables and references, generics and traits), per feature, with gaps, risky untested combinations and diagnostic codes lacking negative tests
status: active
last_updated: 2026-12-15
---

# Coverage map: spec chapters 02-08

Method: read every section of `docs/spec/02..08`, then grep the test tree (`src/**/*.test.ts`,
`test/**/*.test.ts`, every `*.test.ista`, `test/corpus/**` with their `# outcome:` / `# error:`
headers, `test/regressions`, `test/spec-suites`), plus a script mapping every catalog code to the
test files naming it by number or by catalog key. No tests were run. "not found" means searched
(keywords, codes, message text, spec headings) and nothing asserted it.

Levels: **P** parse/scan only · **C+** checker accepts · **C-** checker rejects (code asserted) ·
**C-msg** rejects, asserted by message/span only · **R** compiled and run, output asserted ·
**PB** property-based (fast-check) · **S** only via a spec example (every non-elided spec module
example must check clean: `checker/check.test.ts` "doc examples"; examples declaring `main` also
run in the `spec-examples` golden).

Paths: `C:` = `test/corpus/`, `chk/` = `src/compiler/checker/`, `prs/` = `src/compiler/parser/`,
`scn/` = `src/compiler/scanner/`, `p13`/`p20`/`p25b`… = `src/compiler/proposal-*.test.ts`.

General observation: chapters 4, 5.2, 8.1, 8.5 and unions are very densely tested (dedicated
`test/unions/` with 32 files, `test/computed/` with 30, `chk/constructs/declarations/conditions/`
with ~25). Gaps cluster in the small "obvious" rules nobody wrote a case for, in runtime (R)
coverage of checker-only features, and in cross-feature combinations.

---

## §2.1 Source text

| # | Feature | Where tested | Level | Gap |
|---|---|---|---|---|
| 1 | Blocks by indentation | `prs/grammar/layout/layout.test.ts` (bodies, if chains, block expressions) | P | none |
| 2 | `#` comments to line end, no block comments | `scn/scan.test.ts` "keeps comments apart from tokens"; formatter comment tests | P | none |
| 3 | Top-level declarations in any order | incidental only (many corpus files declare after use); no dedicated case | C+ | thin |
| 4 | `;` separates statements only; `;` in a list is an error (2038) | `prs/grammar/list-separators.test.ts` "reports ';' in %s" (10 list kinds) | C-msg | none |
| 5 | `,` between statements is an error (2039) | list-separators.test.ts; `layout.test.ts` | C-msg/C- | none |
| 6 | match/select/type-match cases one per line | list-separators.test.ts describe "cases stand one per line" | P | none |
| 7 | Tab in leading whitespace is an error (1010), one per line | `scan.test.ts` "tabs (§2.1)" | P | none |
| 8 | `\n`, `\r\n`, lone `\r` line breaks | `foundation/text/line-map.test.ts` (PB), `scan.test.ts` fc lineBreak, `strings.test.ts` per break, `templates.test.ts` CRLF→`\n` | P, PB | thin: no parser/layout test of a whole CR-only or CRLF program (indentation, docstrings, multi-line templates) compiling and running |
| 9 | BOM ignored at file start, reported later | `foundation/text/source-text.test.ts`; `scan.test.ts` "reports a byte order mark past the start" | P | none |
| 10 | Index / template interpolation is one expression: line break is whitespace | `scn/regex.test.ts` "keeps division on a new line of a single interpolation"; `item-breaks.test.ts` "ignores line breaks inside template ${…}" | P | none |
| 11 | Bracketed lists: line break separates items (starts-item / continues-item tables) | `prs/grammar/layout/item-breaks.test.ts`; `item-break-properties.test.ts` (comma↔break commutes, break at any continuing operator, hostile inputs) | P, PB | none |
| 12 | Leading spaced operator must be indented deeper (2110) | `item-breaks.test.ts` | C- (P) | thin (one file) |
| 13 | Postfix bracket stays on operand's line | item-breaks.test.ts, `trailing-lambdas.test.ts` | P | none |
| 14 | `,` and line breaks mix; blank lines/comments neutral | item-breaks.test.ts "allows trailing commas, leading commas…", "ignores blank lines and comments" | P | none |
| 15 | Trailing commas; formatter keeps comma before glued `-`/`*`/slash literal | item-breaks.test.ts; `src/formatter/item-breaks.test.ts` | P | none |
| 16 | Identifiers ASCII; any Unicode in strings/comments | `scan.test.ts` totality over arbitrary UTF-16, "groups a run of unknown characters" (1001); `strings.test.ts` arbitrary text | P, PB | thin: no explicit case `café = 1` → 1001 with its span |
| 17 | No backslash continuation | not found | — | missing (low risk) |
| 18 | Import's bare names stay on its line | `prs/grammar/declarations/import-lists.test.ts` (by name) | P | thin |

## §2.2 Reserved words and modifiers

| # | Feature | Where tested | Level | Gap |
|---|---|---|---|---|
| 1 | Reserved word list | `scan.test.ts` `it.each(keywords)`; `test/vscode-grammar.test.ts` "highlights exactly the reserved words" | P | none |
| 2 | `keyof` reserved: no function/variable named `keyof` | not found (no negative case) | — | missing |
| 3 | 23 contextual words are names elsewhere (`type` field, `mut` param name, `fn get(`, `T.from`, variable `within`, `fn measure(shape: …)`, `case within:` binding) | vscode-grammar.test.ts (highlighter only); `heads.test.ts` "a name elsewhere" (modifiers only); `associated-and-constraints.test.ts` (`type:` field); `parameter-words.test.ts` (`fn g(mut = 1)`) | P, partial C+ | thin: no compiler sweep compiling+running each contextual word as variable, field, param, function |
| 4 | Modifiers in any order, formatter prints canonical order | `prs/grammar/parts/heads.test.ts` "modifiers in any order" per head place; formatter | P | none |
| 5 | Each once (2044), one per group (2045), misplaced (2046) | heads.test.ts, `declarations.test.ts` | C- (P) | none |
| 6 | `sendable` implies `inert` (no error, fmt drops `inert`) | heads.test.ts "a modifier implying another of its group" | P | none |
| 7 | Built-in type names only for std primitives (4019), lowercase primitive (4020) | `binder/bind.test.ts` (struct/alias/type param/variant named `String`/`Self`/`Bool`) | C- | none |

## §2.3 Docstrings

| # | Feature | Where tested | Level | Gap |
|---|---|---|---|---|
| 1 | First line of a declaration's body / module (comments before) | `prs/grammar/layout/docstrings.test.ts`; `C:text/docstrings.ista` | P, R | none |
| 2 | Bodiless declarations take it on the next line, deeper | docstrings.test.ts (extern fn, extern struct, braces struct, trait requirement) | P | none |
| 3 | Fields/variants/aliases/constants take none: raw string | docstrings.test.ts "triple quotes in a declaration list" | P | none |
| 4 | `"""…""".method()` on first line is an expression | docstrings.test.ts "a receiver on the first line" | P | none |
| 5 | Raw text, ends at first `"""`, template layout | `scn/templates.test.ts` "docstrings" | P | none |
| 6 | Left open runs to EOF, error at opener | templates.test.ts "reports a docstring with no closing delimiter"; `C:text/invalid-docstrings.ista` | C- | none |

## §3.1 Literals

| # | Feature | Where tested | Level | Gap |
|---|---|---|---|---|
| 1 | Strings `"`/`'`, escape set | `scn/strings.test.ts` "decodes any text written with any mix of escapes" | PB | none |
| 2 | `\0` before digit is an error (1018) | strings.test.ts "refuses ambiguous NULs", "explains the octal reading" | C-msg | none |
| 3 | `\xNN` exactly two hex (1017), `\u{…}` 1–6 hex scalar (1004) | strings.test.ts | C-msg | none |
| 4 | Other escape is an error (1003) | strings.test.ts; `C:text/invalid-docstrings.ista` | C- | none |
| 5 | Raw `"""` in expression position | docstrings.test.ts, templates.test.ts | P | thin: runtime value of a raw string with backslashes/`${` not asserted |
| 6 | Regex literal syntax, flags (1015/1016/1019), nonempty one-line | `scn/regex.test.ts` (10 tests), formatter `regex.test.ts` | C-msg | none |
| 7 | RE2 check also in unreachable branch (3002) | `program/program.test.ts` (`if false: /a(/`) | C- | none |
| 8 | Flag group canonical `ims` order, constructors keep text | `chk/constructs/desugaring/regex.test.ts`; `src/stdlib/regex/regex.test.ista` | C+, R | none |
| 9 | Regex vs division; inside interpolation; after `>` of type args | regex.test.ts, `prs/.../postfix.test.ts`, formatter regex | P | none |
| 10 | Template writes `(v).toString()`; non-Stringable is error (5026) | `C:text/templates.ista`, `C:text/invalid-templates.ista` | R, C- | none |
| 11 | Optional of Stringable interpolates value or `none` | not found as a runtime case (only incidental in `narrowing/let-narrowing.test.ts`) | — | thin |
| 12 | `\${`, lone `$` plain | templates.test.ts | P | thin (no R) |
| 13 | `#` comment inside `${…}` | templates.test.ts "keeps a value spanning lines as code, its comments…" | P | none |
| 14 | Template nesting limit (1014) | templates.test.ts "reads values nested past the limit as text" | P | none |
| 15 | Template without values is a constant; with values not compile-time (5001) | `C:text/invalid-templates.ista` | C- | thin |
| 16 | Tagged template = `tag(texts, ...values)`, any callable | `C:text/tagged-templates.ista` (fn, method, fn value) | R | none |
| 17 | Multi-line dedent rules; escapes read after indentation | templates.test.ts "removes the same indentation…"; templates.ista | P, R | none |
| 18 | Unterminated template / `${` runs to EOF, error at opener | templates.test.ts "malformed" | C-msg | none |
| 19 | Number forms, `_` between digits (1005), lowercase radix, no octal, `2.toString()`, `0..10` | `scn/numbers.test.ts` (every base, every JS float, PB) | P, PB | none |
| 20 | Arrays, maps, `[:]` | collections corpus (`arrays`, `maps`) | R | none |
| 21 | Spread takes any iterable (string chars, range ints); map spread items must be tuples; `[...m]` is an array of entries | `C:collections/spread-wraps.ista`, `spread-overloads.ista`; `prs/.../atoms.test.ts` | R, P | thin: `[...m]`→array of entries only parsed; string-char spread only incidental |
| 22 | Tuples, `()` Unit | `C:values/tuples.ista` | R | none |
| 23 | Ranges, open ends, `by` step, zero step panic | `C:collections/ranges.ista`, `steps.ista`, `panic-zero-step.ista`, `src/stdlib/ranges.test.ts` | R | none |
| 24 | Struct/variant literal forms; braces/block after variant error | `C:values/literals.ista`, `C:variants/invalid-calls.ista` | R, C- | none |
| 25 | Duration literals, units; fractional duration error (1009) | `scn/numbers.test.ts` (any magnitude/unit); used at runtime in `C:run/delays.ista`, suites | P, R | thin: no case asserting a duration literal works in a module that doesn't import `time` while `Duration` is not visible there |
| 26 | Lambdas `fn(x): x * 2` | see §6.4 | — | — |

## §3.2 Indented values

| # | Feature | Where tested | Level | Gap |
|---|---|---|---|---|
| 1 | Opens after `=` of const/let/assign/field default, `return`, entry `:`, item `-` | `prs/grammar/expressions/literals/indented-values.test.ts` "indented value openings"; `chk/constructs/expressions/literals/indented-values.test.ts` | P, R | thin: field-default and `return` openings only parsed |
| 2 | Named form `T:` builds struct; alias of anon struct; `new T:`; variant named → error | chk indented-values.test.ts "meaning by type…", "refuses a variant named before a block" | R, C- | none |
| 3 | Generic named form `return Pair<Int, String>:` | parser indented-values.test.ts only | P | thin |
| 4 | Nowhere else: headers, lambda `fn(x):`, labels, inside brackets | parser indented-values.test.ts "nowhere else and parser refusals" | P | none |
| 5 | Lines at one column; first line at/left of opening ends it; nothing after opening (2040) | parser test "ends the indented value at the first line at or left of the opening line"; 2040 by span | C-msg | none |
| 6 | Entries: key, `key:` block, `key: T:`, shorthand, spread, comprehension last | parser + checker tests ("supports shorthand names, a leading spread, and a trailing struct comprehension") | R | none |
| 7 | Items: `- key:` anonymous keyed, `- T:`, `-` alone, `- -1`, `-1` no item (2042), `- - 1` error (2041) | parser test lines 186–318 (by span) | P, C-msg | none |
| 8 | What it builds by entry kinds (table) | checker test "types an untyped indented value as an anonymous struct / Map / Array" | R | none |
| 9 | Map keys quoted, any text (reserved words), later duplicate wins | checker test "builds a Map of quoted keys (screaming snake case and reserved words), spreads and duplicate keys" | R | none |
| 10 | Errors: items+keys (2048/2049), quoted+names (2051/2052), comprehension in map (2053), single field without name | parser + checker tests | C- | none |
| 11 | Same value, field and evaluation order as brace form | checker "commutation property: indented values vs brace and bracket literals"; "evaluates fields in written order" | PB, R | none |
| 12 | Computed at compile time where entries are | checker "computes top-level constants built with indented values" | C+ | none |

## §3.3 Brackets

| # | Feature | Where tested | Level | Gap |
|---|---|---|---|---|
| 1 | Casing decides `{` meaning; PascalCase non-struct before `{` reported | `prs/.../struct-literals.test.ts`, `trailing-lambdas.test.ts`; `C:variants/invalid-calls.ista` | P, C- | none |
| 2 | Map literal for any `IndexAssignable + Default` type, spreads assigned | `C:collections/declared.ista` (Bag) | R | none |
| 3 | `[]` array / `[:]` map when a union holds both; 5300 when nothing decides | `chk/list-separators.test.ts` "empty [] and [:] literals against union types" | C+, C- | none |
| 4 | Literal agreeing on no type builds the one expected union member (`[1, [2]]` as Tree/Json) | `chk/constructs/declarations/bodies/recursive-aliases.test.ts`, `types/identity/recursive-*.test.ts`, `C:generics/phantom-recursive-alias.ista` | C+, R | thin (Json member case R only via std json tests) |
| 5 | Items agree on join, any order; expected type decides | `test/unions/optional-join.test.ts`, `chk/types/fitting/fitting-order.test.ts` | C+ | none |
| 6 | Empty literal types from uses; `Never` if stays in function; error if it flows out | `chk/wiring/body/scopes/open-locals.test.ts`; `C:collections/invalid.ista`; `C:generics/invalid-local-uses.ista` | C+, C- | none |
| 7 | Later duplicate key wins (bracket form) | indented form only (above) | — | thin |

## §3.4 Numbers

| # | Feature | Where tested | Level | Gap |
|---|---|---|---|---|
| 1 | Int arbitrary precision | `prelude.test.ista`, `decimal.test.ista`, `C:boundary/json-*.ista` | R | none |
| 2 | `/` on Int/Float yields Float, IEEE div by zero | `C:run/arithmetic.ista`, `runtime/run/compiled/primitives.test.ts` | R | none |
| 3 | `div`/`%`, `floorDiv`/`mod` zero divisor panics | `C:run/control.ista`, primitives.test.ts, `C:run/removed-floor-division.ista` | R | none |
| 4 | Decimal `/` 34 digits half-even, panics on zero | `decimal.test.ista`, `decimal-oracle.test.ts` | R, PB | none |
| 5 | Int-fixed expression constructs Float/Decimal; exact representability (2^53+1) | `chk/numeric-constants.test.ts`, `constructs/agreement/numeric-agreement.test.ts`, `test/suites/functions.test.ista` | C±, R | none |
| 6 | Fractional literal keeps digits until destination; inferred const keeps them across reads/modules | numeric-constants.test.ts ("keeps unannotated immutable literal bindings narrow", "reused numeric constant"), `numeric-assignments.test.ts` | C±, R | none |
| 7 | Overload/union prefer default base; `Float \| Decimal` takes 1.5 as Float; patterns/equality in subject's representation | numeric-constants.test.ts ("preserves the default base…", "compares and matches in the representation of the subject") | C±, R | none |
| 8 | Decimal size limits, 5032 | numeric-constants.test.ts, numeric-agreement.test.ts | C- | none |
| 9 | Numeric joins `[[1],[2.5]]` | numeric-constants.test.ts "joins all fresh producers" | C+ | none |

## §4.1 Built-in types and conversions

| # | Feature | Where tested | Level | Gap |
|---|---|---|---|---|
| 1 | Only implicit conversions: literal→base, member→union, value→any, nominal→anon, fn→async fn, 1-tuple↔element | `C:unions/conversions.ista` (header lists each); `test/unions/conversions-and-literals.test.ts` | R, C± | none |
| 2 | `Never` operations allowed and give `Never` (members, call, index, await, `?`, `!`, `??`, field loop, pattern) | `chk/wiring/body/facts/decisions.test.ts`, `test/unions/normalization.test.ts`, `p23` | C+ | thin: no table-driven case of every listed operation on a `Never` value |
| 3 | `while true` without break is `Never` | `C:run/control.ista`, `C:closures/loops.ista` (incidental) | R | thin |
| 4 | `Unit` is `()` | incidental | C+ | thin |
| 5 | Primitive homes, aliases/re-exports denote same primitive | `chk/home-modules.test.ts` | C+ | thin (one file) |
| 6 | Type table rows (Slot, Future, Instance, Inbox, Shared, WeakRef…) | owned by ch15–19 | — | out of scope |

## §4.2 Unions

| # | Feature | Where tested | Level | Gap |
|---|---|---|---|---|
| 1 | Meet `&`, difference `-` | `test/unions/written-operators.test.ts`, `meets.test.ts`, `difference-patterns.test.ts`, `fields-and-keys-through-parts.test.ts` | C±, R | none |
| 2 | Difference RHS must be testable (5140), bare generic name rules | `chk/types/written/type-operators.test.ts`; `test/unions/instantiated-tests.test.ts` | C- | thin (5140 one file) |
| 3 | Difference over tuple: items read-only (`t.0 = 0` error) | written-operators, open-literals, `chk/rules/flow/build/parts.test.ts` | C- | none |
| 4 | Meet field/item reads; writes refused unless `exactly` | `test/unions/meets.test.ts` ("reads a field both sides require as the meet…", "refuses writing…") | C± | none |
| 5 | Type param inferred through `T & Int`, `T - None` | `test/unions/waiting-on-unknowns.test.ts`, `propagation.test.ts` | C± | none |
| 6 | `keyof(A, B)` / `any(X, Y)` errors with suggestions; bare forms | `prs/grammar/types.test.ts`, `src/formatter/type-operators.test.ts` | C-, P | none |
| 7 | Precedence (`A \| B & C - D`, `A - B - C`, `Int - 0?`, `Int - -1`, `fn() -> A \| B`) | types.test.ts, formatter type-operators | P | thin: parse only, no checker case proving `Int - -1` semantics |
| 8 | Set: flatten, dedupe, `Never` drops, literal/instance/fn/any absorption | `C:unions/normalization.ista`, `test/unions/normalization.test.ts`, `absorption.test.ts` | R, C+ | none |
| 9 | Struct vs its anon struct stay apart; factored forms interconvert | `test/unions/equivalent-forms.test.ts`, `conversion-parts.test.ts` | C± | none |
| 10 | Collapse under substitution | `C:unions/collapse*.ista` (4 files) | R | none |
| 11 | `T??` is `T?`; `Map.get` optional vs `has` | `C:unions/json.ista`, `C:generics/optionals.ista`, `C:collections/stored-none.ista` | R | none |
| 12 | Conversion into union: own member, param member, one other conversion; several → error | `C:unions/conversions.ista`, `invalid-conversions.ista` | R, C- | none |
| 13 | No conversion through `&` or inside a handle (`Slot<Int>` ≠ `Slot<Int \| String>`) | `C:unions/invalid-conversions.ista`, `C:generics/invalid-variance.ista`, `variance-conversions.test.ts` | C- | none |
| 14 | Built from expected type: the one member a literal/lambda/bare variant fits | `C:unions/conversions.ista`, `test/unions/tests-as-membership.test.ts` | R | none |
| 15 | Unions never inferred; join; least-wrapped (`Int`/`(Int,)`) | `test/unions/relations.test.ts`, `C:unions/invalid-optional-join.ista`, `chk/check.test.ts` | C± | thin for least-wrapped 3-way case (one file) |
| 16 | `None` join exception | `C:unions/optional-join.ista`, `test/unions/optional-join.test.ts` | R | none |
| 17 | Field every member names reads per member, read-only; literal test narrows; `->` doesn't narrow | `chk/constructs/declarations/conditions/shared-fields.spec.test.ts`, `literal-equality-shared.spec.test.ts`, `shared-fields-layouts.spec.test.ts` | R, C± | none |
| 18 | No other member method applies; call through visible trait | `test/unions/union-meets-trait.test.ts`, `C:unions/member-dispatch.ista`, `chk/resolution/conformance/union-traits.test.ts` | R, C- | none |

## §4.3 Literal types

| # | Feature | Where tested | Level | Gap |
|---|---|---|---|---|
| 1 | Literal type in inferred const; `let` widens | `test/unions/relations.test.ts`, `chk/types/parts/widening.test.ts`, `C:unions/literals.ista` | R, C+ | none |
| 2 | Literal stays open in tuple/branch/argument until settled | `test/unions/open-literals.test.ts` | C± | none |
| 3 | `1.m()` / `(1,).m()` receivers choose as `m(1)` | written-operators.test.ts | C+ | thin (one file) |
| 4 | Fits base; base never fits literal | `test/unions/conversions-and-literals.test.ts` "…never base into literal" | C± | none |
| 5 | `case "draft" as d` gives literal type | `C:unions/collapse.ista`, `member-parameters.ista`, `uses-json-and-members.test.ts` | R | none |
| 6 | Lone literal meets trait via base by value; through `&` only literal's own | `C:unions/literal-references.ista`, `invalid-literal-references.ista` | R, C- | none |
| 7 | Widening of sendable fn types in joins (covariant only) | widening.test.ts, fitting-order.test.ts, `test/suites/functions.test.ista` | C+, R | none |
| 8 | Invariant part never widens (`if c: [k1: 1] else: [k2: 2]` error) | not found | — | missing |
| 9 | Branches of one generic type agree on args (`Result<Never, String>`) | `chk/constructs/closures/returns.test.ts` | C+ | thin |

## §4.4 Type annotations

| # | Feature | Where tested | Level | Gap |
|---|---|---|---|---|
| 1 | Required on declared fn params (5129) | `chk/constructs/patterns/parameter-patterns.test.ts` | C- | thin (one file) |
| 2 | Default gives param type (`fn retry(times = 3)`) | `C:arguments/named.ista`, `open-locals.test.ts` | R | none |
| 3 | Return type inferred; recursive fn must write it (5007) | `chk/check.test.ts`, `order.test.ts`, `C:closures/invalid-closures.ista` | C- | none |
| 4 | Recursive lambda takes result from expected fn type | not found explicitly | — | thin |
| 5 | Lambda param types from expected type | §6.4 | — | — |

## §4.5 Tuples

| # | Feature | Where tested | Level | Gap |
|---|---|---|---|---|
| 1 | Tuple values copied, `==` structural, sendable iff elements | `C:values/tuples.ista`; `chk/types/identity/identity.test.ts`; algebra tests | R, C+ | thin: tuple sendability only C+ |
| 2 | `(x,)` vs `(x)` | `prs/.../atoms.test.ts` | P | none |
| 3 | One-element tuple ↔ element conversion, once, not inside collections/fn types | `C:packs/single-tuples.ista`, `chk/rules/computation/index.test.ts`, `test/unions/variance-conversions.test.ts`, `C:generics/invalid-variance.ista` | R, C- | none |
| 4 | `(None,)` never `none`; test never sees through | `test/unions/tests-as-membership.test.ts`, `layout-at-instantiation.test.ts`, algebra-oracle sweep | C+, PB | none |
| 5 | `t.0`, `t.0.1`, `t.0 = v`, `&t.0` | `C:values/tuples.ista`, `C:values/semantics.ista`, `chk/values.test.ts` | R | none |
| 6 | Destructuring in const/let/for/assign, `_` | `C:values/tuples.ista`, `C:closures/qa-edges.ista`, statements.test.ts | R | none |
| 7 | Can't discard a known disposable | `chk/rules/disposal/explicit-ownership.test.ts` | C- | thin |
| 8 | Destination guides fresh items (`d, _ = (1.25, other())`) | `chk/numeric-assignments.test.ts` | R | none |
| 9 | Declaration targets: nested patterns, struct rest, `as`; fallible → 5203 | `C:values/invalid-targets.ista`, `C:patterns/invalid-refused-targets.ista`, `test/computed/rest-patterns.test.ts` | R, C- | none |
| 10 | Arity mismatch per level (5202) | `C:values/invalid-tuples.ista` | C- | none |
| 11 | Assignment targets incl. `Pair{first: p.x, second} = q` | `prs/grammar/statements/statements.test.ts` | P | thin: struct-literal assignment target not run |
| 12 | Each place written once (5217); runtime-equal places left to right | `chk/constructs/statements/distinct-places.test.ts`, `C:values/invalid-targets.ista` | C± | thin: `*x, x->a = t` and runtime left-to-right order not run |

## §4.6 Type aliases and type `match`

| # | Feature | Where tested | Level | Gap |
|---|---|---|---|---|
| 1 | Alias = same type; generic aliases | widespread (`test/unions`, `test/computed`) | R | none |
| 2 | Static fn on alias belongs to aliased type (`Entries.empty`, `Optional.default`) | `C:anonymous-structs/aliases.ista` (`Pair.of`), `C:unions/traits-and-values.ista`, `C:anonymous-structs/invalid-static-clash.ista` | R, C- | none |
| 3 | Alias of anon struct builds it with `{`; alias of struct decl only a type | `C:anonymous-structs/aliases.ista`, `invalid-aliases.ista` | R, C- | none |
| 4 | Plain enum alias qualifies variants (`Hue.Red`) incl. patterns | `C:anonymous-structs/aliases.ista`, `invalid-aliases.ista` | R | none |
| 5 | Recursive aliases guarded (`A \| Int`, `A?`, `keyof(A)` errors) | `chk/constructs/declarations/bodies/recursive-aliases.test.ts`, `alias-arguments.test.ts`, `p5` | C- | none |
| 6 | Regular rule | `alias-cycles.test.ts`, recursive-aliases.test.ts | C- | none |
| 7 | Equi-recursive identity (two spellings one type) | recursive-aliases.test.ts, `types/identity/recursive-*.test.ts` | C+ | thin: no R of a value crossing between two independently written recursive aliases inside containers |
| 8 | Recursive alias in unions/patterns (`Forest` is `Tree`, `x is Tree`) | `recursive-holdings.test.ts`, `recursive-uses.test.ts` | C+ | thin (R) |
| 9 | Spelling in messages; preferred alias for compiled names | `lowering/tables/keys/recursive-names.test.ts`, `test/computed/match-use-spelling.test.ts` | C+ | none |
| 10 | Type match cases, keyword forms, `_` default | `test/computed/type-match.test.ts`, `C:computed/type-match.ista` | R, C± | none |
| 11 | Nested condition positions read by variance | `conditions/nested-conditions.test.ts`, `nested-patterns.spec.test.ts` | C± | none |
| 12 | `infer`, joined at several positions, through trait args, in `or` (5871) | `test/computed/infer-constraints.test.ts`, nested-conditions tests | C± | none |
| 13 | `exactly` union subject never matches (5892) | `conditions/checks/case-checks.test.ts`, nested-conditions.test.ts | C- | none |
| 14 | Unreachable case warning (5893) | case-checks.test.ts, independent-rows.test.ts | C- | none |
| 15 | Union subjects distribute; no case → `Never`; `@OnEmpty` wording | `type-match-properties.test.ts`, `type-match-uses.test.ts`, `chk/rules/annotations/hints/hints.test.ts` | C±, PB | none |
| 16 | Reduction in generic body / unreduced opaque | `type-match-known-subjects.test.ts`, `accepted-aliases.test.ts` | C± | none |
| 17 | Kinds of unreduced use | `chk/rules/kinds/data-kind-bounds.test.ts` "a type match of types not known yet" | C± | none |
| 18 | Recursion via structs; endless reduction errors | `test/computed/recursive-match-identity.test.ts`, `type-match-expansion.test.ts`, `type-match-finiteness.test.ts` | C± | none |
| 19 | `infer` only in a case (5172) | `C:computed/invalid-type-match.ista` | C- | thin (one file) |

## §5.1 Top-level declarations

| # | Feature | Where tested | Level | Gap |
|---|---|---|---|---|
| 1 | Compile-time const values (literals, none, lambdas, tuples/structs/variants/collections) | `C:closures/constants.ista`, `C:run/variance-constants.ista`, `C:collections/constants.ista`, `invalid-constants.ista` | R, C- | none |
| 2 | Enum ctor in const binds positional/named/rest, defaults computed | `C:values/field-defaults.ista`, `C:generics/enums.ista`, `chk/rules/computation/variants.test.ts` | R | none |
| 3 | Default needing runtime → error | `C:values/invalid-field-defaults.ista` | C- | none |
| 4 | Capture-free lambda only; lambda in default may use ctor's type args | `chk/rules/computation/lambdas.test.ts`, `C:closures/constants.ista` | C± | thin |
| 5 | Top-level const destructures | `C:patterns/invalid-refused-targets.ista` only | C- | thin: no R of a valid top-level destructuring const |
| 6 | Shared struct can't be built in a const | `C:values/invalid-shared-structs.ista` | C- | none |
| 7 | `ista const` context constants | see §7.1 | — | — |

## §5.2 Structs

| # | Feature | Where tested | Level | Gap |
|---|---|---|---|---|
| 1 | Construction, shorthand, positional single field, `(id)` | `C:values/literals.ista`, `invalid-literals.ista` (5204) | R, C- | none |
| 2 | Fieldless struct bare; braces error (5206); generic fieldless `Tag<Int>` / from expected | `C:patterns/bare-structs.ista`, `invalid-literals.ista`, `chk/constructs/expressions/structs/structs.test.ts` | R, C- | thin for generic fieldless value from expected type |
| 3 | Spread update first and once (5205), `struct{...req}` | `C:values/literals.ista`, `invalid-literals.ista` | R, C- | thin (5205 one file) |
| 4 | Naming conventions (4012/4013), `op_` names | `binder/bind.test.ts` | C- | none |
| 5 | `_field` visibility (5031): reads, writes, refs, labels, patterns, keys, `->`, `["_n"]`, test-module import | `chk/field-privacy.test.ts` (one big list), `narrowing/variant-facts.test.ts` | C- | none |
| 6 | Field defaults: compute per literal, use earlier fields, infer type, spread runs none, panic names struct | `C:values/field-defaults.ista`, `field-default-reading-its-struct.ista`, `invalid-field-defaults.ista`, `src/stdlib/prelude/error-trace.test.ts` | R, C- | none |
| 7 | Variant defaults trail; last may be rest | `chk/resolution/choosing/binding/binding.test.ts` | C- | thin |
| 8 | Associated types: declare, read `T.Name`, opaque on params, cycles (5136) | `test/computed/associated-*.test.ts`, `C:computed/associated-and-constraints.ista` | R, C- | none |
| 9 | Anonymous struct types: identity order-free, `struct` dropped in type sites | `C:anonymous-structs/identity.ista` | R | none |
| 10 | Wider struct is an error with open-form hint (5882) | `chk/types/fitting/fit/wider-structs.test.ts` | C- | thin (one file; not inside optional/union/type arg each) |
| 11 | `struct{…}` literal typing (expected, union member, own) | anonymous-structs corpus, choice.test.ts rows | R | none |
| 12 | Nominal → anonymous conversion (variance, nested, not annotated) | `C:anonymous-structs/conversion*.ista`, `invalid-conversion.ista`, `C:anonymous-structs/invalid-annotations.ista` | R, C- | none |
| 13 | Mapped struct types | `test/computed/mapped-types.test.ts`, `key-types.test.ts` | R, C± | thin: errors (several entries 5164, invalid key name 5163, keys not names 5162) asserted only as `length > 0`, no code |
| 14 | `keyof`, `S[K]`, bare `keyof S`, `keyof({})` Never | `test/computed/key-types.test.ts`, `key-properties.test.ts` | R, C± | none |
| 15 | Member-param key `Entry<S, K in keyof(S)>`, `AnyEntry` union, `e.apply(&settings)` | `C:computed/keys-and-entries.ista`, `key-types.test.ts` | R | none |
| 16 | Field order: visited in name order, evaluated as written | `C:anonymous-structs/evaluation-order.ista`, chk indented-values, `lowering/values/struct-layout.test.ts` | R | none |
| 17 | Recursive struct finiteness (5211) incl. alias | `C:values/invalid-declarations.ista`, recursive-aliases.test.ts | C- | none |
| 18 | Getters: read as field, chained, on primitives/enums, `?.` | `chk/constructs/declarations/functions/members/getters.test.ts` | R | none |
| 19 | Getter shape rules (self only, not async), `fn get get(` | getters.test.ts, `prs/.../declarations.test.ts` (2081) | C- | none |
| 20 | One meaning per name (field/getter/method/keyed op_index) | getters.test.ts, `member-names.test.ts`, `keyed-reads.test.ts` (5226) | C- | none |
| 21 | Getter never stored (==, hashing, JSON, patterns, spread, field loops, places) | getters.test.ts "a getter is never stored" (5 cases) | R, C- | none |

## §5.3 Enums

| # | Feature | Where tested | Level | Gap |
|---|---|---|---|---|
| 1 | Variant fields like params, defaults, rest | `C:variants/fields.ista`, `calls.ista`, `invalid-calls.ista` | R, C- | none |
| 2 | Braces after variant in declaration (2043) | `prs/.../declarations.test.ts`, `p7` | C- | none |
| 3 | Variant is a ctor fn: binding, type args explicit/inferred | `C:variants/calls.ista`, `chk/constructs/expressions/structs/variants.test.ts` | R | none |
| 4 | Fieldless variant called `Expired()` warned; `List()`, `Opt.Nothing<Int>()` | `p7`, variants.test.ts, `chk/patterns.test.ts` | C± | none |
| 5 | Variant as function value (qualified, bare by expected result) | `C:variants/function-values.ista`, `invalid-function-values.ista` | R, C- | none |
| 6 | Built only by call; braces/block/`case V{…}` errors | `C:variants/invalid-calls.ista`, `invalid-patterns.ista`, chk indented-values | C- | none |
| 7 | Bare variant qualification; ambiguity across module enums | `p7`, `chk/constructs/closures/returns.test.ts`, `C:unions/invalid-matching.ista` | C± | thin: "adding/importing an enum qualifies previously-compiling bare uses" not tested as an edit |
| 8 | Exhaustive match on enum | `chk/constructs/patterns/exhaustiveness/*.test.ts`, `C:variants/patterns.ista` | R, C- | none |
| 9 | Generic enum with default `E = Error` | `C:generics/enums.ista` | R | none |

## §5.4 Shared structs

| # | Feature | Where tested | Level | Gap |
|---|---|---|---|---|
| 1 | Built with `new` only, and only shared (5218/5219, 2025) | `C:values/invalid-shared-structs.ista`, `invalid-literals.ista`, struct-literals.test.ts | C- | none |
| 2 | `->` read/write, `*x` whole value, `new T{...*other}` | `C:values/shared-structs.ista`, `C:closures/shared-places.ista` | R | none |
| 3 | `x.field` is an error (5221) | `C:values/invalid-shared-structs.ista` | C- | none |
| 4 | Struct pattern doesn't take a shared struct apart | not found | — | missing |
| 5 | Getter requirement met only through a getter | `chk/resolution/conformance/getter-requirements.test.ts` | C± | thin |
| 6 | `==` by identity, never sendable, no JSON | `C:values/shared-structs.ista`, `C:boundary/invalid-shared-structs.ista`, `C:boundary/invalid-resources.ista` | R, C- | none |
| 7 | Invariant in type params | `test/unions/variance-conversions.test.ts`, `C:lifetimes/structures.ista` | C- | none |
| 8 | Self-referencing fields (`next: Node?`) | lifetimes corpus | R | none |
| 9 | ADL finds its module's functions | `chk/home-modules.test.ts` | C+ | thin |
| 10 | `dispose` beside it makes it disposable; only shared/extern (5700) | holders corpus; `C:holders/invalid-dispose.ista` | R, C- | thin (5700 one file) |

## §5.5 Annotations and function aliases

| # | Feature | Where tested | Level | Gap |
|---|---|---|---|---|
| 1 | `@S{…}` same-line / own-line placement; dangling/misplaced | `prs/grammar/layout/layout.test.ts` "annotations" | P, C- | none |
| 2 | Unknown annotation, misspelled field, wrong value type; twice on one item | `C:boundary/invalid-annotations.ista` | C- | thin: "unknown annotation" and "misspelled field" not individually found |
| 3 | Compile-time values incl. capture-free lambdas, independent of type params | `C:boundary/invalid-generic-annotations.ista` | C- | thin |
| 4 | Struct decl's annotation may name its type params; field's/function's may not | `C:boundary/generic-annotations.ista`, `invalid-generic-annotations.ista` | R, C- | none |
| 5 | Where: Json* on fields, `@Suite`, `@Waypoint` on statements, std-only `Holds/Keeps/UnboundedSize/Takes/Sends` | `C:boundary/invalid-annotations.ista`, `chk/rules/lifetimes/type-facts/externs.test.ts` (5752–5754) | C- | thin: `Takes`/`Sends` std-only not found |
| 6 | No annotations on anonymous struct fields | `C:anonymous-structs/invalid-annotations.ista` | C- | none |
| 7 | `@Warn` 5915 at calls and value references, empty message, trait requirement/operator/implicit call | `chk/rules/annotations/warn.test.ts` | C- | none |
| 8 | Hints `@OnEmpty`, `@OnUnmet`, `@MustUse`, placeholders, 5918 | `chk/rules/annotations/hints/hints.test.ts` | C- | thin (5918 one file) |
| 9 | `@AliasFor`: target rules (5916), signature agreement, labels, defaults from target, `@Warn` from target, editor/fmt rewrites | `chk/constructs/declarations/functions/function-aliases.test.ts`, `alias-rewrites/index.test.ts`, editor quick fixes | C±, R | thin: runtime of alias acquired as function value with target's defaults not found |

## §6.1 Function declarations

| # | Feature | Where tested | Level | Gap |
|---|---|---|---|---|
| 1 | Value of body / `return`; inferred result | everywhere | R | none |
| 2 | `async fn` future of its kind, `-> Future<…>` head | `C:arguments/one-function-type.ista`, `test/suites/functions.test.ista` | R | none |
| 3 | Call starts callee at once inside caller's segment, until first await; rolls back with caller | `test/suites/awaitables.test.ista` (`coldStart`), `C:awaitables/cold-*.ista` | R | thin: segment rollback of a callee's pre-await work not found here (ch14 owner) |
| 4 | Parameters immutable (5207) | `p25b` "a plain one changed is still an error" | C- | none |
| 5 | `mut`/`esc` words: callee copy, cell for closures, handed over at last use | `p25b` "a mut parameter…" (R), `chk/rules/words/words.test.ts` | R, C± | none |
| 6 | Destructured param writes one set of words | `prs/grammar/parts/parameter-words.test.ts` | P | thin |
| 7 | Word on type taking none (5185) | `p25b`, `chk/rules/lifetimes/commute.test.ts` | C- | none |
| 8 | Keep checks: plain kept (5180), lambda keeps (5181), fn param escapes (5182), esc never kept (5183), mut never changed (5184), rest kept (5189) | words.test.ts | C- | thin: 5189 one file |
| 9 | `confined` writes (5186), witness must be confined (5188) | words.test.ts | C- | thin (one file each) |
| 10 | `drop` of mut/esc parameter, not plain | `p25b` "drop on a parameter" | R, C- | none |
| 11 | Parameter patterns: names immutable, type named / annotated / default; fallible error; `as name`/`as self`; refused on `&`, rest, extern, requirement; clash by type | `chk/constructs/patterns/parameter-patterns.test.ts` (5423–5425), `p5`, `prs/.../parameter-patterns.test.ts` | R, C- | none |
| 12 | Default may use pattern-bound names (`fn window(Range{start}, first = start ?? 0)`) | not found | — | missing |
| 13 | Defaults: per call, earlier params, no `return`/`?`, inferred type | `C:arguments/named.ista`, `values.ista`, `C:generics/defaults.ista` | R | none |
| 14 | Panic in a default names the function, at the default | `src/stdlib/prelude/error-trace.test.ts` (struct/`Error` defaults) | R | thin: function-param default panic frame not explicitly asserted |
| 15 | Self-recursive default error (5142 irregular / recursive) | `chk/cycles.test.ts`, `recursive-defaults.test.ts` | C- | none |
| 16 | `&` parameter takes no default (5143) | `functions/signatures.test.ts` | C- | thin (one file) |
| 17 | Named args: after positional, twice (5119), positional after named (2050), `&` named, `self:` (5118) | `C:arguments/invalid-named.ista`, `invalid-order.ista` | C- | none |
| 18 | Argument order then defaults in param order | `C:arguments/named.ista`, `C:collections/lend-order.ista` | R | none |
| 19 | Rest params, spread anything iterable, named rest; rest before fn-typed last | `C:arguments/rest.ista`, `invalid-rest.ista`, `p20` "fills a callback after a rest" | R, C- | none |
| 20 | Function value call: positional only, pack spread only | `C:closures/functions.ista` | R | thin: negative (named arg to a function value) not found |
| 21 | Extern rest reaches host as array | not found here (ch17 owner) | — | thin |

## §6.2 Methods and static functions

| # | Feature | Where tested | Level | Gap |
|---|---|---|---|---|
| 1 | `self` methods, static dispatch, implicit `&self` | widespread (`C:collections/declared.ista`, `deep-elements.ista`) | R | none |
| 2 | `push(&s, 3)` ≡ `s.push(3)` | trailing-lambdas.test.ts, `open-locals.test.ts` | C+ | thin: no R asserting both notations hit the same function |
| 3 | Callable structs `op_call`: ADL, anon struct, generic constrained, receiver once, `&` first param, trailing lambda | `chk/constructs/expressions/calls/callable-structs.test.ts`, `p20-filled-parameter` | R, C± | none |
| 4 | Static functions on a type; visibility; overloads; `T.zero()` | `C:generics/statics.ista`, `C:generics/traits.ista` | R | thin: visibility rule (declared in caller/type module/prelude/import) not tested as a matrix |

## §6.3 Overloading

| # | Feature | Where tested | Level | Gap |
|---|---|---|---|---|
| 1 | Static resolution; return types play no part | `chk/resolution/choosing/choice.test.ts` (40 rules, accept + mutate) | C± | none |
| 2 | Literal argument own type; `struct{…}` decided by where it goes | choice.test.ts rows, `literal-arguments.test.ts` | C± | none |
| 3 | Generic matches only where bounds hold | choice.test.ts | C± | none |
| 4 | Concrete beats generic; explicit type args pick generic | `C:generics/overloads.ista`, choice.test.ts | R | none |
| 5 | Numeric default-representation preference | `chk/numeric-constants.test.ts` | C+ | thin |
| 6 | Rest vs fixed; plain fn vs async fn arg; conversions rank | `C:arguments/rest.ista`, `function-types.test.ts`, choice.test.ts | R, C+ | none |
| 7 | Most specific; generic specificity as declared; condition implication | choice.test.ts, `ranking/specificity.test.ts` | C± | none |
| 8 | Relation decided after inference (`T - 0`) | `test/unions/written-operators.test.ts` | C± | none |
| 9 | Named arg rules out candidates | choice.test.ts | C+ | thin |
| 10 | Union argument needs one overload taking the whole union | not found as an explicit case | — | missing |
| 11 | Meet calls run instance's function | `test/unions/meets.test.ts`, `union-meets-trait.test.ts` | C±, R | none |
| 12 | Clash rules (anon structs, generic arity, bounds, within overlap, `T`/`T?`) | `chk/constructs/declarations/functions/clashes.test.ts` (55 rows), `C:anonymous-structs/invalid-clash.ista`, `C:generics/invalid-overloads.ista` | C- | none |
| 13 | `g(x: S)` + `g(x: &S)` coexist; `self` value/ref pair forbidden | `C:generics/overloads.ista`, `invalid-overloads.ista` | R, C- | none |

## §6.4 Function types and closures

| # | Feature | Where tested | Level | Gap |
|---|---|---|---|---|
| 1 | `Fn<…>` and its sugars one type | `chk/types/type/functions/fn-spellings.test.ts`, `function-qualifiers.test.ts` | C± | none |
| 2 | Mark/sendability by inclusion | `p8`, `chk/types/type/fn-orders.test.ts`, `sendability.test.ts` | C± | none |
| 3 | Parameter words order fit; lambda takes words from expected type | `p25b` "function values fit…", "a lambda takes its words…" | C±, R | none |
| 4 | Lambda keeping plain param keeps a clone | words.test.ts, `C:generics/local-uses.ista` | C+, R | none |
| 5 | Wrapper keeps mark/sendability (`M`, `S` params), closure `Send` union | fn-orders.test.ts, fn-spellings.test.ts, sendability.test.ts | C± | none |
| 6 | `let` captured shared; `const` copied; copying closure shares state | `C:closures/counter.ista`, `nested.ista`, `shared.ista` | R | none |
| 7 | Loop variables fresh per iteration | `C:closures/loops.ista` | R | none |
| 8 | No `&` capture | `C:closures/invalid-nested-capture.ista`, `invalid-closures.ista` | C- | none |
| 9 | Lambda forms (no-paren single param, patterns, named lambda recursion, block body) | `C:closures/qa-edges.ista`, `C:names/main.ista`, parameter-patterns tests | R | none |
| 10 | Local fn = const lambda; no hoisting; can't redeclare | `binder/resolution.test.ts`, `bind.test.ts` | C± | none |
| 11 | Lambda/local fn: no generics/defaults/array rest (pack ok) | `C:closures/invalid-closures.ista` | C- | none |
| 12 | Untyped param with no expected type → error | `C:closures/invalid-closures.ista`, parameter-patterns.test.ts | C- | none |
| 13 | Lambda waits for type params (incl. computed-type struct literal case) | `C:generics/decided-arguments.ista`, `C:closures/functions.ista` | R | thin: the `Pick{sel, cases: struct{x: Case{body: fn(sc)…}}}` computed-type case not found |
| 14 | `return` from lambda; `break`/`continue` can't leave; `await` needs async | `C:closures/qa-edges.ista`, `p20` | R, C- | none |
| 15 | Lambda mark inference | `p8`, `chk/rules/kinds/*.test.ts` | C± | none |
| 16 | `mut` param captured through a cell | `p25b` "lives in a cell a closure capturing it changes" | R | none |
| 17 | Async fn types: unmarked `async fn` type error (5612); plain fn fits async; covariant future; `Future<Never>` | `C:arguments/async-fits.ista`, `invalid-async-fits.test.ista`, `function-types.test.ts`, `test/unions/relations.test.ts` | R, C- | none |
| 18 | Functions named as values; method named as value is error | `chk/constructs/expressions/access/function-values/function-values.test.ts`, `member-meaning.test.ts` | C± | none |
| 19 | Type args on function values; on non-functions error (5508) | `C:generics/applied-function-values.ista`, `invalid-applied-function-values.ista` | R, C- | thin (5508 one file) |
| 20 | Fn with defaults fits a shorter fn type; rest taken as one array | `C:closures/functions.ista` | R | thin |
| 21 | Generic/overloaded fn named as value chosen like a lambda | `C:closures/functions.ista`, `chk/types/inference/settling/settle.test.ts` | R, C+ | none |
| 22 | Field of fn type vs method ambiguity; `(x.f)(…)` | `C:closures/functions.ista`, member-names.test.ts | R, C- | none |
| 23 | Function value equality: same body + equal captures; `f<Int> == f<String>` | `lowering/tables/closure-equality.test.ts` (one test: map key), `C:closures/nested.ista` | R | thin/missing: equality across type arguments not found |
| 24 | Sendable fn types: captures, fits plain, `spawn`, refused to host/json | `C:concurrency/sendable-functions.ista`, `invalid-sendable.ista`, `sendability.test.ts` | R, C- | none |
| 25 | Inert fn types: captures inert, error naming capture | `sendability.test.ts` "a closure where an inert function is taken", `p23` | C- | none |

## §6.5 Trailing lambdas

| # | Feature | Where tested | Level | Gap |
|---|---|---|---|---|
| 1 | Three forms (block, `fn(x):`, short form) run alike, read when called | `p20` "runs the short form, a block and a lambda alike" (PB) | R, PB | none |
| 2 | Block: `return` refused (5646), `?` from lambda, await makes async, `&` compiles | `p20`, `C:trailing-lambdas/trailing.ista`, `invalid-trailing.ista` | R, C- | none |
| 3 | `it` binding, unbound (5645), hides (5649), arities (5648) | `p20` behaviour table | C- | thin (each code one file) |
| 4 | Declared form needs ≥1 param (2141) | `prs/.../trailing-lambdas.test.ts` | C- | none |
| 5 | Overloads by other args; block with differing arities error | `p20` "finds two overloads a trailing lambda tells apart" | C± | none |
| 6 | Fills last fn-typed param (through aliases); not optional/type param/rest/pack | `p20-filled-parameter.test.ts`, `C:trailing-lambdas/invalid-trailing.ista` | C± | none |
| 7 | Short form restrictions (no inner call/await/`?`), nesting from right, precedence with `await` | parser trailing-lambdas.test.ts, `p20` | P, C- | none |
| 8 | Missing comma diagnostic `[a b(c)]` | parser trailing-lambdas.test.ts | P | none |
| 9 | Parsing: casing, `g { a } { b }`, `fn` after, head `:` hint, `retry:` hint | parser trailing-lambdas.test.ts, `p20` "says a condition ends with ':'" | P, C- | none |
| 10 | Callable structs take one | `p20-filled-parameter`, callable-structs.test.ts | C+ | none |

## §7.1 Variables

| # | Feature | Where tested | Level | Gap |
|---|---|---|---|---|
| 1 | `let`/`const`; `=` opening an indented value | widespread; chk indented-values | R | none |
| 2 | `let` widens literal and sendable fn; type param never widens | `widening.test.ts`, `conditions/bound-reads.test.ts` | C+ | thin (R) |
| 3 | `let` of shape entry `S["price"]` decided by use (swap, bound) | `conditions/bound-reads.test.ts` | C± | thin (one file) |
| 4 | `const` deeply immutable (5207), no `&` | `chk/values.test.ts`, `C:values/invalid-places.ista` | C- | none |
| 5 | Immutability stops at handles | widespread | R | none |
| 6 | Warn `let` never reassigned/mutated, per name in multi-`let` | `chk/values.test.ts`, `check.test.ts`, `rules/disposal/dropped.test.ts` | C- | none |
| 7 | Type arguments decided by use; conflicts at later use; `Never` / flows-out error; choice needing them now | `chk/wiring/body/scopes/open-locals.test.ts`, `settled-records.test.ts`, `C:generics/local-uses.ista`, `invalid-local-uses.ista` | R, C± | none |
| 8 | Mark settled by uses (`holder()`) | `p8`/holders corpus (ch16 owner) | — | thin |
| 9 | Block scoping; undeclared assignment (4001); duplicate in block; shadowing | `binder/bind.test.ts`, `resolution.test.ts` | C- | thin: duplicate-declaration code only in bind.test |
| 10 | Types and values share one namespace per scope | not found | — | missing |
| 11 | Lifetimes follow blocks; loop iteration own block | holders corpus (ch16 owner) | R | — |
| 12 | `transient let`: per outermost call, nesting, async nested, spawn fresh, generic per instance, closure capture, release | `p13-transients.test.ts` (11 R cases), `C:closures/transients.ista` | R | none |
| 13 | Transient placement/initializer rules (4021, 5029, 5030) | `p13-transients-refusals.test.ts` | C- | thin (one file each) |
| 14 | Context constants `ista const`: made once per context, read is ista, released last | `C:contexts/constant-*.ista` (4 files), `context-constants.test.ts`, `runtime/host/instance-ends.test.ts` | R | none |

## §7.2 Value semantics and handles

| # | Feature | Where tested | Level | Gap |
|---|---|---|---|---|
| 1 | Structs/arrays/maps copied on assign/pass/return | `C:values/semantics.ista`, `copies.ista`, `nested-copies.ista`, `map-key-copies.ista` | R | none |
| 2 | Handles: copy handle, `==` identity | `C:values/shared-structs.ista`, `C:closures/shared.ista` | R | none |
| 3 | Visible copies: second holder needs `clone` (5230) | `chk/rules/copies/copies.test.ts` (S-lines), `stress-lines.test.ts`, editor copy-fixes | C-, R | none |
| 4 | Holders counted (async frames, state, transients); release points | copies.test.ts, `state-holders.test.ts`, `holder-provenance.test.ts` | C± | none |
| 5 | Kept twice (5232) | copies.test.ts "a value kept twice" | C- | none |
| 6 | Clone counting for nothing warns (5233) | copies.test-kit / stress-lines | C- | none |
| 7 | Uncaused copy (5231), rebind fix; test builds fail an uncaused copy | `copies/disposals.test.ts`, `runtime/testing/copy-causes.test.ts`, `runtime/run/copy-guarantee.test.ts` | C-, R | none |
| 8 | 5234/5235 (clone causes copy / copy caused by clone) | only via `copies.test-kit.ts` | C- | thin |

## §7.3 References

| # | Feature | Where tested | Level | Gap |
|---|---|---|---|---|
| 1 | `&x` explicit; only `self` implicit; `&` only before whole argument (2004/2023) | `C:values/invalid-places.ista`, `prs/.../postfix.test.ts` | C- | none |
| 2 | Receiver must be a place: not a call, const, optional-chain value (5210) | `chk/constructs/expressions/access/optionals.test.ts`, `method-receivers.test.ts`, `C:patterns/invalid-optionals.ista` | C- | none |
| 3 | Exact types through `&` | `C:values/invalid-places.ista`, `C:unions/invalid-literal-references.ista` | C- | none |
| 4 | Referenceable places: let, `&` param, field/tuple path, `&s[k]`, `&xs[i]`, `&m[k]`, `&*u`, `&u->items` | `C:collections/element-references.ista`, `C:closures/shared-places.ista`, `C:computed/keys-and-entries.ista`, `C:values/semantics.ista` | R | none |
| 5 | User `Indexable` element / type param element / slice: no place (5311); writeback via `op_setIndex` | `chk/rules/lends/lends.test.ts`, `C:collections/declared.ista`, `deep-elements.ista` | R, C- | none |
| 6 | No overlapping places (5308), handle-path overlap | lends.test.ts, `C:collections/invalid-element-overlap.ista` | C- | none |
| 7 | Lent element: closure can't write (5312/5313), callee can't write the handle (S11), lent on to fn param checked at caller (5316) | lends.test.ts | C- | thin (each code one file; no R) |
| 8 | `lentRootReached` (5314) | not found | — | missing |
| 9 | Missing key panics; unseen change panics at lend end | `C:collections/panic-missing-reference.ista`; `runtime/run/compiled/lent-calls.test.ts` | R | none |
| 10 | Order: args then lends (`f(&m[k], g())`) | `C:collections/lend-order.ista` | R | none |
| 11 | No lends to async (5315); variable by `&` to async ok | lends.test.ts; `C:collections/invalid-async-reference.ista`; `C:values/references-await.ista` | C-, R | none |
| 12 | References aren't values; no `&` to const/extern const | `C:values/invalid-places.ista`, `C:boundary/invalid-externs.ista` | C- | none |
| 13 | Storage outlives its block while referenced | `C:combined/holders-through-containers.ista` (incidental) | R | thin |

## §7.4 Sendable and inert types

| # | Feature | Where tested | Level | Gap |
|---|---|---|---|---|
| 1 | Sendable derivation (primitive, literal, struct/enum/tuple/union, extern value, `sendable` handle, `T: Sendable`, sendable fn) | `sendability.test.ts`, `C:concurrency/invalid-sendable.ista`, `C:generics/invalid-constraints.ista` | C± | none |
| 2 | Recursive type sendable unless cycle member isn't | `sendability.test.ts` covers Inert recursion only | C+ | thin (Sendable recursion not found) |
| 3 | Non-sendable handles / plain fns never leave | `C:concurrency/invalid-sendable.ista`, `C:boundary/invalid-resources.ista` | C- | none |
| 4 | Captured `let` blocks `spawn work(n)`; `const` copy fix | `p20` "reports a capture its sendability refuses once", `sendability.test.ts` | C- | none |
| 5 | Inert derivation (shared w/o dispose, WeakRef, inert fn, `T: Inert`) | `sendability.test.ts` "Inert", `chk/types/properties/value-walk.test.ts` | C± | none |

## §8.1 Generics

| # | Feature | Where tested | Level | Gap |
|---|---|---|---|---|
| 1 | Inference: lower/upper/exact bounds; nominal→anon struct fills | `chk/types/inference/*.test.ts` (infer, inference-laws (PB), relate, bounds, notes), `C:generics/inference.ista` | C±, PB, R | none |
| 2 | Union holding type params (`T?` given `none`, pairing `Shared<(A,Int)\|(String,B)>`) | `C:unions/inference.ista`, `invalid-inference.ista`, `test/unions/relations.test.ts` | R, C- | none |
| 3 | Literal gives its base, keeps value; upper bound refusing base (rule 4) | `test/unions/open-literals.test.ts`, `conditions/inference-rows.test.ts` | C± | none |
| 4 | `self` fixes type args exactly (`xs.includes(none)` error) | `settle.test.ts`, `fitting-order.test.ts` | C- | none |
| 5 | Inference through `any` witnesses (`any(View<S>)`) | `chk/types/inference/system/relating/relate.test.ts`, `constraint-scope.test.ts`; FormBuilder (R) | C+, R | none |
| 6 | Settle rules 1–5 + bounds table | `settle.test.ts`, `inference-rows.test.ts` (table rows), `C:generics/expected-through-optionals.ista` | C±, R | none |
| 7 | Unstated type parameter (5144) | `stated-type-parameters.test.ts` | C- | thin (one file) |
| 8 | One expression one inference (nested calls, literals, variants, lambdas) | `chk/resolution/applying/joint.test.ts`, numeric-agreement | C± | none |
| 9 | Explicit type args; trailing defaults omitted | `C:generics/defaults.ista`, choice.test.ts | R | none |
| 10 | Defaults: earlier params only; self-referential recursive default; `type S<T = S> = T` error | `recursive-defaults.test.ts`, `C:unions/invalid-member-parameters.ista` | C± | none |
| 11 | `<…>` type-argument parsing disambiguation | `prs/grammar/expressions/postfix.test.ts`, formatter | P | none |
| 12 | Conditions checked at every type argument site (call, annotation, literal, trait arg) | `parameter-bounds.test.ts`, `C:generics/invalid-constraints.ista` | C- | none |
| 13 | Checked once: body never errs on use; value into union keeps body's member choice (`tupled<Int>(5)`) | `C:generics/invalid-bodies.ista`, `test/unions/layout-at-instantiation.test.ts`, `chk/rules/computation/index.test.ts` | C±, R | none |
| 14 | No inference through assoc types / type match | `C:computed/invalid-associated.ista`, `invalid-computed.ista` | C- | none |
| 15 | Packs `<...A>`: infer, flatten, opaque, spread only into same pack; errors 5080–5087 | `C:packs/packs.ista`, `witnesses.ista`, `invalid-packs.ista`, fn-spellings.test.ts | R, C- | thin: each pack code tested once in one corpus file |
| 16 | Member params `S in U`: binding, union arg error, values, `==`/patterns as member, 5890/5891/5880 | `C:unions/member-*.ista`, `invalid-member-*.ista`, `conditions/conditions.test.ts` | R, C- | none |
| 17 | Variance: derived, `gives`/`takes` asserted, extern written, handles invariant, `Future<Never>` | `chk/types/variance/variance.test.ts`, `C:generics/invalid-variance.ista`, `variance-conversions.test.ts` | C± | none |
| 18 | Compiled per instantiation; shared bodies unobservable | `lowering/tables/folding/folding.test.ts` | R | none |
| 19 | Endless instantiation errors | `C:generics/invalid-*-expansion*.ista` (8 files) | C- | none |
| 20 | `undecidedCall` (5380): which overload can't be chosen while args inferred | not found | — | missing |

## §8.2 Traits

| # | Feature | Where tested | Level | Gap |
|---|---|---|---|---|
| 1 | Members as a list (braces/one line); `Self`; defaults `T = Self` | widespread; `test/unions/any-own-constraints.test.ts` | C+ | none |
| 2 | Structural conformance, witness fits with variance; owner param exact | `chk/resolution/conformance/witness-fitting.test.ts`, `getter-requirements.test.ts`, `witness-kinds.test.ts` | C± | none |
| 3 | Ambiguous witnesses error (spec cites 5101, which is `notConforming`) | `test/unions/union-meets-trait.test.ts` etc. | C- | none (note: spec cites 5101 for "ambiguous"; check the code is the intended one) |
| 4 | Witness must live beside type or trait | `conformance.test.ts`, `home-modules.test.ts` | C- | none |
| 5 | Coherence warning 5145 | `noted-checks/unowned-witnesses.test.ts`, conformance.test.ts | C- | none |
| 6 | Union-declared function serves members; narrower union wins; overlapping (5141) | `test/unions/union-meets-trait.test.ts`, `meets.test.ts` | C±, R | thin (5141 one file) |
| 7 | Anonymous struct meets via trait's/other type's module | `C:anonymous-structs/traits-json.ista` | R | none |
| 8 | Union meets trait member-by-member; calls through visible traits; several traits (5127) | `union-traits.test.ts`, `C:unions/member-dispatch.ista`, `traits-and-values.ista` | R, C- | thin (5127 one file) |
| 9 | `Never` meets traits with no value-less requirement; assoc types `Never` | `chk/resolution/conformance/derived/never-traits.test.ts` | C± | none |
| 10 | Getter requirements met by getter or `.` field; `value: Int` shorthand | `field-getters.test.ts`, getter-requirements.test.ts, `test/condition-rewrites.test.ts` (fmt) | C± | thin: shorthand only via fmt rewrite |
| 11 | Associated type requirements, bounds via `Self`, `DataKind`, member bound `type Mode in` | `test/computed/associated-bounds.test.ts`, `chk/types/traits/member-bounds.test.ts` | C± | none |
| 12 | Static requirements `T.zero()`, `S[K].make()` | `C:generics/traits.ista`, `C:computed/type-field-loops.ista` | R | none |
| 13 | Generic requirements | `C:trait-objects/constrained-generic.ista`, `invalid-constrained-generic.ista`, `C:generics/invalid-bodies.ista` | R, C- | none |
| 14 | Calls through requirement: its names, rest as one array, witness extra defaulted params | `C:packs/witnesses.ista`, `C:arguments/requirements.ista`, `binding.test.ts` | R | none |

## §8.3 Trait objects

| # | Feature | Where tested | Level | Gap |
|---|---|---|---|---|
| 1 | `any(X)`, `any(A & B)`, `any(X)?`; union inside error (2057); grouping | `C:trait-objects/sets.ista`, `prs/grammar/types.test.ts` | R, C- | none |
| 2 | Bare `any X & T` grouping, `?` on whole; fmt rewrite | types.test.ts, formatter type-operators | P | thin (no checker case for `any X & T?` meaning) |
| 3 | Conversion; union value converts as its member | `C:trait-objects/dispatch.ista`, `C:unions/any-literals.ista` | R | none |
| 4 | Call through `any` runs member's own function (vs static choice) | `test/unions/look-through.test.ts`, dispatch.ista | R | none |
| 5 | Traits a set; twice error (5151) | `C:trait-objects/sets.ista`, `object-safety.ista` | R, C- | none |
| 6 | Normalization: implied trait drops, `any(X) & any(Y)` merge | not found as explicit case | — | thin |
| 7 | Variance of trait params; closest instantiation | `C:trait-objects/variance*.ista`, `invalid-variance.ista`, `test/unions/any-variance.test.ts`, `met-instantiations.test.ts` | R, C- | none |
| 8 | Getter through `any` read-only; `&self` changes inner value | `C:trait-objects/fields.ista`, `invalid-fields.ista`, `references.ista` | R, C- | none |
| 9 | Object safety | `C:trait-objects/object-safety.ista`, `chk/types/traits/object-safety.test.ts` | C- | none |
| 10 | `==`/map key by type then value; sendable/inert only via trait | `src/definition/values/equality.test.ts`, `C:trait-objects/crossing.ista` | R, C- | thin: any-value as map key R not found in corpus |
| 11 | No JSON form | `C:trait-objects/crossing.ista` | C- | none |
| 12 | Matching any: type, struct, qualified variant; generic/anon names refused; needs `case _` | `C:trait-objects/downcasts.ista`, `invalid-downcasts.ista` | R, C- | none |
| 13 | Shapes/struct types as `any(Point)` | `C:trait-objects/shapes.ista`, `shape-values.ista`, `invalid-shapes.ista` | R, C- | none |

## §8.4 Built-in traits

| # | Feature | Where tested | Level | Gap |
|---|---|---|---|---|
| 1 | `DataKind<K>`; `DataKind<Persistence>` error | `p23`, `chk/rules/kinds/*.test.ts` | C± | thin (error one file) |
| 2 | `Iterable`: user `iterate` cursor, `Step`, `Array<Int?>` with none runs 3 times | `C:collections/declared.ista`, `stored-none.ista` | R | none |
| 3 | Cursor holds a copy: changing `c` inside the loop doesn't affect iteration | not found | — | missing |
| 4 | Map `Iterable<(K,V)>`, String chars, Range | `C:collections/maps.ista`, `strings.ista`, `ranges.ista` | R | none |
| 5 | `Convertible` / `T(x)` via `T.from`, never clashes with construction | `C:generics/statics.ista`, `callable-structs.test.ts`, conformance.test.ts | R | none |
| 6 | `Int(x)` truncates; `Int(NaN/inf)` panics | truncation: `prelude.test.ista`; panic: not found (`primitives.test.ts` generates finite only) | R | missing (panic) |
| 7 | `String(x)` through `toString`; `None` gives `"none"` | widespread | R | none |
| 8 | `Parsable` error shape `'<text>' is not <what>.` | `C:boundary/text-forms.ista`, `json-read.ista` | R | none |
| 9 | `Container` for `in`/`not in` | `C:operators/membership.ista` | R | none |
| 10 | Operator traits in generic code | `C:generics/traits.ista`, `C:operators/chains.ista` | R | none |
| 11 | `Default` for map literals | `C:collections/declared.ista`, `default-witness.test.ts` | R | none |
| 12 | `Disposable` only shared/extern | `C:holders/invalid-dispose.ista` (5700) | C- | thin |

## §8.5 Type conditions

| # | Feature | Where tested | Level | Gap |
|---|---|---|---|---|
| 1 | Site assigns kind (type vs condition sites), `struct` switch | `chk/constructs/declarations/conditions/conditions.test.ts`, `spellings.test.ts`, `prs/grammar/parts/types/conditions.test.ts` | C± | none |
| 2 | Kind conversions struct→shape→trait; shared/extern refused (5838) | `any-types.test.ts`, `C:trait-objects/invalid-shapes.ista` | C- | none |
| 3 | Joining `&`/`\|`/`and`/`or`, precedence | `conditions/conditions.test.ts`, `independent-rows.test.ts`, formatter | C± | none |
| 4 | Alternative without its `in`/`exactly` (5833) | conditions.test.ts, grouping-hints-self.test.ts | C- | none |
| 5 | Uninhabited condition (5834); >256 alternatives (5842) | conditions.test.ts, exact-unions.test.ts, condition-size.test.ts | C- | none |
| 6 | Same condition at every site (binder, assoc type, infer, entry, pattern) | nested-conditions*.test.ts, nested-patterns.spec.test.ts | C± | none |
| 7 | `_` in operands; `T: _` no condition | nested-conditions.test.ts | C± | none |
| 8 | `exactly` on binder error (5832) | conditions.test.ts, spellings.test.ts | C- | none |
| 9 | What a condition may name (self-reference rules) | `chk/check-totality.test.ts` (incidental) | — | thin: `S: { b: S["a"] }`, `T: { a: keyof(T) }` errors not found as explicit cases (shapeCycle 5839 one case) |
| 10 | Default meets its own conditions | `type-parameters/defaults.test.ts` | C- | thin |
| 11 | Contextual words `extends/within/exactly/shape` as names | vscode-grammar only | — | thin |
| 12 | Relations table; wrong-kind operand errors | conditions.test.ts, spellings.test.ts | C- | none |
| 13 | Bare form reading; nested bare by variance; 5870 outside condition | spellings.test.ts, nested-conditions*.test.ts | C± | none |
| 14 | fmt canonical spellings | `test/condition-rewrites.test.ts`, `src/formatter/conditions.test.ts` | P | none |
| 15 | Union condition met member by member; narrowing by tests | `narrowing-on-bounds.spec.test.ts`, `shared-fields.spec.test.ts` | R | none |
| 16 | Only a struct meets a shape; union never | conditions.test.ts, `test/unions/equivalent-forms.test.ts` | C- | none |
| 17 | Implication chain | `chk/types/conditions/implication.test.ts`, `test/computed/constraint-entailment.test.ts` | C± | none |
| 18 | `extends` opens own fields only | spellings.test.ts | C± | none |
| 19 | Below is inclusion: `f<Pixel>` refused under struct-type bound | conditions.test.ts | C- | none |
| 20 | `within` with no narrower type warning (5841) | conditions.test.ts, grouping-hints-self.test.ts | C- | none |
| 21 | `T: C` vs `T: any(C)` inference steering; hint (5883) | `type-parameters/traits-for-any.test.ts` | C± | thin (one file) |

## §8.6 Shapes

| # | Feature | Where tested | Level | Gap |
|---|---|---|---|---|
| 1 | `shape` declaration, type params, `Self` | conditions.test.ts, spellings.test.ts, `bound-reads.test.ts` | C± | none |
| 2 | Entries as conditions; `[_]` | `test/computed/*` (key-types, rest-patterns, field loops), FormBuilder | R | none |
| 3 | Mapped entry in shape error (5836) | conditions.test.ts | C- | thin |
| 4 | Structural conformance incl. recursive struct | conditions.test.ts, bound-reads.test.ts | C± | none |
| 5 | Writes need `exactly`; borrow/compound/`&self`/push under non-exact refused | spellings.test.ts, grouping-hints-self.test.ts, `C:generics/invalid-required-field-changes.ista` | C- | none |
| 6 | Update copy `struct{...s, x: 5}` / literal building `S` under a shape | not found explicitly (comprehension/rest corpus covers literal building) | — | thin |
| 7 | Implication between shapes | implication.test.ts, constraint-entailment.test.ts | C± | none |
| 8 | Meet's fields meet a shape; never with `[_]` | `test/computed/field-loops-over-meets.test.ts`, `chk/resolution/meets/members.test.ts` | C± | none |
| 9 | Converted to trait; `any(Priced)` | `C:trait-objects/shapes.ista` | R | none |

---

## Diagnostic codes in scope with no (or code-less) negative test

From the script mapping catalog codes whose messages cite §2–§8 (169 codes) to test files
mentioning them by number or catalog key, then checked by hand for message/span assertions.

**Not found at all:**
- 5380 `undecidedCall` (§8.1)
- 5314 `lentRootReached` (§7.3)
- 5611 `unmarkedWaits` (§9, adjacent; zero test files)

**Asserted only as "some diagnostic", not the code:**
- 5162 `mappedKeysNotNames`, 5163 `mappedFieldName`, 5164 `severalMappedEntries` (§5.2):
  `test/computed/mapped-types.test.ts` "rejects invalid mapped struct types" checks `length > 0`.

**Asserted by message/span only (fine, but a renumbering wouldn't be caught):** 1015–1019
(regex/escape scanner codes), 2038, 2040, 2041, 2042.

**Tested in exactly one file (thin):** 2045, 2110, 2141, 4013, 4021, 5029, 5030, 5127, 5129,
5136, 5140, 5141, 5142, 5143, 5144, 5172, 5186, 5189, 5205, 5225, 5226, 5234, 5235, 5311, 5312,
5313, 5315, 5316, 5423–5425, 5508, 5645, 5646, 5648, 5649, 5690, 5691, 5700, 5712, 5752–5754,
5831, 5836, 5839, 5842, 5882, 5883, 5890, 5916, 5917, 5918, and the pack codes 5080–5087 (all in
`C:packs/invalid-packs.ista`).

**Spec-cited codes (ch02–08):** 5101, 5118, 5145, 5841, 5870, 5871, 5880, 5890, 5891, 5892, 5893,
5916, 5918 all have at least one negative test. Note: §8.2 cites 5101 for *ambiguous* witnesses,
while 5101 is the catalog's `notConforming`; worth checking whether ambiguity has its own code.

---

## Risky untested interactions (concrete combinations)

Each item: searched, nothing found that runs it.

1. **Generic function value equality × closures**: `f<Int> == f<String>` for one body, and
   equality of closures from different instantiations of a generic function capturing a `let`
   (cells by identity). Only one equality test exists (`closure-equality.test.ts`, map key).
2. **`mut` parameter × async fn**: `ista async fn f(mut xs: Array<Int>)` that changes `xs` across
   an `await`, with the caller passing a variable at its last use vs still reading it (copy
   rules × suspended frame holding the argument). No async case among the `mut` tests.
3. **`mut`/`esc` words × generic `T` × closures capturing them**: words on type parameters that
   instantiate to primitives (which take no word) — instantiation-time word validity.
4. **References × generics**: lending `&xs[i]` where `xs: Array<T>` inside a generic body,
   `&s[k]` with `K in keyof(S)` passed to a `&` param of a generic callee; overlap checks with
   keys known only per instantiation.
5. **Lends × trailing-lambda block**: `updateAt(&m, k) { it.x += 1 }`-style block writing the
   variable the lent element lives in (5312) through a trailing block rather than a lambda arg.
6. **Parameter patterns × defaults × generics**: `fn f<T>(Box<T>{v}, w: T = v)` — default reading
   a pattern-bound name of a generic type (the §6.1 `Range{start}` example has no test at all).
7. **One-element tuple conversion × generic overloads**: `fn f<T>(x: (T,))` beside `fn f<T>(x: T)`
   with `f((1,))` and `f(1)`; ranking says "converts between a one-element tuple and its element"
   loses, untested with generics.
8. **Union argument × overload set**: `f(x: A)` + `f(x: B)` given `A | B` must be an error, also
   via method notation and via trailing lambdas; not found.
9. **Indented values × generics × expected union**: `return Pair<Int, String>:` and
   `- T<Int>:` items inside an expected union only parsed, never checked/run.
10. **Type `match` alias × lambda parameter types**: a lambda whose expected parameter type is an
    unreduced type-match use in a generic body (waiting rule, §6.4 "computed type" example).
11. **Field defaults × generic struct × JSON decoding**: defaults reading earlier fields of type
    `T` while decoding a `Box<Int>` vs `Box<String>` (decoder-defaults.test exists, not generic).
12. **Transient × closure stored in it**: `transient let cb = fn …` capturing a module-level value
    or a `let` cell, reused by nested calls and across an async nested call.
13. **Shared struct × struct pattern**: `case Lease{name}` / `const Lease{name} = l` must be
    refused (rule stated, not tested), also for a union of shared structs.
14. **`any` normalization × unions × conditions**: `any(Sendable & Inert)` collapsing, and
    `Int | any(Stringable) - Int` style difference over an `any` member.
15. **Iteration × mutation**: `for x in xs: xs.push(x)` must iterate the copy; also for a user
    `Iterable` whose `iterate` reads `self` and for a `Map` modified in the body.
16. **Int(NaN/inf) panic × numeric construction**: `Int(1.0 / 0.0)` and `Int(x)` where `x` came
    from a Decimal→Float path; also panic inside a default (frame naming the function).
17. **Contextual keywords × every position**: a variable `within`, a field `type`, a function
    `get`, a parameter `mut`, a lambda param named `shape`, `case within:` binding — compiled and
    run, plus fmt round-trip.
18. **Template interpolation × optionals × traits**: `` `${x}` `` for `x: Email?` where `Email`
    is `Stringable`, for `any(Stringable)?`, and for a union containing `None`.
19. **Regex literal × top-level const × generics**: a regex in a `const` used from a generic
    function instantiated twice (persistent constant identity), and in a field default.
20. **Duration literal without importing `time`**: a module using `5s` but not importing `time`
    (literal works, `Duration` name not visible); not found.
21. **`Never` × every listed operation**: member read, call, index, `await`, `?`, `!`, `??`, `->`,
    field loop and pattern on a `Never` value in a generic body instantiated with `Never`.
22. **Bare variant qualification × module edits**: adding/importing an enum with a shared variant
    name must start rejecting previously valid bare uses (incremental checker revisions sweep
    exists but no such edit case found).

## Totals

~300 features listed across 33 sections.

| Gap | Count |
|---|---|
| none | ~225 |
| thin | ~63 |
| missing | 13 |

Missing: §2.1 backslash continuation · §2.2 `keyof` as a name · §4.3 invariant part never widens
(`[k1: 1]` vs `[k2: 2]`) · §5.4 struct pattern on shared struct · §6.1 default reading a pattern
binding · §6.3 union argument across member overloads · §6.4 fn equality across type args
(thin/missing) · §7.1 types and values share one namespace · §7.3 `lentRootReached` (5314) · §8.1
`undecidedCall` (5380) · §8.4 cursor copy under mutation · §8.4 `Int(NaN/inf)` panic · (§5.2
mapped-type error codes asserted without codes, counted thin).

Worst-covered areas, by density of thin/missing: §2.2 contextual words; §6.1 parameter
words/defaults edge cases; §7.3 lend diagnostics (each code tested once, no runtime);
§5.5 annotation error matrix; §8.4 built-in trait runtime edges.
