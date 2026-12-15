---
description: raw test-coverage map of spec chapters 09 (marks), 10 (expressions and operators), 11 (control flow and patterns), 12 (errors and panics), 13 (modules and packages), feature by feature, with gap ratings and risky untested combinations
status: active
last_updated: 2026-12-15
---

# Coverage map: spec chapters 09–13

Method: read every section, then grep tests (`src/**/*.test.ts`, `*.test-kit.ts`, `*.sweep.ts`, `test/**`, `*.test.ista`, corpus `.ista` headers `# error:` / `# outcome:` / `# panic:`) for the construct's syntax, diagnostic code and catalog key. No test was run. "Not found" means searched and absent.

Levels: **P** parse-only · **C+** checker accepts · **C-** checker rejects (code) · **W** warning asserted · **R** compiled+run with asserted outcome · **PB** property-based (fast-check) · **SE** spec example only.

Gap: **none** · **thin** (happy path only, one case, or only via spec example) · **missing**.

## How spec examples of these chapters are tested

- `test/corpus/spec-examples.ts` reads them; `src/compiler/parser/parse.test.ts` parses all; `src/compiler/checker/check.test.ts` "doc examples" checks only `form === 'module'` examples clean; goldens (`test/golden/subjects.ts`) run only module examples declaring `main`.
- Ch 9: **no examples at all**. Ch 10–13: no example declares `main`, so **none runs**. `statements`/`fragment` examples (10.1 ×2, 10.2 ×2, 10.4, 10.5, 11.1, 11.3 ×2, 12 ×3) are **parse-only**. `10.2 Operators #1` (Duration `op_add`/`op_multiply`) is in `uncheckedExamples` with `[4000]`, so it is effectively unchecked.
- Spec-cited codes in these chapters (5406, 4025, 4022, 4026, 5002, 5025) all exist (`test/spec-cited-codes.test.ts`) and all have at least one negative test.

---

## 09 Marks

### 9.1 Marks and the data rule

| # | Feature | Where tested (level) | Gap |
|---|---|---|---|
| 1 | Head marks: unmarked / `live fn` / `ista fn` / `M fn` handle-and-call table | `src/compiler/proposal-8-behaviour.test.ts` ("live code calls nothing ista", "ista code calls nothing live", "unmarked function calling a live one…") C-/C+; `src/compiler/checker/rules/kinds/data-rule.test.ts` "accepts a program exactly when no function handles or calls what its mark refuses" PB | none |
| 2 | Kinded data: live future, `extern live struct`, ista future, value whose release runs kinded code (slot, inbox) | `rules/kinds/data-kinds.test.ts` "takes a slot for ista data"; `kinds.test.ts` "refuses making a value whose release runs code of the other kind"; `declared-kinds.test.ts` "takes a value its mark-generic dispose releases…" C- | none |
| 3 | Kinds read from declarations, `dispose` counted by its mark | `declared-kinds.test.ts` "reads a type's kinds from its written fields"; `data-kinds.test.ts` "refuses a struct holding a kind even when its fields reach a constrained dispose" C- | none |
| 4 | Type holding both kinds is an error at declaration (5615), tuple of both | `declared-kinds.test.ts` "refuses a type declaration that holds both kinds (Rule 2)", "says a tuple of both kinds holds both" C- | none |
| 5 | Mark holding both via type args (`Box<Persistence>` over `Fn<(),Int,M>`) error | `src/compiler/proposal-23-behaviour.test.ts` "a mark holds one kind at most (Rule 3)", "forms no type of both kinds from boxes of each" C- | thin |
| 6 | Function value is simple data whatever its mark | `proposal-8-behaviour.test.ts` "a function value is simple data: ista code gives a live function" C+ | thin |
| 7 | Kinded value into an `any` type hides its kind; never crosses to other kind | `data-rule.test.ts` L189/L195 (`any(Disposable)` from a live resource, two asserts) C-/C+ | thin |
| 8 | Data rule over params, result, locals, temporaries, bindings, captures, defaults, type args of calls | `data-kinds.test.ts` ("judges local variables", "judges a lambda's captures", "judges the type arguments a call instantiates", "judges what a field loop computes in each of its passes"); `proposal-8` "a function handles its temporaries too" C- | none |
| 9 | Top-level constant is simple code | `data-kinds.test.ts` "judges a local function's body and a top-level constant's lambda by the data rule"; `constants/context-constants.test.ts` (5606/5607/5610) C- | none |
| 10 | One value reported per function; mark asked for mends all | `data-kinds.test.ts` "reports one value per function", "…across its signature" C- | none |
| 11 | Error wording "'f' holds Socket, of kind live; declare it 'live fn'" / "'y' calls live 'x'" | `kinds.test.ts` "says what simple code calling what is of a kind needs" C- | thin |
| 12 | Implicit calls count: operator fn, `iterate`/cursor, `dispose` on release | `kinds.test.ts` "judges the calls a construct makes as written ones: an operator…"; `data-kinds.test.ts` "judges the cursor a loop calls as a call" C- | thin (index `op_index`/`op_setIndex`, `includes`, `onAwait`, `op_call`, `T.from` implicit calls not found) |
| 13 | Generic function named as a value: least mark allowing callee + witnesses + type args | `data-kinds.test.ts` "refuses a generic call whose constraints' witnesses handle the other kind", "refuses a short form or function value whose generic instantiation handles the other kind" C- | none |
| 14 | Trailing lambda / short form is a lambda for marks | `data-kinds.test.ts` "gives a short form's function a lambda's mark", "refuses a short form's function holding a kind as simple code", "refuses a short form capturing a struct of a kind…"; `kinds.test.ts` "holds a short form of the other kind" C- | none |
| 15 | Unmarked is simple whatever its body (`fn x(): _ = time.delay(1s)` error) | `proposal-8` "a timer is of a kind" C- | thin |
| 16 | Unmarked `async fn` and unmarked `async fn` type are errors (5612) | `proposal-8` "an unmarked `async fn` and `async fn` type are refused"; `kinds.test.ts` "refuses an async lambda given no kind…" C- | none |
| 17 | Struct defaults / variant constructor kind from written field types; field with kinded default must write its type (5617) | `data-kinds.test.ts` "gives a struct's defaults and a variant's constructor the kind of what they make"; `declared-kinds.test.ts` "asks for a field's type where its default makes data of a kind", "…holds a type parameter's values" C- | none |
| 18 | Only a lambda infers its mark | `data-kinds.test.ts` "infers a lambda's mark from every value its body handles", "infers a simple mark for a lambda whose body only defers a call of a kind"; `proposal-8` "a lambda given no mark infers it…" C+/C- | none |
| 19 | Mark-generic function compiled once per mark used | `proposal-8` "a function generic over its kind has an entry per kind it is used at", "each entry … runs as its kind" R | thin (one program; no test of a mark-generic fn used at all three marks from one program with persistence across an ista wait) |
| 20 | Simple code awaiting a kinded future: 5611 `unmarkedWaits` | **not found** (code has 0 test refs; emitted in `constructs/expressions/control/await.ts:130`) | missing |

### 9.2 Mark parameters

| # | Feature | Where tested (level) | Gap |
|---|---|---|---|
| 21 | `M fn f<M: Persistence = Never>` head | `types/marks/marks.test.ts` "a mark parameter takes only an argument its condition allows"; corpus `test/corpus/callbacks/*.ista`, `test/suites/awaitables.test.ista` (M fn used) C+/R | none |
| 22 | `K async fn twice<K in Persistence>` | `types/type/functions/fn-spellings.test.ts`, `fn-orders.test.ts`, `kinds.test.ts`, `proposal-8` C+/C- | none |
| 23 | `Self.Mode fn` on trait requirement via associated type in Persistence | `types/traits/member-bounds.test.ts`, `fn-spellings.test.ts`, `src/formatter/associated-types.test.ts` C+ | thin (no R) |
| 24 | Head naming anything else is an error (5692 `unknownMark`) | `member-bounds.test.ts`, `fn-spellings.test.ts` C- | none |
| 25 | Body never reads a mark parameter as a value | `constructs/declarations/conditions/conditions.test.ts` L288 (5890 `withinAsValue`, member param `S`; not a mark param) | thin (mark param specifically not found) |
| 26 | `M \| Live` Kind of two marks error | `proposal-23` "a mark holds one kind at most (Rule 3)" C- | thin |
| 27 | Settling: bounds else written default; missing `= Never` asks (5100) | `proposal-23` "settles a mark nothing bounds by its written default", "asks for a member parameter nothing else bounds (5100…"; `type-parameters/defaults.test.ts` C+/C- | none |
| 28 | Sync fn given where `K async fn` expected gives K nothing | `proposal-8` "a plain lambda fits where an ista async function is expected" C+ | thin |
| 29 | Async head's unbounded kind = calling code's (`time.delay` ista in ista, K in K fn) | `proposal-23` "settles an async head's kind to the calling code's"; `proposal-8` "`time.delay` in live code is a live timer" C+ | none |
| 30 | Kind settled by a variable's later uses (§7.1) | **not found** specifically | missing |
| 31 | Expected type bounds a mark (`const g: live fn() -> Int = mk()`) | `proposal-23` L121 (`M fn mk…`) C+ | thin |
| 32 | Mark fixed above caller's is an error naming the call (`retry` with live fn in ista code) | `proposal-8` "`retry` given a live function in ista code is refused" C- | none |
| 33 | Transparent generics: `Array<Socket>` fns in live code; `id(f)` judged at naming code | `proposal-8` "generic code passes its values through: `id(f)`…" C+/C- | thin |
| 34 | Unmarked generic code releasing a `T` that is a `Socket` is no error | `proposal-8` "unmarked generic code releasing a `T` that is a `Socket` checks" C+ | thin |
| 35 | Associated type of a type param has its bounds' kinds (`DataKind<Live>`), shape fields `S["k"]`, open shape fields, type-match uses | `rules/kinds/data-kind-bounds.test.ts` (whole file), `struct-constraint-kinds.test.ts` C+/C- | none |

