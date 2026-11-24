---
description: P6 language rules, post-P21 baseline and observable changes in calls, numeric literals, ranges, modules, fields and lifetimes. Read before approving or implementing familiar forms.
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-11-23
last_updated: 2026-11-24
tags: [proposal, language, patterns, annotations, stdlib, literals, lifetimes]
---

# Proposal: familiar forms

Changes taken from forms that people and agents write from other languages and that Istalang refuses or reads otherwise today (`docs/review/guessed-forms.md`, and the traps of the 2026-11-18 spec audit; those still open are in `docs/review/spec-audit-2026-11-18.md`). The numbered decisions are linked below. The [independent post-P21 review](../work/familiar-forms/post-p21-review.md) records the findings and their dispositions under the consistency and least-surprise priorities. The behaviour table uses the integrated P21 compiler at `b0b5024d0` as its baseline. Rules 1 and 10 moved to proposal 19 (narrowing) and Rule 12 to proposal 20 (trailing lambdas) on 2026-11-20; their numbers stay, so references hold. Section numbers refer to the spec (`docs/spec/`).

```ista
import Decimal from 'decimal'

struct Order { urgent: Bool }
fn urgent(xs: Array<Order>) -> Bool: xs.any(fn(o): o.urgent)   # calls some; ista fmt writes some
fn scale(f: Float) -> Float: f * 2
const half: Float = 1                          # 1.0
const price: Decimal = 12.50                   # exact
fn trimmed(s: String) -> String: s.trim()      # no import
fn first(xs: Array<Int>) -> Int?: xs.at(0)? + 1 # ? on an optional
fn last(xs: Array<Int>) -> Int: xs[-1]         # counts from the end
ista fn schedule(job: ista async fn() -> Unit, cleanup: fn() -> Unit):
    const hold = holder()
    hold start(job)                             # keep the future until this block ends
    hold onExit cleanup()                       # run on normal exit or disposal
```

## Rules

### 1. Moved: `is not` and narrowing

Proposal 19 (narrowing) carries it: `x is not P`, a name read with the type a test leaves it, and what a test teaches after an early exit.

### 2. Two function annotations: `@AliasFor` and `@Warn`

The annotations are ordinary prelude structs placed on function declarations in any module (§5.5). `@Warn` and the std additions below are implemented. `@AliasFor` follows in the aliases phase.

- **`@AliasFor{"name"}`** declares a function that is another name for a function of its module, its target:
  - **The declaration** is a header with no body: `@AliasFor{"some"} M fn any<T, M in Mark>(self: Array<T>, test: Fn<(T,), Bool, M>) -> Bool`.
  - **Its signature** must be one of the target's overloads exactly, or it is a compile error: the receiver and parameter types, passing modes, result, marks and generic constraints agree (type parameter names may be consistently renamed). Parameter labels may differ. An alias writes no defaults and takes its target's: calling it calls the target, so a default of its own would be written and never used. The header is written so the alias belongs to one receiver type (`contains` is `includes` on an `Array` and `has` on a `Map`), and the check keeps it from drifting from its target.
  - **Calling it** calls that overload with the same witnesses, value and messages. Calling an alias of a `@Warn` target or taking it as a value emits the target’s warning once.
  - **Naming it** as a value names the target.
  - **Overloads:** aliases of one name overload each other as functions do (§6.3).
  - **The formatter rewrites each use to the target's name**, `xs.any(f)` to `xs.some(f)`, so formatted code keeps one spelling. That needs the checked program, which knows what a name calls, and the formatter formats a tree and imports no checker. So `ista fmt` and the language server's formatting check the module and hand the formatter the renames as data; the formatter given a tree alone leaves names as written. On a syntactically valid module with checking errors, only resolved uses are eligible. The formatter already refuses a tree with syntax errors. Translate written argument labels by their bound parameter positions, preserving order and evaluation. For an alias with `predicate` targeting `test`, `xs.any(predicate: f)` becomes `xs.some(test: f)` only if the entire edited call resolves to the same target overload with the same argument bindings. A local shadow, an import alias or a competing overload can therefore keep the use as written.
  - **The language server** shows a use with a hint naming the target and offers the same rewrite as a quick fix. Hover and go-to-definition reach the target. Completion offers an alias only once its prefix is typed.
- **`@Warn{"message"}`** marks a function whose every call, and every use as a value, is a warning carrying the message (5915). `ista check` reports it and the language server shows it, as every checker diagnostic is. The function itself is ordinary: calling it does what its body does.
- **The std aliases**, from the names agents reached for (`docs/review/guessed-forms.md`), each with the language it comes from:

| Type | Alias | Target | From |
| --- | --- | --- | --- |
| `Array<T>` | `any(f)` | `some(f)` | Python, Kotlin, Rust, Swift |
| `Array<T>` | `all(f)` | `every(f)` | Python, Kotlin, Rust |
| `Array<T>`, `String` | `contains(x)` | `includes(x)` | Kotlin, Java, Swift, Rust |
| `Map<K, V>` | `contains(k)`, `containsKey(k)` | `has(k)` | Kotlin, Java, Swift |
| `Map<K, V>`, `WeakMap<K, V>` | `includes(k)` | `has(k)` | the prelude's own: the name `in` calls (§10.2) |
| `futures` | `some(fs)` | `any(fs)` | corresponding array spelling |
| `futures` | `every(fs)` | `all(fs)` | corresponding array spelling |

  `Map.includes` stays the function `in` calls, now an alias of `has` instead of a function calling it, and `WeakMap.includes` alike. Because `in` calls it, the formatter leaves `in` as written; only a written call `m.includes(k)` is rewritten. On arrays, `any/all` are predicate aliases for `some/every`. In `futures`, `some/every` are aliases for the asynchronous combinators `any/all`. The formatter uses each domain’s canonical spelling when the rewrite preserves bindings.
- **Std additions and warnings:**
  - **`unique()`** on an `Array<T>`: the items in their first order, each kept once by `==` (§10.2).
  - **`set(k, v)`** on a `Map<K, V>`, taking the map by reference as `push` does: it stores `v` at `k`. It carries `@Warn{"write m[k] = v"}`, since `m[k] = v` is the one way to write an entry. It is no alias: the function `m[k] = v` calls, `op_setIndex` (Rule 19), isn't meant to be named, and an alias would have the formatter write `m.op_setIndex(k, v)`.
  - **`slice(start, end)`** on an `Array<T>` and a `String` stays, now the same as `a[start..end]` (Rule 7), and carries `@Warn{"write xs[a..b]"}`, as `set` does: `xs[a..b]` is syntax, no function to name.

### 3. Numbers built in context

Implemented in §3.4 and §4.3.