### 9.3 Requirement marks

| # | Feature | Where tested (level) | Gap |
|---|---|---|---|
| 36 | Requirement carries a mark (`K fn produce` in `trait Producer<K in Persistence>`) | `kinds.test.ts` "takes a requirement's mark as its head writes it"; `conformance/parameter-bounds.test.ts` C+ | thin (no R) |
| 37 | Kinded requirement met by fn of that kind or unmarked; unmarked req met by unmarked or implementing type's kind (`Socket`'s `live fn dispose` meets `Disposable`) | `conformance/witness-kinds.test.ts` "meets an unmarked requirement for a type of its kind", "meets a requirement of the other kind for no type"; `proposal-8` "Socket's live fn dispose meets Disposable's unmarked one"; `kinds.test.ts` "a revertible send is disposable" C+/C- | none |
| 38 | Mark-generic witness meets any | `witness-kinds.test.ts` "generic over its mark…" C+ | none |
| 39 | `Phantom<T>`'s unmarked `default` calling `T.default()` doesn't meet `Default` for `Phantom<LiveResource>` | `witness-kinds.test.ts` "meets a requirement as every call it makes does" C- | thin |

---

## 10 Expressions and operators

### 10.1 Blocks

| # | Feature | Where tested (level) | Gap |
|---|---|---|---|
| 40 | Block value = last expression; `Unit`/`Never` tail | `parser/.../branches.test.ts` "block expressions have statements and a value" P; `narrowing/statement-flow.test.ts` (Never tails) C+ | thin (block-expression R not found beyond incidental use) |
| 41 | Branches agree on one type (5005) | `check.test.ts`, `types/fitting/fitting-order.test.ts`, `test/unions/optional-join.test.ts`, corpus `unions/invalid-optional-join.ista` C- | none |
| 42 | `Never` branch fits any expected type | `statement-flow.test.ts`, corpus `patterns/panic.ista` (panic in match case / `??` rhs) R | none |
| 43 | `return` with indented value below, built as return type | `src/compiler/proposal-5-behaviour.test.ts` "row 3: return with an indented block…" R | thin |
| 44 | One-line `{…}` needs `;` (2012) | `parser/grammar/layout/layout.test.ts`, `list-separators.test.ts` C- | none |
| 45 | One-line bodies after `:`; chained `if/elif/else` one line is an expression | `branches.test.ts` "if is a value with one-line branches" P; corpus `run/control.ista` R | none |
| 46 | `;` after one-line body is an error (2011) | `layout.test.ts`, `list-separators.test.ts` C- | none |
| 47 | `elif`/`else` continue at the `if` line's column; dangling `else` to nearest aligned `if` | `layout.test.ts` "binds a dangling else to the nearest if on its column", "leaves an else at another column to the enclosing block"; 2020 `elseNotLast` in `branches.test.ts` P | none |
| 48 | Trailing lambda braces are not a block | `parser/.../trailing-lambdas.test.ts` P | none |

### 10.2 Operators