- An integer expression whose static type fixes one integer can supply that number wherever a Float or Decimal is expected. A literal, a constant alias, a parameter typed `2`, and a call returning `2` follow one rule. Evaluate the expression once, preserving effects, panics and exits. Build the known number in the destination representation. A general `Int` requires an explicit conversion. An integer that changes value when rounded to Float is an error, including overflow.
- A fractional **constant** retains the digits of its source until a use supplies the numeric context. This applies to a signed fractional literal and an inferred `const` initialized by one or by another such constant, including an imported constant. `1e3`, `1_2.5e-1` and `12.50` use §3.1’s existing grammar. In a Decimal context the exact decimals are 1000, 1.25 and 12.5. Otherwise the default is the nearest Float (including the sign of `-0.0`). A Float annotation, an inferred mutable binding, an inferred function result or storage in an inferred tuple or collection materializes the value. Copying or matching that Float cannot recover its source digits. Editor information for an exact constant shows its exact value and its default Float type.
- Fractional literals are expressions and value patterns. Written types in §4.3 continue to admit integer, string and boolean literals. A parameter, return annotation, union member or type difference cannot name `0.1` as a type. A Float received at a boundary has the ordinary Float codec. A Decimal retains its existing text codec.
- The same construction applies to an expected item, field, argument or result, an overload’s operand, and both orders of equality. In `price == 1.5`, `1.5 != price`, `price < 1.5` and `case 1.5:` on a Decimal, the fractional operand is the exact Decimal. A typed Float subject instead compares with the rounded Float. A pattern binding has the subject’s representation: `case 2 as y:` on Float binds a Float. A guard comparing against a named constant follows the same rule. A general Float still needs a catch-all for exhaustiveness (§11.4).
- Preserve the default base when available: an integer chooses Int, a fractional constant chooses Float. This holds for overloads and for unions. Thus `Float | Decimal` takes `1.5` as Float. Against that union, `x == 1.5` and `case 1.5:` select the Float member, just as comparison with `const needle: Float | Decimal = 1.5` would. Match the Decimal member first to compare in Decimal. An integer offered only Float and Decimal has two non-default constructions and requires the author to choose. Existing specificity among literal and other same-base overloads still applies (§6.3). A failed candidate consumes no evaluation or checker state.
- For an unannotated join, consider all producers together before materializing the pending numeric constants (§4.2). A materialized Decimal or Float supplies the destination if all producers can be built there. With only numeric constants use Float if any is fractional, otherwise Int. `[1, 2.5, price]` and every permutation are `Array<Decimal>` for `price: Decimal`; `if empty: 0 else: price` is Decimal. A materialized Float and Decimal still have no join. Expected types reach the leaves of fresh aggregate literals, so `[[1], [2.5]]` works without converting an already-built `Array<Int>`. Parentheses preserve the expression; storing an intermediate result can fix its type.
- Decimal construction either produces the exact canonical value or gives a compile-time representability error at the use. Preflight the canonical coefficient and scale against the implementation’s documented supported sizes before expanding the exponent. A huge exponent alone must not force expansion just to scan the literal or use it as Float. Never substitute infinity, zero or a rounded Decimal for a failed exact construction.

### 4. Declared types and primitives have home modules

- **The rule.** A nominal declaration has one home module, and primitive names also have homes. A shape or union still has no declaring module (§13.1). A primitive declaration denotes its existing primitive type in the algebra: `String` in `strings`, `Int` and `Float` in `math`, as `Time` is in `time`; `Bool`, `None`, `Unit` and `Never` stay in the prelude. A primitive's declaration is an `extern struct` without fields (§19.1), as `Array`'s is; what makes it a primitive (its literals, its built-in operators, always sendable, §4.1) is unchanged.
- **A primitive's functions live in its home,** as `Duration`’s arithmetic lives in `time`. `String`’s (`length`, `at`, `includes`, `toString`, its operators) move from the prelude into `strings`, `Int`'s and `Float`'s into `math`. So the next `String` function has one place to go, and trait matching, which looks for a type's functions in its home and the trait's module (§8.2), finds them with no exception for the prelude: `trait Sized { fn length(self: Self) -> Int }` is met by `String` through `strings`' `length`. The prelude’s dependency on `strings` and `strings`’ use of prelude names form a cycle, as §13.1 allows.
- **Re-exports.** Implemented in §13.1. An import enters local scope. A module re-exports with `export`, written as an import is, its names on the line or in parentheses (§2.1):
  - `export a, b from 'path'` exports those exports of `path` under their own names, `export a as b from 'path'` under another;
  - `export * from 'path'` exports every export of `path`.
  - A re-exported name is the declaration it names, so two ways to it are one (§13.1), and its home stays its module: argument-dependent lookup still searches `strings` for a `String`. Distinct function declarations of the same name join one overload set under §6.3, including a module’s own functions. Two paths to one declaration contribute it once. A signature clash or a conflicting non-function declaration is a compile error, and a `_` name is never one to re-export.
  - **It imports nothing:** `export X from 'p'` doesn't make `X` usable in the module writing it, as in JavaScript; a module using `X` imports it as well.
  - `export` is a contextual word (§2.2), a keyword only at a statement's start before a name, `*` or `(`.
- Standard imports and re-exports resolve within the configured stdlib. A project may contain its own `math.ista` without affecting the prelude. In project code, a bare import of `math` is ambiguous in that case and `./math` selects the local file.
- **The prelude re-exports the primitives:** `export String from 'strings'` and `export Int, Float from 'math'`, so every module still knows the names through ordinary exports. The prelude also re-exports moved, previously public primitive function names from their new homes. For example, the String overload of `length` joins its existing Array overload. This preserves first-class uses as well as direct calls.
- **Argument-dependent lookup does the rest** (§13.1): a call finds the functions of the modules declaring its arguments' types, so `s.trim()`, `trim(s)`, `x.abs()` and `sqrt(x)` find `strings`' and `math`'s functions with no import, as `a + b` on two `Duration`s finds `time`'s operator. A bare function value resolves through names already in scope. `xs.map(length)` still works for `Array<String>` through the re-export. Taking bare `trim` as a value needs its ordinary import, as it does today.
- **String method calls.** Migrate `strings.format(template: t, values: parts)` to `strings.format(t, ...parts)` or `t.format(...parts)`. For `strings.graphemes(s: text)` and `strings.utf16Length(s: text)`, pass `text` as the first positional argument or write `text.graphemes()` and `text.utf16Length()`. As for every method, supplying the receiver as `self:` gives error 5118 (§6.1).
- **A clash is reported at the declaration.** A function declared beside one its argument types' home modules provide, clashing with it by §6.3's rule, is error 5105 at the declaration, as a clash with the prelude is (§13.1): a local `fn trim(self: String)` beside `strings`'. Today a clash found only by argument-dependent lookup gives 5003 at ambiguous calls (a local `add(Duration, Duration)` beside `time`'s).
- `testing`'s `Instance` inspection keeps its import: `testing` doesn't declare `Instance`, so lookup doesn't reach it, by the same rule.

### 5. A line starting with an operator: shown by the formatter, joined only when indented

Implemented with Rules 14, 21 and 23. The current rules are in §2.1, §2.3 and §3.1. The behaviour table retains its post-P21 comparison point.

- **§2.1's rule stays, and takes `/`:** in brackets, a line starting with `-`, `*`, `**`, `&`, `..`, `..=` or `/` glued to its operand (`-2`, `/a+/`) starts an item, and one followed by a space (`- 2`, `/ count`) continues the item before it. `[1 ⏎ -2 ⏎ -3]` is three items, and `[/a+/ ⏎ /b+/]` two regexes (Rule 23).
- **A continuing line is indented deeper** than the line its item starts on. A spaced `- 2` line at the same indentation is a compile error, since it can start no item either: never a silent join. `x = (a ⏎     - b)`, indented as people write it, is `a - b`.
- **The formatter writes a `,`** at the end of a line whose next line starts with a glued `-`, `*`, `**`, `&`, `..` or `..=`, or a `/` (Rule 23), and only there, though a list broken over lines otherwise drops its commas (§2.1): `[1, ⏎ -2]`, `(a, ⏎ -b)`. Formatted code then shows every such split, so `(a, ⏎ -b)` reads as the tuple it is.
- Outside brackets nothing continues past a line break but an indented value (§3.2), as today. Its `- item` lines are untouched: there a line's leading `- ` is the item marker, after a `key:` that opens the listing, and `- -1` stays the item −1.

### 6. `%` as most languages; no `//`

Implemented. See §10.2 for both quotient/remainder laws and §19.2 for the module functions. The behaviour table retains the post-P21 baseline.