| # | Feature | Where tested (level) | Gap |
|---|---|---|---|
| 49 | Operators as functions resolved by overload rules, mixed types (`Time + Duration`) | `resolution/choosing/adl.test.ts`, corpus `generics/adl.ista` (Time+Duration) R | none |
| 50 | Generic code uses operator via condition (`Addable`) | `conformance/witness-fitting.test.ts`, `conformance.test.ts`, corpus `generics/instantiation.ista`, `generics/invalid-constraints.ista` R/C- | none |
| 51 | User `op_add` | many (`adl.test.ts`, `let-narrowing.test.ts`, corpus `generics/instantiation.ista`) R | none |
| 52 | User `op_subtract` / `op_multiply` / `op_divide` / `op_remainder` on a program's type | **not found** in any test or corpus (only std `decimal.ista` implements them; `decimal.test.ista` R) | thin (only via std Decimal) |
| 53 | User `op_negate` | `wiring/body/scopes/scope-protocol.test.ts` only | thin (no R) |
| 54 | `**` / `op_power`, right-assoc, `Powerable<E,T>`, negative int exponent panics | `src/stdlib/prelude/prelude.test.ista` group "**" (4 tests, incl. Powerable via `cubed<T: Powerable<Int>>`, panic) R; `decimal.test.ista` R | none |
| 55 | `-x ** 2` is a syntax error (2070) | corpus `numbers/invalid-operators.ista` C- | none |
| 56 | Bitwise `& \| ^ ~` on Int as unbounded two's complement; `>>` floors; negative shift panics | `prelude.test.ista` group "bitwise" (3 tests) R; corpus `numbers/bitwise-precedence.ista` R; `runtime/run/compiled/primitives.test.ts` | none |
| 57 | `Bitwise` on a program's own type | corpus `numbers/flags.ista` R | thin |
| 58 | `Shiftable` on a program's own type | **not found** | missing |
| 59 | `op_compare` single function for `< <= > >=` | corpus `generics/statics.ista`, `checker/patterns.test.ts`, `prelude.test.ista` (sort Comparable) R | none |
| 60 | `op_call` on a struct value | `constructs/expressions/calls/callable-structs.test.ts` (10 tests incl. evaluation order) C+/R | none |
| 61 | `op_index` / `op_setIndex` user types; `x[k] += 1` sugar | corpus `generics/computed-results.ista`, `collections/declared.ista`, `collections/deep-elements.ista`; `rules/lends/lends.test.ts`; `rules/flow/build/places.test.ts` R/C | none |
| 62 | `IndexAssignable` / `Indexable` as trait bounds in generic code | `indented-values.test.ts`, `lends.test.ts` (IndexAssignable only) C+ | thin (Indexable generic use R not found) |
| 63 | Shared structs `*x`, `*x = v`, `x->f` read/write, `const` handle stays writable | corpus `values/shared-structs.ista` R, `values/invalid-shared-structs.ista` (5218/5219/5220/5221/5210/5026) C- | none |
| 64 | Part write through handle is atomic read-modify-write (`x->count += f()` where f writes `x->label`) | corpus `values/part-writes.ista` ("right side of a compound assignment… changed meanwhile") R | none |
| 65 | `x?->f` through optional shared struct | corpus `values/shared-structs.ista` R; `access/optionals.test.ts` C+ | thin |
| 66 | `->` on union of shared structs / type param within one | `conditions/shared-fields.spec.test.ts`, `shared-fields-layouts.spec.test.ts`, `literal-equality-shared.spec.test.ts` C+/R | none |
| 67 | Comparison chains (Python-style), operands once, short-circuit, `in`/`not in` in chain | corpus `operators/chains.ista` R; `invalid-chains.ista` (5016) C-; `patterns/equality.test.ts` "== between unrelated types in a chain" C- | none |
| 68 | `x < y == flag` misreading fails | corpus `operators/invalid-chains.ista` C- | none |
| 69 | `is` doesn't chain | `parser/.../precedence.test.ts` "reads `x is P < a >> b`…" P | thin |
| 70 | Membership: Array (==), Map keys, String substrings, Range ints, user `Container` | corpus `operators/membership.ista` R; `prelude.test.ista` "include an int they reach…" R | none |
| 71 | Upcast `x as T`: never narrows, errors on downcast/literal, type grammar after `as`, `as Int? ?? 0` | `constructs/expressions/upcast.test.ts` (~30 rows) C+/C-/W; `parser/.../operators.test.ts` "as" P; one R ("converts the value into the type written") | none |
| 72 | Upcast in `select` case needs parentheses | **not found** | missing |
| 73 | Fixed precedence; no new operator symbols | `precedence.test.ts` round-trip PB | none |
| 74 | Indexing by struct key `s[k]` (`k` in `keyof(S)`), single-key place, `&s[k]`, `&self` | `test/computed/key-types.test.ts`, `keyed-places.test.ts` (PB commute) C+/C-/R | none |
| 75 | Multi-field key: `s[k] = v` fits every field; `s[k] += 1` needs `S[K]` to allow `+` | `keyed-places.test.ts`, `key-types.test.ts`, corpus `computed/invalid-computed.ista` C- | none |
| 76 | Decimal+Float fields: `row[k] = 1.25` literal/constant alias supplies both; `const x: Float` doesn't | `src/compiler/checker/numeric-assignments.test.ts` C+/C- | thin |
| 77 | Keyed members `x.k` via keyed `op_index`; per-key type; list of keys on miss (5227); no place (5228); `x.k(…)` calls | `access/keyed-reads.test.ts`, corpus `computed/keyed-members.ista` R, `invalid-keyed-members.ista` C- | none |
| 78 | `Map<String,V>` has no keyed members | **not found** | missing |
| 79 | `x?.k` = `x?.["k"]` keyed through optional | corpus `computed/keyed-members.ista` L68 R | thin |
| 80 | Array/Map element is a place; other container element read-modify-write; `&g[i]` error (5311) | `runtime/run/compiled/places.test.ts`, corpus `collections/elements.ista`, `deep-elements.ista`, `element-references.ista`; `lends.test.ts` (5311) R/C- | none |
| 81 | `String` has no `op_setIndex` (`s[i] = x` error, 5303) | corpus `collections/invalid.ista`, `invalid-ranges.ista` (5303 on some non-assignable) C- | thin (String receiver specifically not confirmed) |
| 82 | `op_index`/`op_setIndex`/`default` used by map literal may not be async (5306) | corpus `collections/invalid-async.ista`, `invalid-async-reference.ista` C- | none |
| 83 | Slicing: negative positions, clamping, `..=-1`, open, negative step reverse, saved range, splice, stepped replace panics on length mismatch | `src/stdlib/ranges.test.ts`; `prelude.test.ista` "slice direct and saved ranges…"; corpus `collections/clamped-slice.ista`, `steps.ista`, `span-replace.ista`, `clamped-span-replace.ista`, `panic-stepped-replace.ista`, `panic-zero-step.ista` R | none |
| 84 | String slice counts code points | `prelude.test.ista` "…counting positions in items or code points" R | none |
| 85 | Equality built in, structural, handles by identity | `src/definition/values/equality.test.ts`, `foundation/structures/equality.test.ts`, corpus `unions/equality.ista`, `values/shared-structs.ista` R | none |
| 86 | NaN never equal (also inside structs), `0.0 == -0.0` | `definition/values/equality.test.ts`, `math.test.ista`, `prelude.test.ista` R | none |
| 87 | Union values compare by member type then value | corpus `unions/equality.ista`; `test/unions/*` R | none |
| 88 | `==` needs one side to fit the other, else literal/none decided by types; `i == s` error | `constructs/patterns/equality.test.ts` (both describes, incl. per-instantiation) C-/W/R | none |
| 89 | `div`/`%` truncate, `floorDiv`/`mod` floor; zero divisor panics | `src/stdlib/math/math.test.ista` "integer division" R; corpus `run/arithmetic.ista`, `run/panic-remainder.ista`, `run/removed-floor-division.ista` (2073) R/C- | none |
| 90 | Decimal quotient/remainder home-module resolution | `decimal.test.ista` R | thin |
| 91 | Not overloadable: `and`/`or`/`not` short-circuit; `=`, `.`, `->`, `*`, `&` | corpus `run/control.ista` ("short-circuit ok") R | thin (attempt to declare `op_and`-like or overload `->` not tested; none exists as a function name) |
| 92 | Compound assignment `x += y` = `x = x + y` (all ops incl. `**=`) | `prelude.test.ista` (`n **= 2`); parser `statements.test.ts` "compound assignments" P | thin (no table of every compound op at R) |
| 93 | Numeric constant built to fit operand; `op_add(Int, Float)`; Decimal mixes with Int only | `prelude.test.ista` "an int and a float mix into a float"; `checker/numeric-constants.test.ts`; corpus `numbers/invalid-decimal-floats.ista` C-/R | none |
| 94 | `Stringable` appends on either side (`"Total: " + count`, `count + " items"`) | `src/stdlib/prelude/appending.test.ts`, `prelude.test.ista` "converts absent and present values inside templates and concatenation" R | none |

### 10.3 Precedence

| # | Feature | Where tested (level) | Gap |
|---|---|---|---|
| 95 | 16-level table, left assoc, `**` right, comparisons chain | `parser/.../precedence.test.ts` (fully/minimally parenthesized round-trip) PB; `operators.test.ts` "levels and associativity", "bitwise operators" P; corpus `numbers/bitwise-precedence.ista` R | none |
| 96 | `??` can't mix with `and`/`or` without parens (2003) | `parser/.../operators.test.ts` "reports" C- (single test file) | thin |
| 97 | Trailing-lambda short form `g f(…)` at prefix level | `trailing-lambdas.test.ts` P; `proposal-20-behaviour.test.ts` | none |

### 10.4 Optionals

| # | Feature | Where tested (level) | Gap |
|---|---|---|---|
| 98 | `a?.b`, `a?.0`, `a?.m()`, `a?.f(x)` (function field), `f?.(x)`, `xs?.[i]`; args evaluated only when present | corpus `patterns/optionals.ista`, `patterns/short-circuit.ista` R; `access/optionals.test.ts` "skips the arguments where the chain reads none", "evaluates the operand once" R | none |
| 99 | `?.` never scans before `.` (`f()?..5`) | `scanner/punctuators.test.ts` L45-46 P (+ PB maximal munch) | none |
| 100 | `a ?? b`: lazy rhs; T / T? / join result types; error when no join | `access/optionals.test.ts`, `checker/patterns.test.ts` "refuses '??' giving a plain value where its right side is optional"; corpus `patterns/short-circuit.ista`; `test/unions/optional-join.test.ts` R/C- | none |
| 101 | `a!` panics "Force-unwrapped none."; always warned (5411); `a?.b!` = `(a?.b)!` | `test/unions/normalization.test.ts` (panic message); `upcast.test.ts` `postfix_before_as` (5411); `access/optionals.test.ts` "still warns of '!'" W/R | thin (runtime panic of `!` asserted only in one unions test) |
| 102 | `x!=y` scans as `!=` | scanner punctuators PB (maximal munch) | thin |
| 103 | On provably non-none value: no-op + warning 5406; `x ?? f()` never calls `f` | `access/optionals.test.ts` "a value never none", "running a redundant operator" W/R; `upcast.test.ts` | none |
| 104 | Type parameter may hold none: no warning, no error | `access/optionals.test.ts` "an operator on a type parameter runs as each instance makes it" R | none |
| 105 | Boxed difference `any(Sendable) - Int` keeps presence test | `test/unions/propagation.test.ts` R | thin |
| 106 | Optional chain links (`.c`, `.0`, `[i]`, `.m()`, `->c`) on inner value; whole chain none; parens / prefix `*` end it; `T??` = `T?` | `access/optionals.test.ts` "flattens an optional the chain reads", "keeps a chain's value optional"; corpus `patterns/optionals.ista` R | none |
| 107 | Chain is a copy, not a place: no assign, no `&self` receiver (5409/5210/2018) | `access/optionals.test.ts` "reads a copy"; corpus `patterns/invalid-optionals.ista`, `invalid-optional-reach.ista` C-/R | none |
| 108 | `(a?).b` propagate-then-read | `prelude.test.ista` only (grep `(x?).`) | thin |

### 10.5 Comprehensions

| # | Feature | Where tested (level) | Gap |
|---|---|---|---|
| 109 | `[for x in xs: e]`, `if` filter, destructuring targets, nesting, expected element type through optionals | corpus `collections/comprehensions.ista` R | none |
| 110 | `is` bindings in filter flow into body (`[for r in rs if r is Ok(v): v]`) | `binder/resolution.test.ts` "a comprehension condition flows into its body"; `narrowing/proposal-19-rules.test.ts` "a comprehension filter narrows its produced expression"; `statement-flow.test.ts` C+; spec fragment P | thin (no R with an `is` binding in the filter) |
| 111 | Works on any `Iterable` (user `iterate`) | corpus `collections/declared.ista`, `stored-none.ista` (user iterate in `for`) R | thin (comprehension over a user Iterable not confirmed) |
| 112 | Body is one expression; block expression for several statements | **not found** (comprehension body as `{ a; b }`) | missing |
| 113 | Field-loop comprehension `[for k, v in ...x: e]` / `[for K in keyof(S): e]`, element agreement | `test/computed/comprehensions.test.ts` (array over fields, keys agreement) C+/C-; corpus `computed/comprehensions.ista`, `type-field-loops.ista` R | none |
| 114 | Struct comprehension `struct{id, for k, v in ...rest: [k]: e}`, type, given-twice error, evaluation order | `comprehensions.test.ts` "a struct comprehension" + commute law PB; corpus `computed/comprehensions.ista`, `loops-comprehensions-rest.ista` R; parser 2032/2033 | none |
| 115 | `struct{for K in keyof(S): [K]: e}` from type alone | `type-field-loops.test.ts` "a struct comprehension over a type builds a nested model" R | none |
| 116 | `await` inside a comprehension body / filter | **not found** | missing |
| 117 | `?` inside a comprehension body (returns from enclosing fn) | **not found** | missing |

---

## 11 Control flow and patterns

### 11.1 Conditionals and loops

| # | Feature | Where tested (level) | Gap |
|---|---|---|---|
| 118 | `if` without `else` must be Unit (5006) | `check.test.ts` (single row) C- | thin |
| 119 | Conditions decided by types: warning, branch ruled out unchecked, `else:` suggestion | `narrowing/decided-tests.test.ts`, `test/condition-rewrites.test.ts`, `test/computed/ruled-out-code.test.ts` (PB) W/R | none |
| 120 | `true`/`false` literal decides nothing | `decided-tests.test.ts` "a condition holding a literal" W | none |
| 121 | Narrowing where test holds/fails, early exit | `narrowing/*.test.ts` (17 files) C+/R/PB | none |
| 122 | Head expression may hold a trailing lambda; missing `:` is 2142 | `parser/.../trailing-lambdas.test.ts`, `proposal-20-behaviour.test.ts` P/C- | none |
| 123 | `match` exhaustive; `case _` | see 11.4 | none |
| 124 | Cases one per line, no `;`/`,` between | `branches.test.ts` "reports a line that is not a case once"; 2039 `commaBetweenStatements` layout P | thin |
| 125 | Guards don't count toward exhaustiveness | `checker/patterns.test.ts` exhaustiveness row "a guarded case" C- | none |
| 126 | `while`/`for` Unit; `while true` with no break is `Never`; `fn f() -> Int: while true: return 1` | `narrowing/statement-flow.test.ts` L79-113 C+/C- | none |
| 127 | `for` over any `Iterable`; cursor giving optional reported | `statements/loops.test.ts` "iterate" C+/C- | none |
| 128 | `break`/`continue` innermost; outside loop (5017) | corpus `run/control.ista` R; `check.test.ts`, corpus `closures/invalid-closures.ista` (5017) C- | none |
| 129 | Labels: `break outer`/`continue outer`, distinct (5709), unknown (5706), unused warned (5711), misplaced (2130), `retry:` suggestion | `statements/loops.test.ts` "labels"; corpus `holders/invalid-labels.ista`, `holders/hold-scopes.ista`, `test/suites/holders.test.ista` R/C-; `proposal-5-behaviour.test.ts`, `literals/indented-values.test.ts` (2130 / retry) | none |
| 130 | `return expr` must have function's return type | covered incidentally (5001 everywhere) | none |

### 11.2 Field loops

| # | Feature | Where tested (level) | Gap |
|---|---|---|---|
| 131 | `for k, v in ...x` name order; `...*x` over shared struct | `test/computed/field-loops.test.ts` "visits every struct's fields in name order"; corpus `computed/comprehensions.ista`, `loops-comprehensions-rest.ista` R | none |
| 132 | Exactly two targets; key name or `_` (2030/2031); `if` in header (2037) | `field-loops.test.ts` C- | none |
| 133 | Key is literal-typed, compares with any field name, single key `y[key]` place | `field-loops.test.ts` "has a single key: y[key]…", "compares and matches its key with any field's name" C+/R | none |
| 134 | Checked once per field; shape-conditioned T: per named field + once for the rest (opaque) | `field-loops.test.ts` "checks its body once per field", "runs over a constrained type parameter"; `field-loops-over-meets.test.ts` C+ | none |
| 135 | Empty struct / value of type `Never`: checked once as dead code | `field-loops.test.ts` "runs over no field of an empty struct"; `type-field-loops.test.ts` "runs over a struct with no field as code that never runs" | thin (value of type `Never` subject not found) |
| 136 | Mistake reported once; unreachable-case warned only if every pass | `field-loops.test.ts` "reports a mistake every pass makes alike once"; `narrowing-flow.test.ts` "opposite outcomes of one test in different passes" W | none |
| 137 | `for K in keyof(S)` / bare `keyof S`; `S[K]` statics | `type-field-loops.test.ts` (whole file, PB commute) C+/R | none |
| 138 | Loop like any other: `break`, `continue`, labels, `await`, `?`, `return` | `field-loops.test.ts` "is a loop: break…"; `lowering/flow/field-loops/field-loop-bodies.test.ts` "awaits inside a pass", "returns from a nested pass"; `field-loops.test.ts` (lowering) "leaves a pass early by `?`" R | thin (labeled `continue outer` across passes not found) |
| 139 | Lambda per pass / closure over pass variable | `field-loops.test.ts` "makes a lambda per pass"; `field-loop-bodies.test.ts` "closes over a pass's variable" R; `test/regressions/field-loop-*.ista` | none |
| 140 | Field-loop subject refused when no fields (5166) | `field-loops.test.ts` "is refused over what has no fields" C- | none |

### 11.3 Patterns