- **`a % b` truncates,** taking the dividend's sign, as C, Java, JavaScript, Go, Rust, Kotlin and Swift: `-7 % 3 == -1`.
- **`//` goes.** With truncating `%`, pairing it with the old floor quotient would break `a == q * b + r` for negative operands. Name the two quotient conventions explicitly. Diagnostic 2073 reports `div(a, b)` and `floorDiv(a, b)` for `//`, or assignment of their result for `//=`. Argument-dependent lookup resolves these calls in the operands’ home modules. `//` stays one token, scanned before a regex slash (Rule 23). Primitive `/` retains IEEE Float division, and Decimal division retains Rule 8’s precision and zero panic.
- **Integer division is two pairs of functions,** each pair `(q, r)` keeping `a == q * b + r`:
  - `math.div(a, b)` truncates, pairing with `%` (C's `/` on integers);
  - `math.floorDiv(a, b)` floors, pairing with `math.mod(a, b)`, the floored modulo (Python's `//` and `%`, Java's `floorDiv` and `floorMod`), for cyclic indexes: `math.mod(-1, 7) == 6`.
- `FloorDivisible` becomes `Remaindering`, requiring `op_remainder` alone (Rule 19). By zero, all four (`%`, `math.div`, `math.floorDiv`, `math.mod`) panic (§12). `Decimal` follows `Int`, its quotient and remainder functions declared in `decimal` (including `floorDiv`).

### 7. Slices clamp, and a negative position counts from the end

Implemented in §10.2 and §19.3. The behavior table retains its pre-P6 baseline.

- `a[r]` with a range cuts the range to the bounds, as Python does: `xs[1..100]` is every item from position 1, and a range ending before it starts gives `[]`. `a[r] = ys` splices the clamped span. Strings alike.
- **A negative bound counts from the end,** as in Python: `xs[-3..]` is the last three items, `xs[..-1]` all but the last. A bound still before the start after counting clamps to it.
- **A single index counts from the end too:** `xs[-1]` is the last item, read or assigned, as `xs.at(-1)` already counts. Past either end it panics (§19.3), as today. Every form giving a position counts a negative one way.
- `a.slice(start, end)` stays for code written from JavaScript, now the same as `a[start..end]`, under `@Warn{"write xs[a..b]"}` (Rule 2).
- **An inclusive endpoint survives in the Range value.** The public `end: RangeEnd` replaces `end: Int?`. The prelude enum has `Open`, `Exclusive(value: Int)` and `Inclusive(value: Int)`. The stored `start: Int?` and `step: Int` keep their meanings. Its derived JSON uses §17.4’s enum tag, for example `"end":{"_type":"Inclusive","value":-1}`. Both range forms with constant operands can initialize a module constant. `0..=-1` stores an inclusive `-1`; `0..0` stores an exclusive `0`. On a nonempty array the first selects through the last item and the second selects nothing. Both rules apply through a variable, a call, or a round trip. Resolve a written negative bound relative to sequence length before applying inclusivity and clamping. An omitted stop in a backward slice still means before the first item; an explicit `-1` names the last. Equal sampled sequences need not be equal ranges (for example `0..=2` and `0..3`).
- A stepped slice clamps too; assigning one still needs exactly as many items as it selects.

**Migration.** Version 7 of the Definition envelope covers the changed Range/native contract. It also rejects v6 programs without ranges. Existing suspended instances need the compatible runtime for their pinned Definition; a rebuild and redeploy starts a new instance. Old range JSON can migrate a finite `end` to `Exclusive(value)` and null to `Open`. The stored half-open bound cannot recover the original inclusive spelling. The derived decoder expects the endpoint variant.

### 8. Rounding half away from zero by default

Implemented in §19.2. The behavior table retains its pre-P6 baseline.

- The default `Rounding` mode of `round` (`math` and `decimal`), `toFixed` and `decimal.divide` becomes `HalfAwayFromZero`, as C, C++, Rust, Swift and Go round: `round(2.5) == 3.0`, `round(-2.5) == -3.0`.
- `Decimal`'s `/` still rounds its 34th significant digit half to even, as IEEE 754's decimal128 does: that is its precision, not a rounding a caller chooses.

### 9. An open-ended range iterates

Implemented in §8.4 and §19.3. The behavior table retains its pre-P6 baseline.

- `for i in 3..:` counts up without end, and `10.. by -1` down; `break` or `return` ends the loop. A zero step still panics on use. A range without a start still panics when iterated: it has no first item.
- `[for i in 0..: …]` never ends, as any comprehension over an endless iterable.

### 10. Moved: variant facts

Proposal 19 (narrowing) carries it.

### 11. `?` on optionals

Implemented in §12. The behavior table retains its pre-P6 baseline.

- `x?` on a value whose type holds `None` gives the value without `None`, or returns `none` from the enclosing function, whose result type must hold `None`. `?` on a `Result` is unchanged (§12).
- Follow §10.4’s presence test for a boxed `any(Sendable)`: a boxed `none` propagates, and a present value (even a boxed Result) continues in its present representation. An explicitly mixed `Result<T,E> | None` is a compile error under `?`: take it apart with `match`. A `Result`'s `?` in a function returning an optional, or an optional's in one returning a `Result`, requires an explicit conversion. The two `match` examples in [§12](../spec/12-errors-and-panics/00-errors-and-panics.md) turn `none` into `Err("missing")` and an `Err` into `none`.
- `x?` on a value whose type holds neither `None` nor a `Result` is a compile error, as `??` on a non-optional is (5406). Proposal 19 makes the three of them warnings.
- Ordinary returns and the tail infer the function’s result before its early exits are checked. `fn pass(x: Int?) -> Int?: x?` accepts the absent exit. Without the annotation, its inferred `Int` result rejects it.
- `x?.b` stays an optional chain (§10.4), `?.` being one token: propagating, then reading, is `(x?).b`.

### 12. Moved: deferred calls and their block form

Proposal 20 (trailing lambdas) carries it: `g expr` deferring every call and captured as a lambda, the block form `g { … }`, and its parameters. `defer`'s removal for `onExit` is Rule 18's.

### 13. Enum values in constants

Implemented in §5.1 for module constants and annotation fields.

- A top-level `const` and an annotation argument may hold an enum value (§5.1): a variant without fields, or a variant's call whose arguments compile time computes, its defaults computed at compile time as a struct literal's are. `const links = ["/lib/x": Source.Git(url: "u", ref: "v1")]` checks.

### 14. Raw triple-quoted text

- In expression position `"""…"""` gives a String. In §2.3’s documentation position it supplies documentation. Both preserve backslashes and dollar signs literally, end at the first closing triple quote, and follow the existing multiline indentation rule. In `"""C:\tmp"""` the backslash and the letter t survive. Use an ordinary quoted string or template for escapes or interpolation.
- The formatter preserves the raw delimiter. A body containing only a docstring still gives Unit. A String-returning body can use a template or an explicit return of raw text.

### 15. A pattern never binds over a constant

- Under §11.3, a bare name in a `case` or `is` pattern, at any depth, that names a top-level constant visible there (its module's, an imported one, the prelude's) is a compile error: `case limit:` reads as a comparison in Rust, Swift and C#, and as a binding here. One distinct visible constant gives 4025 even if two imports reach it. A spelling that ordinary lookup finds ambiguous gives 4022 if any candidate is a module constant. Qualify the intended constant to compare, use a guard such as `case n if n == limit:` for an unambiguous one, or bind a fresh name.
- Locals, parameters and functions aren't constants: a pattern binding over one stays a nested scope's shadowing (§7.1), as in Rust, Python and Scala. A field's shorthand (`Config{limit}`), a name after `as`, and the parameter, `for` and declaration patterns only bind. A qualified name still compares (`case limits.max:`).

### 16. Decoding JSON fills defaults

Implemented in §17.4 and §5.2.

- A field missing from an inbound object takes its default (§5.2), computed as a struct literal leaving the field out computes it: in declaration order, each seeing the fields before it. A variant’s fields follow the same rule. Decode supplied fields first, as a literal evaluates supplied arguments before running omitted defaults. For a type with a derived decoder, a missing field with no default is `none` if its type admits `None`, and fails otherwise. `Int | None` already *is* `Int?`. The field rule does not give every union a JSON codec (§17.4).
- So a field `retries: Int? = 3` reads `3` when missing and `none` from `null`.
- A `@JsonSkip` field reads back as its default, and as its type's `default()` only without one; a skipped field needs one of the two.

### 17. `_` fields are private to their module

Implemented in §5.2.

- A field whose name starts with `_`, a struct's, a shared struct's or a variant's, can be named only in the module declaring its type (§13.1), and in a test module importing it, as a `_` top-level name can: `s._x`, `s->_x`, `T{_x: …}`, a pattern naming it, `&s._x`. Elsewhere naming it is a compile error.
- **A key is a name too.** A written key starting with `_` names the field it keys. Where the expected type is a union, the literal needs one accessible key or ordinary-text interpretation among the arms that accept it. A direct access selects the receiver’s declaration. Examples include `s["_x"]`, and a `"_x"` literal of type `keyof(S)`. Member syntax never reaches a `_` key through a keyed `index` (§10.2): `x._k` there is a compile error wherever it is written, since the `index`'s module is not the field's.
- Outside its module, a literal of the type can omit the private field when it has a default, or copy it by spreading an existing value. A required private field without a spread prevents construction by name there. Existing positional forms, such as `Secret{2}` or `Choice.Some(2)`, can still supply it. `Secret{_n}` is a named shorthand and `Choice.Some(_n: 2)` uses a label, so each requires access. Decoding (Rule 16) and a field loop's places (§11.2) still reach it, as privacy is of names: an invariant isn't guaranteed by it.
- **Privacy is of names, not of data.** A value is copied whole (§7.2): `==`, persistence, JSON, spreads (`T{...s}`), field loops, `keyof` and mapped types reach every field, as they do today. A field loop outside the module reads `_x` as a key like any other; it never names it.
- **Anonymous shapes have no owner.** A shape’s underscore keys are nameable, including after copying an eligible nominal value into an equal shape (§5.2). Mapped shapes follow the same rule. Privacy applies when the written name selects a nominal declaration; `_ = e` discards under Rule 18.

### 18. Explicit lifetimes

Implemented. §16 defines static must-use, discards, early release and cleanup.

Every value holding a disposable, a future included, has an owner the code names: it is consumed (`await`, `match`, `?`), returned, stored, kept in a variable (read or not: nothing reports an unread one), kept by a holder, or dropped. Nothing owns it implicitly. Leaving such a value unused is a compile error, at any depth (error 5025, as the checker does today: a struct, tuple, array or optional holding a future is must-use; §16's list says it).

- **A variable owns its value until its block ends** (§7.1), as every block-scoped language reads it. A longer lifetime is a variable declared where that lifetime ends.
- **`_ = e` discards,** as in Rust, Go, Swift, C# and Kotlin. On a value holding a disposable it is a compile error naming the choices: `await` it, keep it, or `drop` it. A JavaScript or C# reader takes `_ = start()` for fire-and-forget and a Rust reader for a cancel; neither is written by accident. `_ = r` ignores a `Result` holding no disposable. `_` never holds, wherever it stands as a target: in a destructuring, `const (f, _) = pair` discards the second, an error if it holds a disposable (§4.5, §16's "`_` included" go).
  - **Static evidence.** A plain closure, unconstrained type parameter or holder with opaque contents can be discarded. Runtime release still affects its actual captures and can cancel a last-held future. `drop x` can release an owned variable whose type may reach a disposable, including a non-inert closure.
  - **Only there is it an error:** `_ =` and a destructuring take a fresh result nothing else owns. A lambda's parameter `fn(_)`, a loop's `for _ in futures` and a catch-all `case _` ignore a value something else owns (the caller, the array, the matched value), and stay as they are.
- **`holder()`** gives a `Holder<M>`, a shared struct that keeps what it is given for as long as it lives: `const hold = holder()` at a function's top keeps until the function ends, inside a block until the block ends. It is called as a function (Rule 24), `M fn op_call<T, M in Mark>(self: Holder<M>, make: Fn<(), T, M>)`, so `hold e` is a deferred call (§6.5): it calls `make` at once and keeps its value, of any type (a closure capturing it, in an `Array<Fn<(), Unit, M>>`, so no `any` type is needed), and gives `Unit`. Releasing the last reference to the holder releases its contents. Disposables losing their last holder together follow §16’s reverse **creation** order, which may differ from the order they were added.
  - **Marks come from the holder's uses; cycles need nothing new.** `Holder<M>` is generic over the mark of what it keeps, as `Deferred<M>` is. `holder()` fixes no `M`: the holder's uses decide it (proposal 21), and a holder fixed as simple, given an ista future, is error 5616. It limits what the holder takes, not where the holder goes: a function value is simple data whatever it captures (§9.1), so simple code can pass a `Holder<"ista">` along and release it, as it can any closure keeping an ista value. That is intended: it can't call what it holds, and only running ista code is ista's (§9.1). Each kept value sits in a plain function value, which §16 takes to hold anything, so a holder that may come to keep itself (a kept call given the holder, a closure capturing it, a cell, a `Shared` or an inbox written with it later) is the cycle error 5720 or 5721.
  - **Its mark is decided by use,** in ista code too: `holder()` takes no type argument, and the uses in its scope decide its mark, the least every use allows, so `hold start(job)` makes it ista. Proposal 21 (type algebra, `docs/work/done/type-algebra/`) delivers this, deciding any type argument a local's declaration didn't fix by its uses, and is already implemented (§7.1).
  - **Existing implementation.** The std’s `lifetimes` module declares `op_call` for `Holder`. See `src/stdlib/lifetimes/` and `test/corpus/holders/invalid-holder-cycles.ista`.
- **`onExit e`** returns a disposable that runs `e` when it is released: `hold onExit log(x)` logs when the holder goes. It is called as a deferred call (§6.5), so what is computed now and what then is §6.5's; proposal 20 defers all of it, reading variables when it runs, and adds the block form `hold onExit { … }`. It can't await, as disposal can't (§16), and runs on a normal end and on disposal at an `await`; a panic runs nothing (§12).
  - **Its call gives `Unit`,** as `defer`'s does: a cleanup that can fail says what happens to the failure, as a function whose body writes `_ = close(file)`, or `hold onExit { _ = close(file) }` under proposal 20.
- **`start e`** calls an async function at once and returns its future: `hold start(job)` keeps the future of the concurrently running `job` until the holder is released, and proposal 20 adds the block form `hold start { await a() ⏎ await b() }`. It is owned by its holder, as a Rust future is by its owner and Java's `StructuredTaskScope` cancels on close; Kotlin's `coroutineScope`, Trio's nursery and Swift's `TaskGroup` wait instead, and Swift's `Task {}` runs on unowned.
- **`holder`, `onExit` and `start` live in `lifetimes`,** with `Holder` and `Deferred`, and the prelude re-exports them with `export … from` (Rule 4), so no module imports them. Existing modules that declare their own type named `Holder` must rename it because the prelude now supplies that name (4008, §13.1).
- **Releasing the last holder cancels** a pending future. Another variable holding that future keeps it alive. To run work independently of the calling instance, `spawn` starts work in an instance of its own (§17.1).
- **Escaping holders.** A nested function or lambda calling an outer `hold` keeps through the shared cell it captured (§6.4); if it escapes, the cell keeps the values alive, which is holding as §16 defines it.
- **`drop x`** takes an owned variable whose value may reach a disposable, and releases it then: what it held is disposed if the variable was its last holder (§16), as a disposed value is never observable. `drop e` on an expression goes: `_ = e` ignores a `Result`, and starting something only to cancel it has no use.
- **What goes:** `hold let`, `hold const`, `hold(name)`, `hold _ = e`, `_ = e` keeping a value, `drop e`, `defer`, and block labels, which existed for `hold(name)`: a label is a loop's again (§11.1).

### 19. Operator functions are `op_` names

- **The rule.** A function an operator's symbol calls is named `op_` and its name today, as C# compiles its operators to `op_Addition`: `op_add`, `op_subtract`, `op_multiply`, `op_divide`, `op_remainder`, `op_negate`, `op_power`, `op_bitAnd`, `op_bitOr`, `op_bitXor`, `op_bitNot`, `op_shiftLeft`, `op_shiftRight`, `op_compare`, `op_index` and `op_setIndex` (§10.2). The naming exception also admits `op_call`, whose call behavior comes with Rule 24. Their traits require those names (`Addable` requires `op_add`); conformance stays structural, and a type's module declares `fn op_add(a: Money, b: Money)`.
- **So common names are free.** A user's `fn add(x: Int, y: Int)` or `fn compare(a: Int, b: Int)` is an ordinary function, clashing with nothing, and `+` stays the prelude's. Rule 19 removes the pre-P6 5105 declaration conflict and 5003 ambiguity at `+`.
- **The `_` breaks camelCase on purpose:** it marks a function the syntax calls, as C#'s `op_` and Python's `__add__` do. Explicit `op_add(a, b)` uses ordinary overload resolution. A declaration taking `self` also supports method syntax, `a.op_add(b)` (§6.2).
- **Functions a word or the runtime calls keep their names,** as code calls them by name too: `includes`, `iterate`, `from`, `toString`, `onAwait`, `dispose`.

### 20. Constants, widening and decided branches

Implemented in §4.3, with branch and pattern reachability following §§11.1–3.

- An inferred `const` initialized with a String, Int or Bool literal keeps its singleton type. `const status = "draft"` can be returned as `"draft" | "sent"`. An annotation fixes the declared type, so `const n: Int = 5` is an Int. A fractional constant follows Rule 3.
- Apply §4.3’s existing widening by variance at an unannotated mutable binding, an inferred collection item, an inferred generic argument, and when multiple results agree. A fresh inferred tuple of numeric values and an inferred function or lambda result materialize fractional constants as Float unless an expected type selects Decimal. An explicitly requested singleton or constrained expected type is preserved.
- **Decided branches (§§11.1–3).** A type-decided comparison still warns (5421), and its operands retain their evaluation order and effects. The checker skips the body of an `if` branch it rules out. For a `match` pattern the subject’s type rules out, it skips that case’s guard and body (5422). A skipped arm never executes. Changing a singleton constant can make an arm live and expose a type error in it.

### 21. Escapes

- A String's escapes (§3.1), in ordinary quotes and templates, gain `\r`, `\0` and `\xNN` (two hex digits, a code point below 256), as Python, JavaScript and C have them.
- **`\0` followed by a digit is a compile error:** C and Python read `"\012"` as an octal escape, a newline, where it would silently be NUL then `"12"`.
- An unknown escape stays a compile error. A raw triple-quoted string preserves it (Rule 14). A regular expression takes its own literal (Rule 23).

### 22. `none` prints as `none`

Under §3.1 and §8.4, `none.toString()` is `"none"`, following its Istalang source spelling as `true` and `false` do, so a `T?` is `Stringable` when `T` is: `${x}` with `x: Int?` gives the number or the text `none`, where the baseline reported 5060. This changes a type as well as its printed value. Once `None` meets `Stringable`, P21’s inclusion rule collapses `any(Stringable) | None` to `any(Stringable)`. Optional operations must still recognize a boxed `none` (§10.4).

### 23. Regular expression literals

- **`/pattern/flags`** is a `Regex` (§19.2), as in JavaScript: sugar for `Regex{"(?flags)pattern"}` on the existing `regex` module, nothing new beneath it. `/\d+/` is `Regex{"\\d+"}`, `/^ab/i` is `Regex{"(?i)^ab"}`.
- **The pattern is raw:** its text between the slashes goes to the engine unescaped. `\/` is read as a `/`, and a `/` inside `[…]` doesn't end the literal, as in JavaScript: `/[/]/` matches a slash. A backslash pairs with the character after it, as in JavaScript, so in `/a\\/` the backslash is escaped and the `/` ends the literal. It stays on one line and can't be empty.
- **Checked at compile time:** an invalid pattern is a compile error, where `Regex{…}` panics where it is used.
- **Flags:** each of `i`, `m` and `s` may be supplied once, in any order. The literal constructs its effective prefix in `ims` order, so `/x/si` and `/x/is` equal `Regex{"(?is)x"}`. The formatter preserves the written flag order. `g` is a compile error naming `findAll` and `replaceAll`, since a `Regex` keeps no position and a method chooses one match or all; `y`, `u`, `d` and `v` are compile errors too.
- **Where it starts:** a `/` where an expression can start (for example after `return`, `if`, an infix operator, an opening delimiter, or at the start of a template interpolation) opens a regex; after an operand it divides. §8.1 specifies the tie when `>` could end a type application or introduce a comparison before the slash. `//` is one token, never an empty regex (Rule 6). In brackets, a line starting with a glued `/` opens a regex item, and one starting with `/ ` continues the item before it, indented deeper (Rule 5).
- `Regex`'s home is `regex` (Rule 4), and `regex` is loaded in every program, as `time`, whose types every duration literal has, `json` and `lifetimes` are: a literal needs no import, and its methods are found through its home.
- The methods stay the regex's, receiving the text: `/\d+/.replaceAll(s, "#")`, `/x/.test(s)`; JavaScript's `s.replace(/x/, y)` is a type error, `replace` on a `String` taking a `String`.

### 24. A struct called as a function

Implemented. See §6.2 for the callable-struct contract.

- **`x(args)`** on a value whose type is a struct or shared struct, not a function type, calls `op_call(x, args)`, found beside the type as an operator's function is (§13.1), as Python's `__call__`, C++'s `operator()` and Kotlin's `operator fun invoke` do. So a call can be generic, overloaded, or take named arguments and defaults, which a function value can't (§6.4).
- An anonymous struct can call a visible overload or one found through another argument (§13.1). Copying into a shape erases the nominal home. A struct bound on a generic, an opaque mapped struct, or a struct guarantee in a meet or difference uses the same overload resolution.
- **A deferred call reaches it** (§6.5): `hold start(job)` gives `op_call`'s function-typed parameter the call, as a method's would.
- **It stays a struct, not a function type:** it fits no `fn(…)` parameter; `fn(x): hold(x)` wraps it. A field holding one is called as a function-typed field is (§6.4): `self.hold(e)` calls it, and is ambiguous beside a method `hold` taking `self`, as a function-typed field is. No trait names `op_call`, since its signature is any; generic code takes a function type.
- A type name stays a conversion: `Holder(x)` calls `Holder.from` (§8.4), as types are PascalCase and values camelCase (§2.2).

## What changes in behaviour

| Rule | Code | Today | Proposed |
| --- | --- | --- | --- |
| 2 | `xs.any(fn(x): x > 0)` | error 5214: `Array<Int>` has no field or method 'any' | calls `some`, with a hint; `ista fmt` writes `xs.some(…)` |
| 2 | `@AliasFor{"some"}` on a header whose signature isn't one of `some`'s | 2001 on the bodyless header, 4000 on the unknown annotation | a compile error naming the overloads |
| 2 | `@AliasFor{"slice"} fn sub(self: String, start: Int = 1, …)` | 2001 on the bodyless header, 4000 on the unknown annotation | a compile error: an alias takes its target's defaults |
| 2 | `xs.any(predicate: f)`, where the alias names its target’s `test` parameter `predicate` | no such array alias | format as `xs.some(test: f)` if the edited call has identical bindings |
| 2 | `futures.some(fs)`, `futures.every(fs)` | error 4009: the module exports neither alias | call `futures.any(fs)` and `futures.all(fs)` respectively; safe formatting uses the target names |
| 2 | `m.set("a", 1)` | error 5214 | stores the entry, with the warning "write m[k] = v" |
| 2 | `xs.unique()` | error 5214 | the items, each once |
| 2, 7 | `xs.slice(1, 3)` | the items at 1 and 2 | the same, with the warning "write xs[a..b]" |
| 3 | `fn g(x: Float) -> Float: x` then `g(2)` | error 5001: expected `Float`, found `Int` | `g(2.0)` |
| 3 | `fn f(x: 0.5): x` | 2001: expected a type | unchanged; use Float or Decimal as the parameter type |
| 3 | `g(two())` with `fn two() -> 2: 2` and `g(x: Float)` | error 5001 | evaluates `two()` once and supplies `2.0` |
| 3 | `let n = 2; g(n)` | error 5001 | unchanged: `g(Float(n))` |
| 3, 20 | `const rate = 2; g(rate)` | error 5001 | `g(2.0)`: the literal-typed constant supplies the number |
| 3 | `[1, 2.5]`, `if c: 1 else: 2.5` (no expected type) | errors 5301 (collection), 5005 (branches) | `Array<Float>`, `Float` |
| 3 | `const xs: Array<Float> = [1, 2.5]` | error 5001 | `[1.0, 2.5]` |
| 3 | `[[1], [2.5]]` | error 5301 | `Array<Array<Float>>` |
| 3 | `const x: Float \| Decimal = 1.5` | the `Float` member | unchanged: Float is the fractional default |
| 3 | `x == 1.5` and `case 1.5:` for `x: Float \| Decimal` | both match the Float value only | unchanged; the static destination chooses the same member as an explicitly typed constant |
| 3 | `const x: Float \| Decimal = 2` | error 5001 | two non-default destinations; ask for an explicit construction |
| 3 | `const d: Decimal = 12` | error 5001 | `Decimal(12)` |
| 3 | `const d: Decimal = 1_2.5e-1` | error 5001 | exact decimal `1.25` |
| 3 | `const d: Decimal = 12.50` | error 5001 | the decimal `12.50` |
| 3 | `if empty: 0 else: price` or `[1, 2.5, price]`, with Decimal price | 5005 for branches, 5301 for collection items | Decimal result or Decimal items in every ordering |
| 3 | `price == 1.5`, `1.5 != price`, or `case 1.5:` on Decimal | 5016 for equality, 5422 for the case | all compare in Decimal |
| 3 | `price + 1.5`, `price: Decimal` | error 5016 | adds the decimal `1.5` |
| 3, 20 | `const p = 12.50` then `const b: Decimal = p` | error 5001: a `Float` never becomes a `Decimal` | the decimal `12.50` |
| 3, 20 | `const p = 12.50` then `let q = p` | `q` is a `Float` | unchanged |
| 3, 20 | `p == q`, `const p = 0.1`, `const q = 0.1000000000000000055511151231257827` | `true` | equal when compared as their default Floats; distinct when built as Decimals |
| 3 | `case 2:` against a `Float` | warning 5422: no value reaches the case, so it never runs | matches `2.0` |
| 3 | `x == 1`, `x: Float` | warning 5421: always false, and the branch is dropped | compares with `1.0` |
| 3 | `const j: Json = 2` | the `Int` member | unchanged |
| 4 | `xs.map(length)`, `xs: Array<String>`, no import | checks | unchanged via the prelude’s re-export |
| 4 | `s.trim()`, `trim(s)` with no import | error 5214, 5103 | call `strings.trim`, found through `String`'s home |
| 4 | `export trim, split from 'strings'` | unrecognized top-level declaration (2013) | re-exports both |
| 4 | `export Time as Instant from 'time'`, then `Instant` used in that module | unrecognized top-level declaration (2013) | error: `Instant` isn't imported there |
| 4 | `size("abc")`, `size<T is Sized>`, `Sized` requiring `length` | `String` meets it through the prelude's `length` | unchanged, through `strings`' `length` |
| 5 | `ista fmt` on a list or tuple forced to stay multiline before a glued minus | line break alone separates items (short examples already compact to `[1, -2]` and `(a, -b)`) | `[1, ⏎ -2]`, `(a, ⏎ -b)`: the same items, shown |
| 5 | `[1 ⏎ - 2]`, `- 2` at the item's indentation | `[1 - 2]` | compile error |
| 5 | `(a ⏎     - b)` | `a - b` | unchanged |
| 6 | `-7 % 3` | `2` | `-1` |
| 6 | `-7 // 2` | `-4` | compile error suggesting `div(a,b)` and `floorDiv(a,b)` |
| 7 | `xs[1..100]` on 3 items | panics | `xs[1..3]` |
| 7 | `xs[-3..]` | panics | the last three items |
| 7 | `const r = 0..=-1`, then `xs[r]` on three items | empty, identical to `xs[0..0]` | all three items, also when sliced directly |
| 7, 13 | Module constants `const a = 0..5` and `const b = 0..=5` | first checks, second gives 5026 | both have constant Range values with distinct endpoint variants |
| 7 | `xs[-1]` | panics | the last item |
| 8 | `math.round(2.5)` | `2.0` | `3.0` |
| 9 | `for i in 3..:` | panics: "Iterating needs a range with both ends" | counts up until `break` |
| 11 | `xs.at(0)?` in a function returning `Int?` | error 5403: `?` takes a `Result` | the item, or returns `none` |
| 11 | `x?` with `x: any(Sendable)` in a compatible function | error 5403 | a boxed none exits, a present value continues |
| 11 | `x?` or `x ?? false` for `x: any(Sendable) - Int` in a compatible function | errors 5403 and 5406 respectively | both recognize boxed absence and preserve the present value’s exclusions |
| 11 | `n?`, `n: Int` | error 5403: `?` takes a `Result` | error: `?` on a non-optional, as `n ?? 0` is |
| 18 | `_ = defer log(x)` | runs at the block's end | error: no `defer`; `hold onExit log(x)`, with `hold` where the run should end |
| 18 | `_ = work()` for an async `work` | holds the future until the block ends | compile error naming `await`, keeping, `drop` |
| 18 | `const (f, _) = pair`, its second a future | holds it until the block ends | compile error, as `_ =` |
| 18 | `for _ in futures: …` | holds each until the iteration ends | ignores each: the array owns them |
| 18, 24 | `hold job()`, local `hold` from imported `holder()`, `job` async | error 5642: a struct cannot receive a deferred call | calls `op_call` and keeps the future |
| 18 | local `const hold = holder()` in ista code, then `hold.it job()` with an ista async job | checks with the import: P21 infers the mark. Forcing `holder<"simple">()` gives 5616 and 5607 | `hold job()` keeps the inferred mark and the forced-simple case still fails |
| 18 | `hold onExit log(x)` | no std `onExit` or callable holder | logs when `hold` is released |
| 18 | `hold onExit close(file)`, `close` giving a `Result` | existing cleanup spelling `defer close(file)` requires a Unit result | still an error: the cleanup says what happens to a failure |
| 18 | `holder()`, `start(job)`, `onExit(…)` with no import | error 5103 for `holder` | found through the prelude's re-exports |
| 24 | `x(1)`, `x` a struct with an `op_call` | error 5506 | calls `op_call(x, 1)` |
| 18 | `_ = audit.record(e)`, a `Result` holding no disposable | holds it until the block ends | discards it |
| 18 | `hold _ = runJob(job)` in a loop | held until the function ends | `hold runJob(job)`, `hold` declared at the function's top |
| 18 | `hold(batch) _ = start(job)`, a block label | held until `batch` ends | no block labels: a `holder()` declared in the block |
| 18 | `drop audit.record(e)` | discards | error: `drop` takes a variable; `_ =` ignores |
| 13 | top-level `const s = Source.Git("u", "v1")` | error 5026 | an enum constant (implemented) |
| 14 | `const t = """a ⏎ b"""` | error 2101 | a two-line String; formatting preserves its raw delimiter |
| 14 | `fn help() -> String:` over an indented `"""Usage"""` alone | error 5001: the body gives Unit | unchanged: it is the docstring |
| 15 | `case limit:` with a top-level `const limit` | binds a new `limit` | error 4025 naming the guard |
| 16 | `json.parse<Config>("{}")`, `Config` with `retries: Int = 3` | fails: missing field | `Config{retries: 3}` |
| 16 | `json.parse<C>("{}")`, `C` with `x: Int \| None` and no default | `Ok(C{x: none})` | unchanged |
| 16 | `json.parse<C>("{}")` vs `json.parse<C>('{"x":null}')`, `x: Int? = 3` | both give `Ok(C{x: none})` | missing gives `3`, explicit null still gives `none` |
| 17 | Copy an eligible nominal value to `{ _secret: Int }` outside its module, then read `shape._secret` | reads the copied field | unchanged |
| 17 | `s._secret`, `s["_secret"]` outside the declaring module | reads the field | compile error |
| 20 | `const s = "draft"` returned as a `Status` | error 5001 | checks |
| 20 | `if mode == "prod": send("wrong")` for `mode: "dev"`, `send(x: Int)` | only warning 5421 | unchanged: the ruled-out body is skipped |
| 20 | `const mode = "dev"` then `if mode == "prod": deploy()` | compiles, and runs the test | warning 5421: always false; the checker skips the branch and it never executes |
| 21 | `"a\rb"`, `"\x41"` | error 1003 | a carriage return, `"A"` |
| 21 | `"\012"` | error 1003 | still an error, naming the octal reading |
| 22 | `${x}`, `x: Int?` holding `none` | error 5060 | `"none"` |
| 23 | `s.replace(/\d+/g, "#")` | error: no regex literal | error naming `replaceAll` |
| 23 | `/\d+/i.test(s)` | error | a case-insensitive `Regex` |
| 23 | `/[/]/` | error | a `Regex` matching `/` |
| 23 | `/a\\/` | error | a `Regex` matching `a\` |
| 5, 23 | `[ ⏎ /a+/ ⏎ /b+/ ⏎ ]` | error | two regexes; `ista fmt` writes the `,` |
| 23 | `/a(/` | error | a compile error: an invalid pattern |
| 19 | `fn add(x: Int, y: Int)`, `fn compare(a: Int, b: Int)` | error 5105, then 5003 at every `+` | ordinary functions (implemented) |
| 4 | local `fn trim(self: String)` | (no clash today) | error 5105 at the declaration |

## What changes in power

**Gained.**
- The names people guess accepted and called, then written by the formatter as the language's own, so code still reads one way.
- A function that warns at every call, for std and libraries alike: a forgiving name like `set` points at the one way.
- Numbers written as people write them where a `Float` or a `Decimal` is plainly meant, constants included.
- `%`, slices and negative positions, rounding, open ranges and `?` on optionals behaving as most languages' do; std methods on strings and numbers without an import; enum constants; `"""` text.
- JSON that leaves out a defaulted field decodes, so producers can drop fields as they can add them.
- Fields hidden from code naming them outside their module.
- Every lifetime explicit and ordinary: a variable or a `holder()`, declared where the lifetime ends; cleanup as a value, `onExit`; a concurrent child, `start`. All of it std code, no lifetime syntax.
- Fractional numbers written as people write them where a `Decimal` is meant, through a constant too.

**Not gained.**
- Implicit conversion of a general Int into Float or Decimal, or reconstruction of an exact source decimal from a Float. General values use explicit conversion where the destination provides one (§8.4).

**Lost.** Rules 2–4, 11, 13 and 14 accept forms that are errors today. Rule 16 accepts some objects previously rejected by the derived decoder. These change the meaning of code that compiles today (greenfield: no compatibility is kept): `%` on negative operands and `//` (Rule 6), the public `Range` endpoint, equality and derived JSON of inclusive ranges, slices out of range, negative positions and `round` at a tie (Rules 7, 8), open ranges in loops (Rule 9), `x == 1` on a `Float` and fractional comparisons against Decimal (Rule 3), and a decided condition now warning (Rule 20). These stop compiling: a spaced operator line at its item's indentation in brackets (Rule 5), a local function clashing with a home module's (Rule 4), a pattern binding over a top-level constant (Rule 15), a `_` field named outside its module (Rule 17), and Rule 18's removed forms: `_ = e` on a disposable, `hold let`, `hold const`, `hold(name)`, block labels, `defer`, `drop e`. `slice` warns.

## Spec changes

- **§4.1, §4.2.** Build known scalar integers and exact fractional constants in context. Join all producers before building new values. Prefer the default base where available.
- **§2.3, §3.1, §4.3.** Exact fractional constants in numeric contexts, exponent spellings included. Raw triple-quoted expression text uses the same backslash and layout rules as documentation.
- **§2.1.** A spaced `-`, `*`, `**`, `&`, `..`, `..=` or `/` line continues its item only indented deeper; the formatter writes the `,` before a glued one.
- **§3.1, §4.1, §8.4, §10.2, §17.4, §19.2–3.** A Range retains its written end and inclusivity across construction, equality, encoding and persistence. Slicing resolves the bound against the sequence length. Iteration and membership interpret it as an integer bound. Random draws still require both ends.
- **§5.1.** Enum values in constants.
- **§10.2, §8.4, §3.4.** `%` truncating; `//` and `FloorDivisible` gone, `Remaindering`; `math.div`, `math.floorDiv`; clamping slices and negative positions; `==` and literal patterns sharing Rule 3’s numeric context.
- **§12.** `?` on optionals, and on a non-optional the error `??` gives.
- **§4.1, §13.1, §19.1, §2.2.** Primitives and their functions declared in their home modules; `export` re-exports, the prelude's among them; `export` as a contextual word.
- **§16, §19.1, cheat sheet.** `defer` removed for `onExit`.
- **§13.1.** `export … from` imports nothing into the module writing it. A clash with a function a type's home module provides is reported at the declaration (Rule 4); §13.1's "a module adding an export breaks no importer that doesn't use it" gains the exception: a declaration clashing with what a home module of its argument types adds.
- **§10.2, §8.4, §19.1, §19.3.** Operator functions renamed `op_…` (Rule 19), and §5.2's camelCase rule allows exactly the names Rule 19 lists, Rule 24's `op_call` among them, in the operator table, the traits and every std declaration.
- **§16, §7.1, §11.1, §19.1.** Rule 18: must-use at any depth; `_ =` discarding; `holder`, `onExit`, `start` in `lifetimes`, re-exported by the prelude; `drop` on variables; the `hold` modifiers, `hold(name)` and block labels go. Every example using `_ =`, `hold _` or `defer` (§7.1, §7.3, §15.3, §16, §18, §20, cheat sheet).
- **§19.2, §19.3.** `math.mod`; the rounding default; `format`, `graphemes`, `utf16Length` as methods; open ranges iterate.
- **§8.1.** A type parameter inferred from an integer literal is `Int`.
- **§4.3, §5.1, §7.1.** A `const` keeps its literal type, widening as Rule 20 says.
- **§3.1.** Escapes `\r`, `\0`, `\xNN`; `\0` before a digit an error.
- **§3.1, §2.1, §19.2, §13.1.** `/pattern/flags` literals, where a `/` opens one, a `/` inside `[…]`, a backslash pairing with the character after it; `//` one token; `regex` loaded in every program.
- **§2.2.** `hold` is no keyword (Rule 18), `export` a contextual one (Rule 4), and `String`, `Int`, `Float` are declared in their home modules (Rule 4).
- **§3.1, §19.2.** "`strings.format` remains", "where `trim` is imported" and "imported explicitly" become false under Rule 4.
- **§4.5, §16.** `_` as a destructuring target discards (Rule 18).
- **§6.4, §6.5, §10.2.** A struct value called as a function calls `op_call` (Rule 24), a row of the operator table; a deferred call's `g` may be such a value, its `op_call` taking the function.
- **§6.3.** Overload choice takes an integer literal as an `Int` first.
- **§19.3.**
  - The `Array<T>`, `String` and `Map<K, V>` method lists name their aliases, `Array`'s `unique()`, `Map`'s `set(k, v)` and `slice`'s warning.
  - `Map`'s and `WeakMap`'s `includes` become aliases of `has`. The `futures` module (§19.2) adds `some` and `every` as aliases for `any` and `all`.
  - A single index counts a negative from the end.
- **§11.3.** Literal patterns take Rule 3's typing.
- **§5.5.** The prelude declares `AliasFor` and `Warn`. **Where** says both apply to functions, with Rule 2's meaning, an alias writing no defaults.
- **§11.3.** Testing patterns cannot bind over a visible module constant. Keep the qualified-name and guard examples as the two ways to compare.
- **§17.4, §5.2.** A missing field takes its default; one without a default reads `none` where its type holds `None`; `@JsonSkip` reads back the default first.
- **§5.2, §13.1, §5.4, §5.3, §11.2.** `_` fields private to their type's module; field loops and `keyof` still reach them.
- **§§11.1–3.** Apply the existing decided-condition and ruled-out-pattern rules to inferred singleton constants, including in field-loop passes.
- **Cheat sheet:** `@AliasFor{"some"}` beside the other annotations, `xs[-1]`, and `onExit`.

## Implementation notes

The [batch contracts and acceptance cases](../work/familiar-forms/research.md) identify the compiler, standard library and tooling changes. The [post-P21 checks](../work/familiar-forms/revalidation.md) distinguish the current language from P6.

## Decisions (the human's)

The [numbered decision record](../work/familiar-forms/decisions.md#numbered-decisions-from-the-proposal) includes the original choices, supersessions and the decisions made after P21.