| # | Feature | Where tested (level) | Gap |
|---|---|---|---|
| 141 | Call patterns: positional, named, `...` rest, spread `...children`, items past fixed fields, `(_, _, first, ...)` | corpus `variants/patterns.ista` R, `variants/invalid-patterns.ista` (5426/5427/5428/5429/5430) C-; `patterns/walk/kinds/variant-calls.test.ts` PB | none |
| 142 | Warnings: `case Expired()` (5138), bare `case Rejected` (5431, not for all-Unit fields), `case List()` with defaults (5432) | `checker/patterns.test.ts` "a variant written as it is built"; `proposal-7-behaviour.test.ts` W | none |
| 143 | `as` binds the enum; variant fields readable through `r` | `narrowing/variant-facts.test.ts`; corpus `patterns/match.ista` R | none |
| 144 | Struct in braces / variant in braces error (5433) | `variant-calls.test.ts`, corpus `computed/invalid-rest.ista` C- | none |
| 145 | Struct items: `field`, `field as name`, `field == expr` / comparisons, `field is P`, `...rest`, `..._` | corpus `patterns/match.ista` R; parser `patterns.test.ts` "struct patterns" P; `test/computed/rest-patterns.test.ts` PB | none |
| 146 | `...rest` type is mapped struct; over shape-conditioned T is opaque struct | `test/computed/rest-patterns.test.ts`, corpus `computed/loops-comprehensions-rest.ista` R | none |
| 147 | Struct pattern on shape-conditioned T in declaration target `const struct{title, ...rest} = form` | `rest-patterns.test.ts`, corpus `loops-comprehensions-rest.ista` ("...rest in declaration targets") R | none |
| 148 | Literal / tuple / `_` / bare name (camel binds, Pascal refers) / qualified name refers | corpus `patterns/match.ista` R; `checker/patterns.test.ts` "a pattern naming nothing"; `selectors.test.ts` | none |
| 149 | Pattern name that names no variant/type/constant: 5402 `notPatternName` | **not found** (0 refs; emitted in `constructs/patterns/walk/kinds/references.ts:57`) | missing |
| 150 | Anonymous struct `case struct{…}`; alias naming anon struct; vs struct decl inside `any` | corpus `unions/matching.ista`, `unions/invalid-matching.ista`; `test/unions/matching.test.ts` R/C- | none |
| 151 | Literal on union selects member first; `case 1` on `Int?`; on `any` matches inside | `test/unions/matching.test.ts`, `any-patterns.test.ts`, corpus `unions/member-literal-patterns.ista`, `unions/any-literals.ista` R | none |
| 152 | `case "draft" as d` binds literal type | corpus `unions/member-parameters.ista`, `unions/collapse.ista`; `test/unions/uses-json-and-members.test.ts` C+/R | thin |
| 153 | Negative literal `-1` in pattern | corpus `patterns/match.ista`; exhaustiveness row "a negated zero after zero" R/W | thin |
| 154 | One-element tuple never `none` (`(None,)`) | `test/unions/tests-as-membership.test.ts`, `types/algebra/algebra.test.ts`, `test/algebra-oracle.sweep.test.ts` (PB) | none |
| 155 | Alternatives `A \| B`, same bindings same types (5412), first match gives values, `A \| B as x` | corpus `patterns/alternatives.ista` R, `invalid-alternatives.ista` C-; `test/unions/matching.test.ts`, `absorption.test.ts` | none |
| 156 | Arrays `[a, b]`, rest anywhere, `..._`, one rest at most (2071) | corpus `patterns/arrays.ista` R; parser `patterns.test.ts` C-; `checker/patterns.test.ts` rows | none |
| 157 | Ranges `1..=5`, `0..10`, `..0`, `90..`, negative bound; empty range error (5415); non-literal bound (2026) | corpus `patterns/ranges.ista` R, `invalid-alternatives.ista` (5414/5415) C-; parser "reports a range bound that is not a literal" | none |
| 158 | Refutable patterns refused in declaration/loop targets (5203) | corpus `patterns/invalid-refused-targets.ista`, `invalid-alternatives.ista` C- | none |
| 159 | Bare binding hiding a module constant (4025), incl. star/prelude; ambiguous (4022); nearer local hides | `src/compiler/binder/pattern-constants.test.ts`, `narrowing-flow.test.ts` C- | none |
| 160 | Referring qualified constant compares with `==` conversions; member-of-union compare | `checker/numeric-constants.test.ts`, `selectors.test.ts`, `binder/pattern-constants.test.ts` C+/R | thin |
| 161 | Type patterns: `case Int as n`, `x is String as s`; against `any`; generic by bare name (`case Box` vs `Box<Int>`) | corpus `patterns/type-patterns.ista` R; `constructs/patterns/type-patterns.test.ts` PB | none |
| 162 | Type pattern on type param value / `any` value with generic name: compile error (5154/5155) | corpus `patterns/invalid-type-patterns.ista` C-; `test/unions/type-parameter-cases.test.ts` | none |
| 163 | Generic alias in pattern error (5416) | corpus `patterns/invalid-type-patterns.ista` (single row) C- | thin |
| 164 | `Never` names no type in a pattern | **not found** (`case Never`) | missing |
| 165 | `case T` against `T \| Int` / `any` / meet `T & String` | `test/unions/type-parameter-cases.test.ts`, `instantiated-tests.test.ts` R | none |
| 166 | `any(X)` patterns incl. against `any(Y)` binding `any(Y & X)`; bare `any` binds | `test/unions/any-patterns.test.ts`, `known-through-parts.test.ts`, `check-totality.test.ts` R | none |
| 167 | Ruled-out cases warned once (5422), guard/body unchecked, `x is` ruled-out always false | `selectors.test.ts`, `variant-calls.test.ts`, `test/computed/ruled-out-patterns.test.ts` (PB), `decided-tests.test.ts` W | none |
| 168 | Taking apart a T-typed value is a compile error (5435) | `test/unions/instantiated-tests.test.ts` (single file) C- | thin |
| 169 | Numeric literal patterns: Decimal exact fractional, Float runtime comparison, `as` keeps representation | `checker/numeric-constants.test.ts`, `checker/patterns.test.ts`, `selectors.test.ts` C+/R | thin (Decimal fractional pattern at R not confirmed) |
| 170 | On a union: selection rules (alias, generic bare name, literal base, `none`, `any` member, variant's enum, tuple/array kind, range literal members) | `test/unions/matching.test.ts`, `case-takes.test.ts`, `case-takes-qa.test.ts`, `type-case-structure.test.ts`; corpus `unions/matching.ista`, `alias-patterns.ista`, `member-literal-patterns.ista` R/PB | none |
| 171 | Several members taken apart error (5418); type args only on a union pattern (5419); `case Box<Int>{value}`, `case Some<Int>(n)` | `selectors.test.ts`, `variant-calls.test.ts`, corpus `unions/invalid-matching.ista`, `unions/invalid-member-parameters.ista` C-; `test/unions/matching.test.ts` R | none |
| 172 | Remaining type of a case binder | `patterns/exhaustiveness/remaining.test.ts`; `test/unions/difference-patterns.test.ts` C+/W | none |
| 173 | `is` outside match: bindings in `if`/`while` body and `and` rhs, not after `if` (4003), not through `or` (4004) | corpus `patterns/is.ista` R, `patterns/invalid-is.ista` C-; `binder/module/visibility.test.ts` "holds an `is` binding where the match is known to hold" | none |
| 174 | `is not` binds nothing (4026) | `binder/pattern-constants.test.ts`, `narrowing-flow.test.ts` "is not binds nothing" C- | none |
| 175 | Narrowing: meet/difference, `==`/`!=` with none/literal, discriminant field (`x.kind == "circle"`), numeric conversion narrows nothing, path parts after `b is Box{v is Int}` | `narrowing/*.test.ts`, `literal-equality.test.ts`, `path-reads.test.ts`, `conditions/literal-equality-shared.spec.test.ts`, `wiring/body/facts/decisions.test.ts` C+/R | none |
| 176 | Where facts hold/fail incl. comprehension filter, guard, match subject; chained comparison narrows (`none != n < 3`) | `proposal-19-rules.test.ts`, `proposal-19-behaviour.test.ts`, `statement-flow.test.ts` C+ | none |
| 177 | After early exit, loop exits (`break` facts joined) | `statement-flow.test.ts` C+ | none |
| 178 | What narrows vs not (getter, keyed member, `&` param, `->`, index, call, `ista const`, extern const, transient) | `path-reads.test.ts` "a part narrows nothing where it may change…", `let-narrowing.test.ts` "never as a transient" C- | none |
| 179 | `let` narrowing by assignment / declaration; loop turns join; >5 widenings fall back | `let-narrowing.test.ts`, `loop-turns.test.ts` C+/R | none |
| 180 | Writing through a narrowed `let` (`b.v = 2`, `&self`, `&b`) | `let-narrowing.test.ts` "writing through a narrowed let acts on its value" C+ | none |
| 181 | Lambdas see facts where written, minus captured lets assigned later | `let-narrowing.test.ts` "a closure sees the facts", `narrowing-flow.test.ts` "a lambda sees what holds where it is written" C+ | none |
| 182 | Narrowed type drives inference and overload choice | `narrowing-flow.test.ts` "a generic reads a narrowed name as each of its instantiations"; `let-narrowing.test.ts` "&x before overloads of both its views takes the narrowed one" C+ | none |
| 183 | Variant facts (fields read-only, copies carry, `&` forgets, common field of several variants) | `narrowing/variant-facts.test.ts`, `variant-reach.test.ts`, `variants.test.ts` (PB) C+/C-/R | none |

### 11.4 Exhaustiveness

| # | Feature | Where tested (level) | Gap |
|---|---|---|---|
| 184 | Constructors: enum variants, union members, literal types, Bool, tuples/structs field by field, Array lengths | `checker/patterns.test.ts` exhaustiveness table (~24 rows); `exhaustiveness/exhaustiveness.test.ts` "finds missing values exactly when…" PB | none |
| 185 | `Result<Int, Never>` covered by `Ok` alone; `Err` there ruled out | `selectors.test.ts`, `ruled-out-patterns.test.ts` | thin |
| 186 | Range covers literal members of a union; acts as guard on Int | `checker/patterns.test.ts` row "ranges, which act as guards"; `test/unions/matching.test.ts` | thin (union-of-literals coverage by range not confirmed) |
| 187 | Types with no list (Int, Float, String) never covered by literals; missing example values (`2` after 0,1) | `checker/patterns.test.ts` rows; `exhaustiveness.test.ts` "takes literals of a type without a finite signature as never covering it" | none |
| 188 | `any` types need `case _` | `test/unions/any-patterns.test.ts` | thin |
| 189 | `== literal/variant` counts as pattern; other comparisons and `==` constant act as guards | `checker/patterns.test.ts` rows "== against none", "a comparison acting as a guard" | thin (`== constant` acting as guard not found) |
| 190 | Unreachable case warning (5401) | `checker/patterns.test.ts`, `remaining.test.ts`, `decided-tests.test.ts` W | none |
| 191 | Difference types: values taken out never asked (`(Bool,Bool) - (true,true)`) | `checker/patterns.test.ts` row, `test/unions/difference-patterns.test.ts` | none |
| 192 | Subject narrowed by prior test judged on narrowed type | `decided-tests.test.ts` L134-150, `variant-facts.test.ts` | none |
| 193 | Erroneous pattern covers nothing, leftovers not reported | **not found** | missing |
| 194 | After a collapse first matching case wins; unreachable-after-collapse not reported | corpus `unions/collapse-patterns.ista`, `unions/collapse.ista`; `test/unions/instantiation.test.ts` (PB) R | none |
| 195 | 80-variant enum scale | `remaining.test.ts` "covers an 80-variant enum case by case" | none |

---

## 12 Errors and panics

| # | Feature | Where tested (level) | Gap |
|---|---|---|---|
| 196 | `Result<T, E = Error>`, `Error{message, code, trace}` | corpus `patterns/results.ista`, `patterns/invalid-errors.ista` (5026/5014) R/C- | none |
| 197 | `?` on Result: Ok payload or return Err; error type converts into a union (`NotFound \| Timeout`) | corpus `patterns/results.ista`, `unions/conversions.ista`, `unions/invalid-conversions.ista`; `test/unions/conversions-and-literals.test.ts` R/C- | none |
| 198 | `?` outside Result (5404), wrong error type (5405), outside function (5408), outside optional (5437), ambiguous none+Err (5436) | corpus `patterns/invalid-results.ista`; `constructs/expressions/control/propagate.test.ts`; `test/unions/propagation.test.ts` C- | none |
| 199 | `?` on optional returns none; result must admit None in every instantiation | `access/optionals.test.ts` "propagates none only into an optional result"; `test/unions/propagation.test.ts` R/C- | none |
| 200 | `?` on `any(Sendable)` boxed none absent / boxed Result present | `test/unions/propagation.test.ts` R | thin |
| 201 | `?` on a never-none non-Result warns 5406 | `access/optionals.test.ts` "gives the value through '?' without leaving the function" W/R | none |
| 202 | Inferred result from `?` exits (`fn pass(x: Int?): x?` → `Int?`; `Result<Never, E>`; optional Result) | `constructs/closures/returns.test.ts` (PB) C+ | none |
| 203 | Forwarding lambda can't propagate bare Err/none | `propagate.test.ts` "checks a forwarding lambda's early exit against the future its body actually returns" C- | thin |
| 204 | `?` in parameter default (5408) | `checker/patterns.test.ts` "is refused outside any function" C- | thin |
| 205 | `?` in lambda/local fn returns from it; `?` in async fn | corpus `combined/propagate-in-closure.ista` ("asyncErr", "genericErr") R | none |
| 206 | `try { … } catch fn(e): h` rows: Result, Optional, Future<Result>, Future<T?>, Future<T> | `src/stdlib/_attempts/_attempts.test.ts` (it.each rows), `_attempts.test.ista` (8 tests) R/C | none |
| 207 | `?` in try work reaches handler | `_attempts.test.ista` "'?' in the work reaches the handler" R | none |
| 208 | Future rows: disposed at await → handler gets `Cancelled` after work's `onExit`; work finished first never calls it | `_attempts.test.ista` "a future row whose work finished first never calls the handler"; corpus `weak-side/disposal-wins.ista`, `weak-side/graceful.ista`, `test/regressions/live-disposal-wins.ista`, `test/suites/awaitables.test.ista` R | none |
| 209 | Handler is a closure changing captured vars; sync only (refuse awaiting handler) | `_attempts.test.ista` "…which may change what it captured"; `_attempts.test.ts` "refuses a handler that awaits" R/C- | none |
| 210 | Try call mark = join of work and handler; ista work + live handler error | `_attempts.test.ts` "joins the work's and the handler's kinds"; `proposal-23` "try/catch over a simple work (B241)" C+/C- | none |
| 211 | Panics never reach handler | `_attempts.test.ista` "every row agrees when the instance crashes at every await" (crash ≠ panic) | thin (panic inside try work not found) |
| 212 | Work fitting no row (5002): `try { 5 }`, `Result<T,E>?`; type-param-decided outer form | `_attempts.test.ts` it.each rows, "refuses work whose outer shape a type parameter decides…", "takes a Result work whose type parameters a generic body leaves open" C- | none |
| 213 | `try` without `catch` unused (5025) | `_attempts.test.ts` "reports a try left without a handler as unused" C- | none |
| 214 | Prelude re-exports only `try`, `catch`, `Cancelled`; user `op_call` never meets rows | `checker/field-privacy.test.ts` (Tried/RowOf privacy) | thin |
| 215 | Translating absent ↔ error with match (spec module example) | `check.test.ts` doc examples (SE check clean) | thin |
| 216 | Traces: default `_trace()` frames, format `at fn (module:line:col)`, innermost first; built via function value / default | `src/stdlib/prelude/error-trace.test.ts` (4 tests) R | none |
| 217 | Written `trace` kept; spread `Error{...error, message}` keeps trace | corpus `patterns/results.ista` ("given kept") R | thin |
| 218 | Release build: traces empty (Error and panic) | `src/cli/commands/build.test.ts` (grep match) R | thin |
| 219 | Results must be used (5025) | `checker/patterns.test.ts` "a Result that must be used"; corpus `patterns/results.ista` header R/C- | none |
| 220 | Result of sendable types is sendable (reply into `replyTo` inbox) | `conformance/conformance.test.ts` (Sendable rows) C+ | thin (no R sending a Result through an inbox) |
| 221 | Bugs panic: index out of range, zero divisor (`div`, `floorDiv`, `%`, `mod`), missing map key; safe `at`/`get` | corpus `collections/panic-index.ista`, `panic-key.ista`, `run/panic-remainder.ista`; `math.test.ista` "rejects a zero divisor in all four operations"; `runtime/run/compiled/primitives.test.ts` R | none |
| 222 | `panic` is `Never`; stops instance | corpus `patterns/panic.ista`, `run/panic.ista`, `run/panic-after-separators.ista` R | none |
| 223 | Nothing committed; segment discarded; instance stays at last snapshot | `runtime/host/instances/commits.test.ts` "a panicked segment"; `test/golden/scenarios/spawn-panic.ista` (child spawned before panic never written) R | none |
| 224 | Frozen: nothing disposed, no `onExit` runs, revertible messages stay, spawned instances keep running | `spawn-panic` covers spawn side only | thin (no-onExit-on-panic / revertible-stays not found) |
| 225 | Panic recorded with message + trace; `ista run` prints and exits non-zero | `cli/commands/run*.test.ts`, `runtime/host/instance-ends.test.ts` "a panic" R | none |
| 226 | Operator inspect / retry from snapshot / terminate (disposes everything, keeps panic) | `test/golden/scenarios/retry.ista`, `terminate.ista`, `spawn-inspect.ista`; `runtime/host/boundary/host-resources.test.ts` "is disposed when its panicked instance is terminated" R | none |
| 227 | `runtime.isolate` instance panic terminates at once | `instance-ends.test.ts` "is terminated at once when isolated and it panics" R | none |
| 228 | Host result not matching declared type panics at `extern fn` call | `test/golden/scenarios/host-codecs.*`; `runtime/host/boundary/host-resolvers.test.ts` (misuse panics) R | thin |

---

## 13 Modules and packages

### 13.1 Modules

| # | Feature | Where tested (level) | Gap |
|---|---|---|---|
| 229 | One module per file, entry + transitive imports merged | `program/program.test.ts` "loading" + "a random module graph" PB | none |
| 230 | Every top-level declaration exported except `_` names (4010) | `binder/bind.test.ts`, `re-exports.test.ts`, `import-renames.test.ts` C- | none |
| 231 | Test module may name `_` of same package (§18); `m._helper` on namespace | `cli/commands/test.test.ts`, corpus `testing/helpers.test.ista`, `testing/invalid-imports.ista` (4015) R/C- | none |
| 232 | Re-export `export a, b from`, `export a as b from`, `export * from` | `binder/re-exports.test.ts`, `checker/home-modules.test.ts`, `editor/.../re-export-rename.test.ts` C+ | none |
| 233 | Re-export list combining bare star with named/renamed items; parenthesized multiline re-export list | **not found** (no `export (`, no `export *, a` anywhere in tests) | missing |
| 234 | `export * as m from` refused (4024 `reexportNamespace`) | **not found** (0 refs; emitted in `binder/link/top-level/export-directives.ts:21`) | missing |
| 235 | Re-export adds to public interface only (module itself must import to use) | **not found** explicitly | missing |
| 236 | Multiple paths to one declaration exposed once; overload sets across re-exports; conflicting non-functions (4023) | `re-exports.test.ts` "links a cycle and a renamed diamond…", "merges overloads by declaration identity…", "diagnoses conflicting non-functions…" C+/C- | none |
| 237 | Private names stay private across re-exports, incl. from test modules | `re-exports.test.ts` "reports … a private re-export even from a test module"; `project/packages/packages.test.ts` "keeps a library's private names from a dependent's tests" C- | none |
| 238 | Internal modules (`_` file or folder) only within package (4027); public re-export makes them public | `project/packages/packages-edges.test.ts` ("is refused when only a folder on its path starts with `_`", "/std/_endings" refused) C- | thin (re-export making internal names public, and ADL/conformance reaching internal modules: not found) |
| 239 | `import a, b from`, parenthesized lists, `name as alias` (only alias in scope), several aliases of one export | `parser/.../import-lists.test.ts` (PB), `binder/import-renames.test.ts` "binds only the alias in scope" C+ | none |
| 240 | `* as m` namespace, `*` binds every export, private excluded even in test module | `binder/star-imports.test.ts` "binds every export…", "binds no private name", "stands beside a namespace and names in one import" C+ | none |
| 241 | Name bound twice (4006), clash with local (4007) | `bind.test.ts`, `import-renames.test.ts` C- | none |
| 242 | Star-brought name clashing: error only where used (4022); adding an export breaks no non-user | `star-imports.test.ts` "reports nothing for a name it shares with %s", "reports … once" C- | none |
| 243 | Two ways to one export are one; star function joins prelude overloads | `star-imports.test.ts` "takes two ways to one export as one", "meets the prelude as a named import does" C+ | none |
| 244 | Path names exactly one module: none (3000), several (3001) | `program.test.ts` "a path names exactly one module" C- | thin (3001 one test) |
| 245 | Toolchain path syntax: segments, `.ista` implied, dots, bare `'json'` names nothing | `foundation/language/names/import-paths.test.ts`, `cli/commands/import-paths.test.ts`, `project/file-loader.test.ts` C | none |
| 246 | `/std` vs `/pkg` roots never meet; `/ista` reserved; manifest is `/pkg/package`; lockfile no module | `project/project.test.ts` "loads a std path from the std and a project path from the project", `package-paths.test.ts`, `cli/commands/packages.test.ts` "names the lockfile as no module", "runs its own program with its own manifest as /pkg/package" R/C | none |
| 247 | Mounts `/lib/...` resolve to linked package; no transitive mounts | `project/packages/packages.test.ts` "can't be reached through another package's mounts", `import-paths.test.ts` "resolves inside a mounted package by that package's own namespace" C | none |
| 248 | Relative paths `./`, `../`, never climb out of package | `file-loader.test.ts` "takes a relative path…", `import-paths.test.ts` "resolves a relative path…" C | thin (`../x` at package root naming nothing not confirmed) |
| 249 | `.`/`..` normalization, trailing `/`; formatter writes simplified path, never flips relative/absolute | `import-paths.test.ts` "simplifiedImportOf" (idempotent) PB-ish; `file-loader.test.ts` `/pkg/deep/../a` | none |
| 250 | Imports inside std resolve within std; missing std dep is missing even if project supplies it | `project/project.test.ts` "keeps standard module dependencies inside std…", "reports a missing standard dependency even when the project can supply that name" C- | none |
| 251 | Project sources: skip lockfile, `vendor/`, `node_modules/`, hidden dirs, nested packages | `project/project.test.ts` "findProjectSources" (PB walk), `cli/commands/packages.test.ts` "leaves out a nested package's folder" | thin (individual skip rules not each asserted) |
| 252 | Import/re-export cycles allowed; cycle of named re-exports without declaration → missing export | `program.test.ts` "follows import cycles", `re-exports.test.ts` "reports a named cycle with no declaration…" C- | none |
| 253 | ADL: operator on type from another module found without import; type arguments don't count | `resolution/choosing/adl.test.ts` (4 tests), corpus `generics/adl.ista` R | none |
| 254 | ADL primitive home (`s.trim()`, `sqrt(4)`) | `checker/home-modules.test.ts` "makes literal receiver calls…" C+ | thin |
| 255 | Local clash with argument-home function diagnosed at declaration | `home-modules.test.ts` "rejects a local duplicate of an argument-home overload before any call" C- | none |
| 256 | Namespace call `m.f(x)` looks only in `m` | `home-modules.test.ts` "keeps a qualified call and a qualified callback within the namespace" C | none |
| 257 | Anonymous struct / union has no ADL home | **not found** | missing |
| 258 | Externs bound by module path + name (same short name in two modules) | `test/golden/extern-keys.test.ts`, `stdlib/std-externs.test-kit.ts` | thin (two user modules declaring same-named externs not found) |
| 259 | `/std/regex` loaded for slash literals; type needs explicit import | `checker/constructs/desugaring/regex.test.ts`, `program.test.ts` "validates regex syntax…" (3002) C | none |
| 260 | Prelude implicit; can't reuse prelude names (4008); top-level fn joins prelude overloads; aliased import joins nothing | `bind.test.ts`, `import-renames.test.ts`, `home-modules.test.ts` "joins the prelude by the public name of a re-export imported under its own spelling", "checks the overloads a named import first joins with the prelude" C+/C- | none |

### 13.2 Packages

| # | Feature | Where tested (level) | Gap |
|---|---|---|---|
| 261 | Manifest `package.ista` compiled, `const package: Package`, imports only `/std` (6010) | `packages/schema/manifest-check.test.ts` (11 tests), `cli/commands/packages.test.ts` "refuses a manifest importing…" C- | none |
| 262 | Checks: semver (6003), ista range (6004/6005), name Git address (6002), link key (6008/6009/6019), program name/entry (6006/6007/6020) | `manifest-check.test.ts`, `packages/manifest.test.ts` C- | none |
| 263 | Finding the root; nested manifest is separate package; editor per-file root incl. vendored copy | `project/package-root.test.ts`, `cli/commands/packages.test.ts`, `editor/lsp/vendored-documents.test.ts` R | none |
| 264 | Identity: canonical path, `:` for nested mounts, folder never taken for nested mount | `project/packages/packages.test.ts` "is named by the copy the root sees it at", `packages/graph/graph.test.ts` C | none |
| 265 | Two copies are distinct types; diagnostic names path + package name/version | `packages-edges.test.ts` "are told apart by name and version inside an Array too", "read by path alone when the two types are of different packages" C- | none |
| 266 | Externs of a dependency keyed under root mounts | **not found** specifically | missing |
| 267 | Literal resolution, no version selection, two copies | `packages.test.ts` "are two packages" | none |
| 268 | Link cycles (6018), one package at two versions on a chain resolves | `graph.test.ts` "report a cycle once", "allow one package at two versions on a chain" C- | none |
| 269 | Dependency `Path` link pinned at parent's commit, can't climb (6024) | `graph.test.ts` "of a dependency name its repository at the pinned commit"; `package-security.test.ts` "a dependency Path link climbing out" C- | none |
| 270 | Root override by chained key; stale override (6014); chained key in dependency (6013) | `graph.test.ts` "replaces a dependency's link by the root's chained key", "refuses an override that replaces no link", "refuses a chained key in a dependency's manifest" C- | none |
| 271 | Symlinks share identity; chains resolve; cycle (6017) / dangling (6015) | `graph.test.ts`, `packages.test.ts` "are one copy once a symlink shares them" C | none |
| 272 | Package manager writes caret-compatible sharing; prints renames; incompatible symlink (6016) | `packages/graph/sharing.test.ts` (16, incl. order-independence), `package-manager.test.ts` "shares compatible deep copies… prints the renames", "refuses a hand-written symlink to an incompatible copy" R | none |
| 273 | Hand-written symlink makes lock stale until `ista vendor` | `package-manager.test.ts` (incompatible case only) | thin |
| 274 | Lockfile: one entry per canonical path, pinned commit + hash; stale lock (6025) at root links | `packages/graph/lock-state.test.ts`, `packages-edges.test.ts` "lock … is stale" (5 tests), `schema/codec/lock.test.ts` (6012) C- | none |
| 275 | Lock codec field validation: invalid folder (6021), commit (6022), hash (6023); dependency link problem (6026) | **not found** (0 refs each) | missing |
| 276 | Vendoring: folder naming `name@version-hash8`, content hash spec, refusals (symlinks, climbing paths, case/Unicode collisions, Windows names), `-` URL/ref refused, no credential prompt for dependency-only hosts | `packages/hash.test.ts`, `package-security.test.ts` (15), `package-manager.test.ts` "refuses a ref that git would read as an option" R | thin (Unicode-normalization collision and Windows device names: only "differ only in case" found; credential-prompt rule not found) |
| 277 | Copied set excludes tests; manifest + license required | `package-manager.test.ts`, `package-lifecycle.test.ts` | thin |
| 278 | Commands `init/add/remove/update/vendor/verify`, exit codes 0/1/2, atomic writes | `package-manager.test.ts` (20), `package-lifecycle.test.ts`, `package-security.test.ts` "leaves the manifest and vendor/ as they were when an add is refused" R | thin (exit code 2 cases, `ista init` not confirmed) |
| 279 | `ista check`/`test` take root's sources/tests only; only root's programs run | `cli/commands/packages.test.ts` "takes a package's tests only", "builds `main`…" R | none |
| 280 | Manifest `links` edited through syntax tree; non-`Git(...)` form left to hand edit | `packages/schema/manifest-edits.test.ts` (5) R | none |

---

## Diagnostic codes of these chapters with no negative test

Searched by code number and catalog key over every test file (script over all catalogs; 456 codes total, 21 with zero references repo-wide).

| Code | Key | Chapter rule |
|---|---|---|
| 5611 | `unmarkedWaits` | §9.1/§9.2 simple code waiting on a kinded future |
| 5402 | `notPatternName` | §11.3 pattern names no variant, type or constant |
| 4024 | `reexportNamespace` | §13.1 re-export lists names or a bare star (`export * as m`) |
| 5380 | `undecidedCall` | §10.2/§8.1 operator/call chosen while argument types still inferred |
| 6021 / 6022 / 6023 | `invalidFolder` / `invalidCommit` / `invalidHash` | §13.2 lockfile entries |
| 6026 | `dependencyLinkProblem` | §13.2 dependency's broken link |

Codes in scope with exactly one referencing test file (single point of failure): 5006 `ifWithoutElse`, 5410 `returnOutsideFunction`, 5412 `differentAlternatives`, 5413, 5414, 5415, 5416 `genericAliasPattern`, 5435 `takenApartUndecided`, 5427/5429/5430 call-pattern arity/twice/spread, 5711 `unusedLabel`, 3001 `ambiguousImport`, 4023 `conflictingExports`, 2003 `mixedOperators` (`??` with `and`/`or`), 2020 `elseNotLast`, 2030/2031/2037 field-loop header, 5617 `defaultTypedFieldKind`, 5693 `asyncMarkNotKind`, 6011, 6013, 6016, 6017, 6018, 6019, 6024.

## Risky untested interactions (concrete combinations)

Marks (9)
- Mark-generic `M fn` used at simple, live and ista from one program, where the ista instantiation crosses a persisted wait and is resumed: only one R test of per-mark entries (`proposal-8`).
- Implicit calls judged by the data rule other than operators and loop cursors: a live `op_index`/`op_setIndex` read in simple code, a live `includes` behind `in`, a live `T.from` behind `T(x)`, a live `op_call` on a callable struct, a live `onAwait` behind `select`. Not found.
- `any(X)` hiding a live value, then passed through a generic simple function and back into live code (kind crossing through boxing + generics): only two asserts in `data-rule.test.ts`.
- Mark settled by a variable's later uses (§9.2 → §7.1): not found.
- Kinded data in a field-loop pass vs comprehension over fields vs struct comprehension: field loops covered, struct comprehension producing live fields not found.

Operators (10)
- User arithmetic operators other than `+` (`-`, `*`, `/`, `%`, unary `-`, `<<`/`>>`) on a program's own type, in generic code through their traits (`Subtractable`, `Shiftable`…), and as function values (`op_subtract` passed like `op_bitAnd` is in `prelude.test.ista`).
- Operators × ADL × generics: a generic function in module A using `+` on `T`, instantiated in module B with a type from module C whose `op_add` lives in C and isn't imported by A or B.
- Compound assignment on every place form × user operator: `x->f -= v`, `xs[i] *= v`, `s[k] **= 2` on a key of several fields, `m[k] += 1` on a missing Map key (spec: panics as `op_index`).
- Comparison chain × user `op_compare` with side effects in operands × short-circuit at the first failing link, with mixed `==`/`in`.
- `x as T` upcast into `any(X)` / union then runtime match on it; upcast inside `select` case (parentheses rule) not found.
- Keyed members × optional chain × method call: `x?.k(…)`; keyed `op_index` that is generic and async-refused; `Map<String,V>` having no keyed members (not found).
- Slicing assignment through a field/element place (`s.xs[1..3] = …`, `xs[i][..2] = …`).

Comprehensions (10.5)
- `await` inside a comprehension body or filter in an `ista async fn` (persistence of a half-built array across a wait): not found.
- `?` inside a comprehension body (early return mid-build, releasing built elements): not found.
- Comprehension body as a block expression `{ a; b }`: not found.
- Comprehension over a user `Iterable` whose cursor is generic or kinded.

Control flow & patterns (11)
- Labeled `break`/`continue` targeting an outer loop from inside a field-loop pass (unrolled) or from a comprehension: not found.
- Patterns × generics × exhaustiveness: `match` on `Result<T, E>` inside a generic function instantiated with `E = Never` (collapse makes `Err` unreachable) at runtime; range pattern covering a union of int literals coming from a type parameter.
- Patterns on values reached through a shared-struct handle (`match *h`, `h->state is P as v`) — narrowing of `->` is refused, so the bind-first idiom (`self->when is T as w`) should have a runtime test; only std prelude code uses it.
- Decimal fractional literal patterns at runtime, and Float-supplied-by-integer pattern comparison (`case 1` against Float): checker-only evidence.
- `Never` as a pattern name; erroneous-pattern-covers-nothing rule (§11.4); `== constant` acting as a guard: not found.
- Variant facts × async: a variant proven before an `await` and read after it (a `let` could be reassigned by a lambda run during the wait).

Errors (12)
- `?` inside the work of `await try { … }` combined with a cancellation arriving after the `?` decided (Err vs Cancelled race at the handler).
- Panic inside a `try` work (must not reach the handler) — only crash-at-every-await is tested.
- Panic freezing: no `onExit` runs, revertible messages stay in inboxes — not asserted.
- `?` × generic propagation into `Result<T, E1 | E2>` with `E` type parameters converting at instantiation.
- Result sent through a `replyTo` inbox (Results are data) at runtime.
- Trace contents of an `Error` built inside a mark-generic or field-loop-unrolled function (frame naming per instantiation/pass).

Modules (13)
- Re-export list syntax: parenthesized multiline `export (a, b) from`, `export *, a as b from`, and `export * as m` refusal (4024): parser + binder untested.
- Re-exported names usable in the re-exporting module only via its own import (§13.1 "adds names to the public interface only"): not found.
- Internal (`_`) module re-exported by a public module, then reached by ADL/conformance from an importer: not found.
- Generic instantiation across packages: a generic function in `/lib/a` instantiated with a type from `/lib/b` where two copies of `/lib/b` exist (identity mismatch inside instantiation).
- Two user modules declaring `extern fn` with the same short name, both bound by a host (extern keys by module path).
- Pattern-constant hiding (4025) for a constant arriving through a re-export chain or a package mount.
- Overload set merging across `*` import + re-export + prelude for an operator function (`op_add`) — the union of ADL and imported overloads choosing the same function twice.

## Tally

Features listed: 280 (ch9: 39, ch10: 78, ch11: 78, ch12: 33, ch13: 52).

| Chapter | Features | none | thin | missing |
|---|---|---|---|---|
| 09 Marks | 39 | 21 | 16 | 2 |
| 10 Expressions/operators | 78 | 51 | 21 | 6 |
| 11 Control flow/patterns | 78 | 61 | 14 | 3 |
| 12 Errors/panics | 33 | 22 | 11 | 0 |
| 13 Modules/packages | 52 | 36 | 10 | 6 |
| **Total** | **280** | **191** | **72** | **17** |

Missing (17): #20 5611 unmarkedWaits · #30 mark settled by a variable's uses · #58 user `Shiftable` · #72 upcast in a `select` case · #78 Map has no keyed members · #112 comprehension block body · #116 `await` in a comprehension · #117 `?` in a comprehension · #149 5402 notPatternName · #164 `Never` in a pattern · #193 erroneous pattern covers nothing · #233 re-export list forms · #234 4024 `export * as` · #235 re-export adds to the interface only · #257 no ADL for anonymous struct/union · #266 dependency externs keyed under mounts · #275 lock codes 6021/6022/6023/6026.

Notable "thin" that behave like missing for a program's own types: #52 user `op_subtract`/`op_multiply`/`op_divide`/`op_remainder` (only std Decimal exercises them), #53 user `op_negate` (no runtime test).
