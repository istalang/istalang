---
description: proposal 6 of docs/proposals, for forms people and agents bring from other languages — `@AliasFor` and `@Warn` with the std aliases; a number known at compile time built as a `Float` or `Decimal` where one is expected, fractional literal types included; primitives and their functions in home modules, and `export … from` re-exports, so std methods need no import; a line starting with an operator joined only when indented, the formatter showing the split; `%`, slices (counting negatives from the end), rounding and open ranges as most languages; `?` on optionals; `defer` replaced by `onExit`; enum values in constants; `"""…"""` as text; no pattern binding over a constant; JSON decoding filling defaults; `_` fields private to their module; explicit lifetimes (`_ =` discards, `holder`, `onExit`, `start`, `drop` on variables); operator functions named `op_…`; `/regex/flags` literals, `regex` loaded in every program; structs called through `op_call`; `//` dropped; `const` literal types; `\r`, `\0`, `\xNN` escapes; `none` printing as `"None"` — the decided rules, behaviour and power changes, spec edits and implementation notes (narrowing moved to proposal 19, deferred calls and their block form to proposal 20); read before specifying or implementing any of them
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-11-05
last_updated: 2026-11-20
tags: [proposal, language, patterns, annotations, stdlib, literals, lifetimes]
---

# Proposal: familiar forms

Changes taken from forms that people and agents write from other languages and that Istalang refuses or reads otherwise today (`docs/review/guessed-forms.md`, and the traps of the 2026-11-18 spec audit; those still open are in `docs/review/spec-audit-2026-11-18.md`). The human decided every rule below; **Decisions** lists the choices that settled its open points, the questions of 2026-11-19 and 2026-11-20 included (their record: `docs/work/familiar-forms/decisions.md`), and the second review's (`docs/work/familiar-forms/second-review.md`). Rules 1 and 10 moved to proposal 19 (narrowing) and Rule 12 to proposal 20 (trailing lambdas) on 2026-11-20; their numbers stay, so references hold. Section numbers refer to the spec (`docs/spec/`).

```ista
fn urgent(xs: Array<Order>) -> Bool: xs.any(fn(o): o.urgent)   # calls some; ista fmt writes some
fn scale(f: Float) -> Float: f * 2
const half: Float = 1                          # 1.0
const price: Decimal = 12.50                   # exact
fn trimmed(s: String) -> String: s.trim()      # no import
fn first(xs: Array<Int>) -> Int?: xs.at(0)? + 1 # ? on an optional
fn last(xs: Array<Int>) -> Int: xs[-1]         # counts from the end
const hold = holder()                          # keeps what it is given until this block ends
hold start(job)                                # the future, kept
hold onExit log(order)                         # runs when the block ends, however it ends
```

## Rules

### 1. Moved: `is not` and narrowing

Proposal 19 (narrowing) carries it: `x is not P`, a name read with the type a test leaves it, and what a test teaches after an early exit.

### 2. Two function annotations: `@AliasFor` and `@Warn`

Two annotations the prelude declares, ordinary structs as every annotation is (§5.5), placed on function declarations in any module.

- **`@AliasFor{"name"}`** declares a function that is another name for a function of its module, its target:
  - **The declaration** is a header with no body: `@AliasFor{"some"} M fn any<T, M in Mark>(self: Array<T>, test: Fn<(T,), Bool, M>) -> Bool`.
  - **Its signature** must be one of the target's overloads exactly, or it is a compile error: the parameter types, the marks and the type parameters are equal; parameter names may differ. An alias writes no defaults and takes its target's: calling it calls the target, so a default of its own would be written and never used. The header is written so the alias belongs to one receiver type (`contains` is `includes` on an `Array` and `has` on a `Map`), and the check keeps it from drifting from its target.
  - **Calling it** calls that overload: the same witnesses, value and messages, and lowering calls the target.
  - **Naming it** as a value names the target.
  - **Overloads:** aliases of one name overload each other as functions do (§6.3).
  - **The formatter rewrites each use to the target's name**, `xs.any(f)` to `xs.some(f)`, so formatted code keeps one spelling. That needs the checked program, which knows what a name calls, and the formatter formats a tree and imports no checker. So `ista fmt` and the language server's formatting check the module and hand the formatter the renames as data; the formatter given a tree alone leaves names as written. On a module that fails to check, only the alias uses that resolved are renamed. A use is renamed only where the target's name reaches the same function there, so a local `some` or an import's `as` never changes what the code calls.
  - **The language server** shows a use with a hint naming the target and offers the same rewrite as a quick fix. Hover and go-to-definition reach the target. Completion offers an alias only once its prefix is typed.
- **`@Warn{"message"}`** marks a function whose every call, and every use as a value, is a warning carrying the message (one new warning code). `ista check` reports it and the language server shows it, as every checker diagnostic is. The function itself is ordinary: calling it does what its body does.
- **The std aliases**, from the names agents reached for (`docs/review/guessed-forms.md`), each with the language it comes from:

| Type | Alias | Target | From |
| --- | --- | --- | --- |
| `Array<T>` | `any(f)` | `some(f)` | Python, Kotlin, Rust, Swift |
| `Array<T>` | `all(f)` | `every(f)` | Python, Kotlin, Rust |
| `Array<T>`, `String` | `contains(x)` | `includes(x)` | Kotlin, Java, Swift, Rust |
| `Map<K, V>` | `contains(k)`, `containsKey(k)` | `has(k)` | Kotlin, Java, Swift |
| `Map<K, V>`, `WeakMap<K, V>` | `includes(k)` | `has(k)` | the prelude's own: the name `in` calls (§10.2) |
| `futures` | `some(fs)` | `any(fs)` | arrays' names, so both spellings work on both |
| `futures` | `every(fs)` | `all(fs)` | arrays' names |

  `Map.includes` stays the function `in` calls, now an alias of `has` instead of a function calling it, and `WeakMap.includes` alike. Because `in` calls it, the formatter leaves `in` as written; only a written call `m.includes(k)` is rewritten. An array prefers `some` and `every`, and `futures` prefers `any` and `all`, after JavaScript's `Promise.any` and `Promise.all`: each spelling works on both, and the formatter writes each one's own.
- **Std additions and warnings:**
  - **`unique()`** on an `Array<T>`: the items in their first order, each kept once by `==` (§10.2).
  - **`set(k, v)`** on a `Map<K, V>`, taking the map by reference as `push` does: it stores `v` at `k`. It carries `@Warn{"write m[k] = v"}`, since `m[k] = v` is the one way to write an entry. It is no alias: the function `m[k] = v` calls, `op_setIndex` (Rule 19), isn't meant to be named, and an alias would have the formatter write `m.op_setIndex(k, v)`.
  - **`slice(start, end)`** on an `Array<T>` and a `String` stays, now the same as `a[start..end]` (Rule 7), and carries `@Warn{"write xs[a..b]"}`, as `set` does: `xs[a..b]` is syntax, no function to name.

### 3. A number known at compile time is a `Float` or a `Decimal` where one is expected

- **The rule.** A value of an integer literal type, a literal or a `const` holding one (Rule 20), is the `Float` or `Decimal` of that number wherever one is expected, as Swift and Go take a literal: `const half: Float = 1`, `scale(2)` for `scale(f: Float)`, `const rate = 2` then `scale(rate)`, `const price: Decimal = 12`.
- **A step in checking, never a conversion of a value.** The number is built as a `Float` or `Decimal` where its check expects one, at no cost. An expected type reaches inside as checking passes it down to items and fields: `const xs: Array<Float> = [1, 2.5]`, `const b: Box<Float> = Box { v: 5 }`. A value already built never converts, inside another type or not: at run time an `Int` is a `bigint` and a `Float` a `number`, so converting one would rebuild it (`docs/work/done/type-algebra/decisions.md`).
- **No value converts implicitly,** as in Kotlin, Swift, Rust and Go: an `Int` computed at run time goes into a `Float` by `Float(n)` (§8.4). Mixed operators keep the prelude's mixed overloads (`add(Int, Float) -> Float`, §10.2), as today.
- **Exactness is decided at compile time.** An integer the nearest `Float` would change is a compile error where a `Float` is expected, so no written digit is lost and none is silently infinite. A literal with a `.` where a `Decimal` is expected is that decimal exactly, read from its text: `const p: Decimal = 12.50`, and where an operator's overload expects one: `price + 1.5`, with `price: Decimal`, adds the decimal `1.5`. The exactness check is for integers only: `0.1` where a `Float` is expected is the nearest `Float`, as everywhere.
- **Fractional literals have literal types too** (Rule 20), written as integer ones are (`0.5` as a type): `const p = 12.50` has the type `12.50`. It is the `Decimal` `12.50` where a `Decimal` is expected, a `Float` where a `Float` is, and a `Float` where nothing is expected, as `const n = 12` is an `Int` there: `let q = p` is a `Float`, and `const b: Decimal = p` the exact decimal.
  - **Its identity is its exact decimal,** in `Decimal`'s one normal form: `12.50` and `12.5` are one type, the written digits only its spelling.
  - **Two fractional literal types never decide a test:** different decimals can round to one `Float`, so with `const p = 0.1` and `const q = 0.1000000000000000055511151231257827`, `p == q` is computed, not decided "always false".
- **Choosing stays exact first.** Where the integer can go as an `Int`, it does: a union holding `Int`, such as `Int | Float` and `Json`, takes the `Int` member (§4.2); between overloads `f(Int)` and `f(Float)`, `f(2)` calls `f(Int)`, and with `f(Float)` alone, that; a type parameter inferred from one is `Int`. A union holding `Float` and `Decimal` but no `Int` takes neither, for an integer and a fractional literal alike: the error asks which (§4.2).
- **Joins.** Where several values take one type and none is expected (§4.2), literal types join before any value is built, at any depth: integers known at compile time join a `Float` as `Float`s, so `[1, 2.5]` is an `Array<Float>`, `if c: 1 else: 2.5` a `Float`, and `[[1], [2.5]]` an `Array<Array<Float>>`. It is a rule of the one join (§4.2, built by proposal 21), not a second join. An `Int` computed at run time joins no `Float`.
- **Patterns and comparisons.** An integer literal pattern against a `Float` or `Decimal` subject is that number: `case 2:` matches `2.0`. `==` and `!=` read a literal the same way, so `x == 1` with `x: Float` compares with `1.0`, where today it is always false.

### 4. Every type has a home module, primitives included

- **The rule.** Every type is declared in exactly one module, its home, primitives included: `String` in `strings`, `Int` and `Float` in `math`, as `Time` is in `time`; `Bool`, `None`, `Unit` and `Never` stay in the prelude. A primitive's declaration is an `extern struct` without fields (§19.1), as `Array`'s is; what makes it a primitive (its literals, its built-in operators, always sendable, §4.1) is unchanged.
- **A primitive's functions live in its home,** as every type's do: `String`'s (`length`, `at`, `includes`, `toString`, its operators) move from the prelude into `strings`, `Int`'s and `Float`'s into `math`. So the next `String` function has one place to go, and trait matching, which looks for a type's functions in its home and the trait's module (§8.2), finds them with no exception for the prelude: `trait Sized { fn length(self: Self) -> Int }` is met by `String` through `strings`' `length`. The prelude and `strings` import each other, as §13.1 allows.
- **Re-exports.** Imported names aren't exported today (§13.1). A module re-exports with `export`, written as an import is, its names on the line or in parentheses (§2.1):
  - `export a, b from 'path'` exports those exports of `path` under their own names, `export a as b from 'path'` under another;
  - `export * from 'path'` exports every export of `path`.
  - A re-exported name is the declaration it names, so two ways to it are one (§13.1), and its home stays its module: argument-dependent lookup still searches `strings` for a `String`. A re-export clashing with a declaration or another export of the module is a compile error, and a `_` name is never one to re-export.
  - **It imports nothing:** `export X from 'p'` doesn't make `X` usable in the module writing it, as in JavaScript; a module using `X` imports it as well.
  - `export` is a contextual word (§2.2), a keyword only at a statement's start before a name, `*` or `(`.
- **The prelude re-exports the primitives:** `export String from 'strings'` and `export Int, Float from 'math'`, so every module still knows the names, with no rule of the prelude's own.
- **Argument-dependent lookup does the rest** (§13.1): a call finds the functions of the modules declaring its arguments' types, so `s.trim()`, `trim(s)`, `x.abs()` and `sqrt(x)` find `strings`' and `math`'s functions with no import, as `a + b` on two `Duration`s finds `time`'s `add`. Nothing is listed by hand, and no name joins the prelude.
- **Made methods:** `strings.format(template, ...values)` becomes `template.format(...values)`, and `graphemes(s)`, `utf16Length(s)` take `self`.
- **A clash is reported at the declaration.** A function declared beside one its argument types' home modules provide, clashing with it by §6.3's rule, is error 5105 at the declaration, as a clash with the prelude is (§13.1): a local `fn trim(self: String)` beside `strings`'. Today such a clash is no error at the declaration and error 5003 at every call (a local `add(Duration, Duration)` beside `time`'s).
- `testing`'s `Instance` inspection keeps its import: `testing` doesn't declare `Instance`, so lookup doesn't reach it, by the same rule.

### 5. A line starting with an operator: shown by the formatter, joined only when indented

- **§2.1's rule stays, and takes `/`:** in brackets, a line starting with `-`, `*`, `&`, `..`, `..=` or `/` glued to its operand (`-2`, `/a+/`) starts an item, and one followed by a space (`- 2`, `/ count`) continues the item before it. `[1 ⏎ -2 ⏎ -3]` is three items, and `[/a+/ ⏎ /b+/]` two regexes (Rule 23).
- **A continuing line is indented deeper** than the line its item starts on. A spaced `- 2` line at the same indentation is a compile error, since it can start no item either: never a silent join. `x = (a ⏎     - b)`, indented as people write it, is `a - b`.
- **The formatter writes a `,`** at the end of a line whose next line starts with a glued `-`, `*`, `&`, `..` or `..=`, or a `/` (Rule 23), and only there, though a list broken over lines otherwise drops its commas (§2.1): `[1, ⏎ -2]`, `(a, ⏎ -b)`. Formatted code then shows every such split, so `(a, ⏎ -b)` reads as the tuple it is.
- Outside brackets nothing continues past a line break but an indented value (§3.2), as today. Its `- item` lines are untouched: there a line's leading `- ` is the item marker, after a `key:` that opens the listing, and `- -1` stays the item −1.

### 6. `%` as most languages; no `//`

- **`a % b` truncates,** taking the dividend's sign, as C, Java, JavaScript, Go, Rust, Kotlin and Swift: `-7 % 3 == -1`.
- **`//` goes.** Each form Rule 6 keeps is what most languages do: `%` truncates in most of them. `//` has no majority form, since only Python has it, so no meaning of it would be the familiar one. `a // b` is a compile error naming the two functions below. `//` stays one token, scanned before any `/` is read as a regex (Rule 23), so `a // b` never reads as `a /` and a regex; the parser reports the error on it. `/` still always gives a `Float` (§3.4).
- **Integer division is two pairs of functions,** each pair `(q, r)` keeping `a == q * b + r`:
  - `math.div(a, b)` truncates, pairing with `%` (C's `/` on integers);
  - `math.floorDiv(a, b)` floors, pairing with `math.mod(a, b)`, the floored modulo (Python's `//` and `%`, Java's `floorDiv` and `floorMod`), for cyclic indexes: `math.mod(-1, 7) == 6`.
- `FloorDivisible` becomes `Remaindering`, requiring `op_remainder` alone (Rule 19). By zero, all four (`%`, `math.div`, `math.floorDiv`, `math.mod`) panic (§12). `Decimal` follows `Int`, its `div` and `mod` declared in `decimal`.

### 7. Slices clamp, and a negative position counts from the end

- `a[r]` with a range cuts the range to the bounds, as Python does: `xs[1..100]` is every item from position 1, and a range ending before it starts gives `[]`. `a[r] = ys` splices the clamped span. Strings alike.
- **A negative bound counts from the end,** as in Python: `xs[-3..]` is the last three items, `xs[..-1]` all but the last. A bound still before the start after counting clamps to it.
- **A single index counts from the end too:** `xs[-1]` is the last item, read or assigned, as `xs.at(-1)` already counts. Past either end it panics (§19.3), as today. Every form giving a position counts a negative one way.
- `a.slice(start, end)` stays for code written from JavaScript, now the same as `a[start..end]`, under `@Warn{"write xs[a..b]"}` (Rule 2).
- A stepped slice clamps too; assigning one still needs exactly as many items as it selects.

### 8. Rounding half away from zero by default

- The default `Rounding` mode of `round` (`math` and `decimal`), `toFixed` and `decimal.divide` becomes `HalfAwayFromZero`, as C, C++, Rust, Swift and Go round: `round(2.5) == 3.0`, `round(-2.5) == -3.0`.
- `Decimal`'s `/` still rounds its 34th significant digit half to even, as IEEE 754's decimal128 does: that is its precision, not a rounding a caller chooses.

### 9. An open-ended range iterates

- `for i in 3..:` counts up without end, and `10.. by -1` down; `break` or `return` ends the loop. A range without a start still panics when iterated: it has no first item.
- `[for i in 0..: …]` never ends, as any comprehension over an endless iterable.

### 10. Moved: variant facts

Proposal 19 (narrowing) carries it.

### 11. `?` on optionals

- `x?` on a value whose type holds `None` gives the value without `None`, or returns `none` from the enclosing function, whose result type must hold `None`. `?` on a `Result` is unchanged (§12).
- A type holding both a `Result` and `None` is a compile error under `?`: take it apart with `match`. A `Result`'s `?` in a function returning an optional, or an optional's in one returning a `Result`, is a compile error naming the conversion to write (`?? return Err(…)`, `match`).
- `x?` on a value whose type holds neither `None` nor a `Result` is a compile error, as `??` on a non-optional is (5406). Proposal 19 makes the three of them warnings.
- `x?.b` stays an optional chain (§10.4), `?.` being one token: propagating, then reading, is `(x?).b`.

### 12. Moved: deferred calls and their block form

Proposal 20 (trailing lambdas) carries it: `g expr` deferring every call and captured as a lambda, the block form `g { … }`, and its parameters. `defer`'s removal for `onExit` is Rule 18's.

### 13. Enum values in constants

- A top-level `const` and an annotation may hold an enum value (§5.1): a variant without fields, or a variant's call whose arguments compile time computes, its defaults computed at compile time as a struct literal's are. `const links = ["/lib/x": Source.Git(url: "u", ref: "v1")]` checks.

### 14. `"""…"""` as text

- Anywhere an expression stands, `"""…"""` is a `String`, as in Python: it takes a String's escapes (§3.1), holds no `${…}` values (a `$` is plain), and lays out its lines as a template does.
- A docstring (§2.3) is the same token where §2.3 places it, so it takes the escapes too: one rule for `"""` wherever it stands.
- The formatter rewrites an expression's `"""…"""` to a backtick template, escaping each `` ` `` and `${`, so formatted code keeps one spelling (Rule 2's approach).
- **A body that is only `"""…"""` stays its docstring** (§2.3): one position has one meaning, so `fn help() -> String:` over an indented `"""Usage"""` has an empty body, an error. A template returns the text.

### 15. A pattern never binds over a constant

- A bare name in a `case` or `is` pattern, at any depth, that names a top-level constant visible there (its module's, an imported one, the prelude's) is a compile error: `case limit:` reads as a comparison in Rust, Swift and C#, and as a binding here (§11.3). The error names both ways: `case n if n == limit:` compares, another name binds.
- Locals, parameters and functions aren't constants: a pattern binding over one stays a nested scope's shadowing (§7.1), as in Rust, Python and Scala. A field's shorthand (`Config{limit}`), a name after `as`, and the parameter, `for` and declaration patterns only bind, so they are untouched.
- A qualified name still compares (`case limits.max:`).

### 16. Decoding JSON fills defaults

- A field missing from an inbound object takes its default (§5.2), computed as a struct literal leaving the field out computes it: in declaration order, each seeing the fields before it. A variant's fields alike. A missing field with no default is `none` if its type holds `None` (any union with `None`, not only `T?`), and fails otherwise.
- So a field `retries: Int? = 3` reads `3` when missing and `none` from `null`.
- A `@JsonSkip` field reads back as its default, and as its type's `default()` only without one; a skipped field needs one of the two.

### 17. `_` fields are private to their module

- A field whose name starts with `_`, a struct's, a shared struct's or a variant's, can be named only in the module declaring its type (§13.1), and in a test module importing it, as a `_` top-level name can: `s._x`, `s->_x`, `T{_x: …}`, a pattern naming it, `&s._x`. Elsewhere naming it is a compile error.
- **A key is a name too.** A written key starting with `_` names the field it keys, under the same rule: `s["_x"]`, and a `"_x"` literal of type `keyof(S)`. Member syntax never reaches a `_` key through a keyed `index` (§10.2): `x._k` there is a compile error wherever it is written, since the `index`'s module is not the field's.
- So outside its module, a literal of the type can't give the field; it takes its default. Decoding (Rule 16) and a field loop's places (§11.2) still reach it, as privacy is of names: an invariant isn't guaranteed by it.
- **Privacy is of names, not of data.** A value is copied whole (§7.2): `==`, persistence, JSON, spreads (`T{...s}`), field loops, `keyof` and mapped types reach every field, as they do today. A field loop outside the module reads `_x` as a key like any other; it never names it.
- A leading `_` then means one thing in a name: private to where it is declared (a top-level name to its module, a field to its type's module, under proposal 18 a module to its package); `_ = e` alone discards (Rule 18).

### 18. Explicit lifetimes

Every value holding a disposable, a future included, has an owner the code names: it is consumed (`await`, `match`, `?`), returned, stored, kept in a variable (read or not: nothing reports an unread one), kept by a holder, or dropped. Nothing owns it implicitly. Leaving such a value unused is a compile error, at any depth (error 5025, as the checker does today: a struct, tuple, array or optional holding a future is must-use; §16's list says it).

- **A variable owns its value until its block ends** (§7.1), as every block-scoped language reads it. A longer lifetime is a variable declared where that lifetime ends.
- **`_ = e` discards,** as in Rust, Go, Swift, C# and Kotlin. On a value holding a disposable it is a compile error naming the choices: `await` it, keep it, or `drop` it. A JavaScript or C# reader takes `_ = start()` for fire-and-forget and a Rust reader for a cancel; neither is written by accident. `_ = r` ignores a `Result` holding none. `_` never holds, wherever it stands as a target: in a destructuring, `const (f, _) = pair` discards the second, an error if it holds a disposable (§4.5, §16's "`_` included" go).
  - **Only there is it an error:** `_ =` and a destructuring take a fresh result nothing else owns. A lambda's parameter `fn(_)`, a loop's `for _ in futures` and a catch-all `case _` ignore a value something else owns (the caller, the array, the matched value), and stay as they are.
- **`holder()`** gives a `Holder<M>`, a shared struct that keeps what it is given for as long as it lives, as Python's `contextlib.ExitStack` does: `const hold = holder()` at a function's top keeps until the function ends, inside a block until the block ends. It is called as a function (Rule 24), `M fn op_call<T, M in Mark>(self: Holder<M>, make: Fn<(), T, M>)`, so `hold e` is a deferred call (§6.5): it calls `make` at once and keeps its value, of any type (a closure capturing it, in an `Array<Fn<(), Unit, M>>`, so no `any` type is needed), and gives `Unit`. The values are released together when the `Holder` is, last first (§16).
  - **Marks come from the holder's uses; cycles need nothing new.** `Holder<M>` is generic over the mark of what it keeps, as `Deferred<M>` is. `holder()` fixes no `M`: the holder's uses decide it (proposal 21), and a holder fixed as simple, given an ista future, is error 5616. It limits what `it` takes, not where the holder goes: a function value is simple data whatever it captures (§9.1), so simple code can pass a `Holder<"ista">` along and release it, as it can any closure keeping an ista value. That is intended: it can't call what it holds, and only running ista code is ista's (§9.1). Each kept value sits in a plain function value, which §16 takes to hold anything, so a holder that may come to keep itself (a kept call given the holder, a closure capturing it, a cell, a `Shared` or an inbox written with it later) is the cycle error 5720 or 5721.
  - **Its mark is decided by use,** in ista code too: `holder()` takes no type argument, and the uses in its scope decide its mark, the least every use allows, so `hold start(job)` makes it ista. Proposal 21 (type algebra, `docs/work/done/type-algebra/`) delivers this, deciding any type argument a local's declaration didn't fix by its uses, and lands before this proposal.
  - **Implemented** in the std's `lifetimes` module as `hold.it e`, its method named `it` until this proposal is implemented, when it is renamed `op_call` and Rule 24 turns `hold.it e` into `hold e`; its tests and the cycle errors are in `src/stdlib/lifetimes/` and `test/corpus/holders/invalid-holder-cycles.ista`.
- **`onExit e`** returns a disposable that runs `e` when it is released: `hold onExit log(x)` logs when the holder goes. It is `defer` renamed, called as a deferred call (§6.5), so what is computed now and what then is §6.5's; proposal 20 defers all of it, reading variables when it runs, and adds the block form `hold onExit { … }`. It can't await, as disposal can't (§16), and runs on a normal end and on disposal at an `await`; a panic runs nothing (§12).
  - **Its call gives `Unit`,** as `defer`'s does: a cleanup that can fail says what happens to the failure, as a function whose body writes `_ = close(file)`, or `hold onExit { _ = close(file) }` under proposal 20.
- **`start e`** calls an async function at once and returns its future: `hold start(job)` runs `job` concurrently and is cancelled when the holder is released, and proposal 20 adds the block form `hold start { await a() ⏎ await b() }`. It is owned by its holder, as a Rust future is by its owner and Java's `StructuredTaskScope` cancels on close; Kotlin's `coroutineScope`, Trio's nursery and Swift's `TaskGroup` wait instead, and Swift's `Task {}` runs on unowned.
- **`holder`, `onExit` and `start` live in `lifetimes`,** with `Holder` and `Deferred`, and the prelude re-exports them with `export … from` (Rule 4), so no module imports them.
- **A keeper's end cancels** what it keeps that hasn't finished; nothing waits for it. Work outliving its function would be fire-and-forget, which an upgrade resetting the function (proposal 10) would orphan; `spawn` starts work in an instance of its own (§17.1).
- **Nothing can be misused.** A nested function or lambda calling an outer `hold` keeps through the shared cell it captured (§6.4); if it escapes, the cell keeps the values alive, which is holding as §16 defines it.
- **`drop x`** takes a variable whose value holds a disposable, and releases it then: what it held is disposed if the variable was its last holder (§16), as a disposed value is never observable. `drop e` on an expression goes: `_ = e` ignores a `Result`, and starting something only to cancel it has no use.
- **What goes:** `hold let`, `hold const`, `hold(name)`, `hold _ = e`, `_ = e` keeping a value, `drop e`, `defer`, and block labels, which existed for `hold(name)`: a label is a loop's again (§11.1).

### 19. Operator functions are `op_` names

- **The rule.** A function an operator's symbol calls is named `op_` and its name today, as C# compiles its operators to `op_Addition`: `op_add`, `op_subtract`, `op_multiply`, `op_divide`, `op_remainder`, `op_negate`, `op_power`, `op_bitAnd`, `op_bitOr`, `op_bitXor`, `op_bitNot`, `op_shiftLeft`, `op_shiftRight`, `op_compare`, `op_index` and `op_setIndex` (§10.2). Their traits require those names (`Addable` requires `op_add`); conformance stays structural, and a type's module declares `fn op_add(a: Money, b: Money)`.
- **So common names are free.** A user's `fn add(x: Int, y: Int)` or `fn compare(a: Int, b: Int)` is an ordinary function, clashing with nothing, and `+` stays the prelude's. Today it is error 5105, then 5003 at every `+` in the module.
- **The `_` breaks camelCase on purpose:** it marks a function the syntax calls, as C#'s `op_` and Python's `__add__` do. Nothing else changes: `a.op_add(b)` is an ordinary call.
- **Functions a word or the runtime calls keep their names,** as code calls them by name too: `includes`, `iterate`, `from`, `toString`, `onAwait`, `dispose`.

### 20. A `const` keeps its literal type

- A `const` initialized with a literal, or with another such `const`, has the literal's type, as in TypeScript: `const s = "draft"` is a `"draft"`, so returning it where a `Status` (`"draft" | "sent"`) is expected checks; `const n = 5` is a `5`, `const b = true` a `true` (§4.3).
- **It widens** to `String`, `Int`, `Float` or `Bool` where it is inferred into a place that can change or hold others, unless an expected type keeps the literal: a `let`'s type, a collection's item, a struct literal's field without a declared type, and a type argument inferred from it. So `let m = n` is an `Int`, `[n]` an `Array<Int>`, and `const t: "draft" = s` keeps it.
- A `let` never has a literal type of its own; an annotation gives one. An annotated `const` has its annotation's type: `const n: Int = 5` is an `Int`.
- Fractional literals alike (Rule 3): `const p = 12.50` is a `12.50`.
- **A decided branch stays unchecked** (§11.1): with `const mode = "dev"`, `if mode == "prod":` is decided, so its branch is neither checked nor run, as a field loop's branches for other keys aren't (§11.2). Dead code is checked once it is live, when the constant changes; surprising, but nothing breaks. Two fractional literal types never decide one (Rule 3).
- **The decided test warns,** "always false" or "always true" (5421), as any decided condition does. Proposal 19's tests that narrowing decides share the message.

### 21. Escapes

- A String's escapes (§3.1), in quotes, templates and `"""`, gain `\r`, `\0` and `\xNN` (two hex digits, a code point below 256), as Python, JavaScript and C have them.
- **`\0` followed by a digit is a compile error:** C and Python read `"\012"` as an octal escape, a newline, where it would silently be NUL then `"12"`.
- An unknown escape stays a compile error. There is no raw string form: a backslash meant as itself is written `\\`, and a regular expression takes its own literal (Rule 23).

### 22. `none` prints as `None`

- `none.toString()` is `"None"`, as Python prints it, so a `T?` is `Stringable` when `T` is: `${x}` with `x: Int?` gives the number or `None`, where it is error 5060 today.

### 23. Regular expression literals

- **`/pattern/flags`** is a `Regex` (§19.2), as in JavaScript: sugar for `Regex{"(?flags)pattern"}` on the existing `regex` module, nothing new beneath it. `/\d+/` is `Regex{"\\d+"}`, `/^ab/i` is `Regex{"(?i)^ab"}`.
- **The pattern is raw:** its text between the slashes goes to the engine unescaped. `\/` is read as a `/`, and a `/` inside `[…]` doesn't end the literal, as in JavaScript: `/[/]/` matches a slash. A backslash pairs with the character after it, as in JavaScript, so in `/a\\/` the backslash is escaped and the `/` ends the literal. It stays on one line and can't be empty.
- **Checked at compile time:** an invalid pattern is a compile error, where `Regex{…}` panics where it is used.
- **Flags:** `i`, `m` and `s`, as the engine's inline flags. `g` is a compile error naming `findAll` and `replaceAll`, since a `Regex` keeps no position and a method chooses one match or all; `y`, `u`, `d` and `v` are compile errors too.
- **Where it starts:** a `/` where an expression can start (after `(`, `[`, `,`, `=`, `:`, an operator or `return`) opens a regex; after an operand it divides, as JavaScript reads it. `//` is one token, never an empty regex (Rule 6). In brackets, a line starting with a glued `/` opens a regex item, and one starting with `/ ` continues the item before it, indented deeper (Rule 5).
- `Regex`'s home is `regex` (Rule 4), and `regex` is loaded in every program, as `time`, whose types every duration literal has, `json` and `lifetimes` are: a literal needs no import, and its methods are found through its home.
- The methods stay the regex's, receiving the text: `/\d+/.replaceAll(s, "#")`, `/x/.test(s)`; JavaScript's `s.replace(/x/, y)` is a type error, `replace` on a `String` taking a `String`.

### 24. A struct called as a function

- **`x(args)`** on a value whose type is a struct or shared struct, not a function type, calls `op_call(x, args)`, found beside the type as an operator's function is (§13.1), as Python's `__call__`, C++'s `operator()` and Kotlin's `operator fun invoke` do. So a call can be generic, overloaded, or take named arguments and defaults, which a function value can't (§6.4).
- **A deferred call reaches it** (§6.5): `hold start(job)` gives `op_call`'s function-typed parameter the call, as a method's would.
- **It stays a struct, not a function type:** it fits no `fn(…)` parameter; `fn(x): hold(x)` wraps it. A field holding one is called as a function-typed field is (§6.4): `self.hold(e)` calls it, and is ambiguous beside a method `hold` taking `self`, as a function-typed field is. No trait names `op_call`, since its signature is any; generic code takes a function type.
- A type name stays a conversion: `Holder(x)` calls `Holder.from` (§8.4), as types are PascalCase and values camelCase (§2.2).

## What changes in behaviour

| Rule | Code | Today | Proposed |
| --- | --- | --- | --- |
| 2 | `xs.any(fn(x): x > 0)` | error 5214: `Array<Int>` has no field or method 'any' | calls `some`, with a hint; `ista fmt` writes `xs.some(…)` |
| 2 | `@AliasFor{"some"}` on a header whose signature isn't one of `some`'s | error 2001: a header needs a body | a compile error naming the overloads |
| 2 | `@AliasFor{"slice"} fn sub(self: String, start: Int = 1, …)` | error 2001: a header needs a body | a compile error: an alias takes its target's defaults |
| 2 | `futures.some(fs)` | error: no `some` in `futures` | calls `futures.any`, with a hint; `ista fmt` writes `any` |
| 2 | `m.set("a", 1)` | error 5214 | stores the entry, with the warning "write m[k] = v" |
| 2 | `xs.unique()` | error 5214 | the items, each once |
| 2, 7 | `xs.slice(1, 3)` | the items at 1 and 2 | the same, with the warning "write xs[a..b]" |
| 3 | `fn g(x: Float) -> Float: x` then `g(2)` | error 5001: expected `Float`, found `Int` | `g(2.0)` |
| 3 | `let n = 2; g(n)` | error 5001 | unchanged: `g(Float(n))` |
| 3, 20 | `const rate = 2; g(rate)` | error 5001 | `g(2.0)`: a `const` of a literal type converts |
| 3 | `[1, 2.5]`, `if c: 1 else: 2.5` | error 5001 | `Array<Float>`, `Float` |
| 3 | `const xs: Array<Float> = [1, 2.5]` | error 5001 | `[1.0, 2.5]` |
| 3 | `[[1], [2.5]]` | error 5001 | `Array<Array<Float>>` |
| 3 | `const x: Float \| Decimal = 1.5` | the `Float` member | a compile error asking which |
| 3 | `const d: Decimal = 12` | error 5001 | `Decimal(12)` |
| 3 | `const d: Decimal = 12.50` | error 5001 | the decimal `12.50` |
| 3 | `price + 1.5`, `price: Decimal` | error 5001 | adds the decimal `1.5` |
| 3, 20 | `const p = 12.50` then `const b: Decimal = p` | error 5001: a `Float` never becomes a `Decimal` | the decimal `12.50` |
| 3, 20 | `const p = 12.50` then `let q = p` | `q` is a `Float` | unchanged |
| 3, 20 | `p == q`, `const p = 0.1`, `const q = 0.1000000000000000055511151231257827` | `true` | unchanged: computed, never decided |
| 3 | `case 2:` against a `Float` | warning 5422: no value reaches the case, so it never runs | matches `2.0` |
| 3 | `x == 1`, `x: Float` | warning 5421: always false, and the branch is dropped | compares with `1.0` |
| 3 | `const j: Json = 2` | the `Int` member | unchanged |
| 4 | `s.trim()`, `trim(s)` with no import | error 5214, 5103 | call `strings.trim`, found through `String`'s home |
| 4 | `export trim, split from 'strings'` | error: no `export` | re-exports both |
| 4 | `export Instant from 'time'`, then `Instant` used in that module | error: no `export` | error: `Instant` isn't imported there |
| 4 | `size("abc")`, `size<T is Sized>`, `Sized` requiring `length` | `String` meets it through the prelude's `length` | unchanged, through `strings`' `length` |
| 5 | `ista fmt` on `[1 ⏎ -2]`, `(a ⏎ -b)` | `[1 ⏎ -2]`, `(a ⏎ -b)` | `[1, ⏎ -2]`, `(a, ⏎ -b)`: the same items, shown |
| 5 | `[1 ⏎ - 2]`, `- 2` at the item's indentation | `[1 - 2]` | compile error |
| 5 | `(a ⏎     - b)` | `a - b` | unchanged |
| 6 | `-7 % 3` | `2` | `-1` |
| 6 | `-7 // 2` | `-4` | compile error naming `math.div` and `math.floorDiv` |
| 7 | `xs[1..100]` on 3 items | panics | `xs[1..3]` |
| 7 | `xs[-3..]` | panics | the last three items |
| 7 | `xs[-1]` | panics | the last item |
| 8 | `math.round(2.5)` | `2.0` | `3.0` |
| 9 | `for i in 3..:` | panics: "Iterating needs a range with both ends" | counts up until `break` |
| 11 | `xs.at(0)?` in a function returning `Int?` | error: `?` takes a `Result` | the item, or returns `none` |
| 11 | `n?`, `n: Int` | error: `?` takes a `Result` | error: `?` on a non-optional, as `n ?? 0` is |
| 18 | `_ = defer log(x)` | runs at the block's end | error: no `defer`; `hold onExit log(x)`, with `hold` where the run should end |
| 18 | `_ = start()` | holds the future until the block ends | compile error naming `await`, keeping, `drop` |
| 18 | `const (f, _) = pair`, its second a future | holds it until the block ends | compile error, as `_ =` |
| 18 | `for _ in futures: …` | holds each until the iteration ends | ignores each: the array owns them |
| 18, 24 | `hold start(job)`, `hold` from `holder()` | error: `hold` is a modifier | kept until `hold` is released |
| 18 | `const hold = holder()` then `hold start(job)` in ista code | error 5616 (written `hold.it`): a simple holder given an ista future | an ista holder: its use decides its mark (proposal 21) |
| 18 | `hold onExit log(x)` | error: `hold` is a modifier | logs when `hold` is released |
| 18 | `hold onExit close(file)`, `close` giving a `Result` | error: `defer` takes a `Unit` call | still an error: the cleanup says what happens to a failure |
| 18 | `holder()`, `start(job)`, `onExit(…)` with no import | error 5103 for `holder` | found through the prelude's re-exports |
| 24 | `x(1)`, `x` a struct with an `op_call` | error: not a function | calls `op_call(x, 1)` |
| 18 | `_ = audit.record(e)`, a `Result` holding no disposable | holds it until the block ends | discards it |
| 18 | `hold _ = runJob(job)` in a loop | held until the function ends | `hold runJob(job)`, `hold` declared at the function's top |
| 18 | `hold(batch) _ = start(job)`, a block label | held until `batch` ends | no block labels: a `holder()` declared in the block |
| 18 | `drop audit.record(e)` | discards | error: `drop` takes a variable; `_ =` ignores |
| 13 | top-level `const s = Source.Git("u", "v1")` | error 5026 | an enum constant |
| 14 | `const t = """a ⏎ b"""` | error: a docstring stands only first in a body | `"a\nb"`; `ista fmt` writes a template |
| 14 | `fn help() -> String:` over an indented `"""Usage"""` alone | error: an empty body | unchanged: it is the docstring |
| 15 | `case limit:` with a top-level `const limit` | binds a new `limit` | compile error naming the guard |
| 16 | `json.parse<Config>("{}")`, `Config` with `retries: Int = 3` | fails: missing field | `Config{retries: 3}` |
| 16 | `json.parse<C>("{}")`, `C` with `x: Int \| None` and no default | fails: missing field | `C{x: none}` |
| 17 | `s._secret`, `s["_secret"]` outside the declaring module | reads the field | compile error |
| 20 | `const s = "draft"` returned as a `Status` | error 5001 | checks |
| 20 | `const mode = "dev"` then `if mode == "prod": deploy()` | compiles, and runs the test | warning 5421: always false; the branch is unchecked |
| 21 | `"a\rb"`, `"\x41"` | error 1003 | a carriage return, `"A"` |
| 21 | `"\012"` | error 1003 | still an error, naming the octal reading |
| 22 | `${x}`, `x: Int?` holding `none` | error 5060 | `"None"` |
| 23 | `s.replace(/\d+/g, "#")` | error: no regex literal | error naming `replaceAll` |
| 23 | `/\d+/i.test(s)` | error | a case-insensitive `Regex` |
| 23 | `/[/]/` | error | a `Regex` matching `/` |
| 23 | `/a\\/` | error | a `Regex` matching `a\` |
| 5, 23 | `[ ⏎ /a+/ ⏎ /b+/ ⏎ ]` | error | two regexes; `ista fmt` writes the `,` |
| 23 | `/a(/` | error | a compile error: an invalid pattern |
| 19 | `fn add(x: Int, y: Int)`, `fn compare(a: Int, b: Int)` | error 5105, then 5003 at every `+` | ordinary functions |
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
- An `Int` computed at run time into a `Float` or `Decimal`, a `Float` into a `Decimal`, or anything into an `Int`: those still convert explicitly (§8.4).
- A raw string literal.

**Lost.** Rules 2–4, 11, 13 and 14 take over forms that are errors today, and Rule 16 decodes that fail today. These change the meaning of code that compiles today (greenfield: no compatibility is kept): `%` on negative operands and `//` (Rule 6), slices out of range, negative positions and `round` at a tie (Rules 7, 8), open ranges in loops (Rule 9), `x == 1` on a `Float` and a fractional literal where `Float | Decimal` is expected (Rule 3), and a decided condition now warning (Rule 20). These stop compiling: a spaced operator line at its item's indentation in brackets (Rule 5), a local function clashing with a home module's (Rule 4), a pattern binding over a top-level constant (Rule 15), a `_` field named outside its module (Rule 17), and Rule 18's removed forms: `_ = e` on a disposable, `hold let`, `hold const`, `hold(name)`, block labels, `defer`, `drop e`. `slice` warns.

## Spec changes

- **§4.1, §4.2.** A compile-time integer built as a `Float` or `Decimal` where one is expected, a step in checking, values never; literal types joining before values are built, nested ones included; a literal where `Float | Decimal` is expected asking which.
- **§3.1, §4.3.** A `.` literal as a `Decimal`, an operator's operand included; fractional literal types, one per exact decimal, deciding no test; the exactness rule for integers; `"""…"""` as text (and §2.3's escapes, and a body that is only one staying its docstring).
- **§2.1.** A spaced `-`, `*`, `&`, `..`, `..=` or `/` line continues its item only indented deeper; the formatter writes the `,` before a glued one.
- **§8.4, §19.3.** A range is iterable with a start alone.
- **§5.1.** Enum values in constants.
- **§10.2, §8.4, §3.4.** `%` truncating; `//` and `FloorDivisible` gone, `Remaindering`; `math.div`, `math.floorDiv`; clamping slices and negative positions; `==` reading an integer literal as Rule 3 does.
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
- **§3.1, §8.4, §19.3.** `none.toString()` is `"None"`; a `T?` is `Stringable` when `T` is.
- **§6.3.** Overload choice takes an integer literal as an `Int` first.
- **§19.3.**
  - The `Array<T>`, `String` and `Map<K, V>` method lists name their aliases, `Array`'s `unique()`, `Map`'s `set(k, v)` and `slice`'s warning.
  - `Map`'s and `WeakMap`'s `includes` become aliases of `has`; `futures` gains `some` and `every`.
  - A single index counts a negative from the end.
- **§11.3.** Literal patterns take Rule 3's typing.
- **§5.5.** The prelude declares `AliasFor` and `Warn`. **Where** says both apply to functions, with Rule 2's meaning, an alias writing no defaults.
- **§11.3.** A bare name over a top-level constant is a compile error (its "compared through a qualified name or a guard" sentence goes).
- **§17.4, §5.2.** A missing field takes its default; one without a default reads `none` where its type holds `None`; `@JsonSkip` reads back the default first.
- **§5.2, §13.1, §5.4, §5.3, §11.2.** `_` fields private to their type's module; field loops and `keyof` still reach them.
- **§11.1.** A decided condition warns.
- **Cheat sheet:** `@AliasFor{"some"}` beside the other annotations, `xs[-1]`, and `onExit`.

## Implementation notes

The research behind these notes is in `docs/work/familiar-forms/research.md` and its `research-raw/` reports.

1. **`@AliasFor` and `@Warn`.**
   - **Declaring them:** the prelude declares both structs. Annotation placements (`checker/rules/annotations/`) allow them on functions, and a header without a body, error 2001 today, is accepted only under `@AliasFor`.
   - **Aliases:** an alias with a default is an error. The checker resolves an alias to the target overload whose signature equals its own, once per declaration, and records it. A call or a value naming the alias reads that record. Resolution, witnesses and lowering then see the target, so no second function exists to lower. `Map.includes`'s body calling `has` goes.
   - **Alias sites:** the checker records each use of an alias as a site with the target's name, only where that name reaches the same function at the use. Today `ista fmt` and the language server's formatting format a tree alone; they come to check the module, then hand those sites to the formatter as renames to apply while printing, as data, since the formatter imports no checker. The formatter's API without a program has no sites and renames nothing; a module that fails to check gives the sites that resolved. The quick fix (a new code-action provider in `editor/lsp/providers/`) and the hint read the same sites.
   - **Warnings:** a call or value of a `@Warn` function reports the new warning with the struct's message, from the one place a call's target is recorded (`judgedCall`, and function values), so calls, method calls, operators and values all warn.
   - **The std additions:** `unique`, `set` and `slice`'s warning are std code (`stdlib/prelude/`).
2. **Numbers known at compile time into `Float` and `Decimal`.** A step in checking, so fitting doesn't change: the check of a literal and of a literal-typed `const` reads the expected type, and nothing in `types/fitting/` converts. Literal types join before values are built, a rule of proposal 21's one join, so `[[1], [2.5]]` checks its items against `Array<Float>`.
   - **Checking:** the literal's check (`checker/constructs/expressions/literals/literals.ts`, `literal-types.ts`) reads the expected type through `types/fitting/expected.ts`, which already decides the member a value goes into. `literalOrBase` (`types/unions/unions.ts`) is the one home of a literal's type.
   - **Fractional literal types:** a `FloatLiteral` keeps its digits (the scanner keeps only `Number(text)` today), so a `12.50` can become the exact `Decimal`; its type is keyed by the decimal in `Decimal`'s normal form, through the std seam (note 8).
   - **Choosing:** overload choice (`resolution/`) ranks a value taken as it is above one converted, so the prelude's mixed `add(Int, Float)` and its kin don't tie; a type argument inferred from a literal stays `Int`.
   - **Values:** computation (`rules/computation/`) and lowering emit a `Float` constant, or the `Decimal` that `Decimal(n)` builds, both known at compile time. `Decimal`'s normalization reaches compile time through the std seam (note 8), so it keeps one home.
   - **Patterns and `==`:** literal patterns (`constructs/patterns/matching.ts`) and the comparison take the subject's number type.
3. **Patterns over constants, JSON defaults, `_` fields.**
   - **Constants:** the binder already resolves what a bare pattern name would shadow; a top-level constant there is the new error.
   - **Defaults:** a struct literal's left-out defaults are known at compile time: the call passes each `omitted`, and the struct's entry computes it in its prologue. A decoder learns only at run time which keys are missing, so the Definition gains an argument that may be omitted at run time, through the same prologue, and the two never differ. This changes a persisted format: `definition/`, codegen and `docs/arch/definition.md`.
   - **`_` fields:** one resolution of a field named in source, which every named use goes through (access, literal, pattern, place, key, keyed index, completion) and which alone checks privacy, reusing the `_` rule for top-level names. Field lookup runs through seven helpers today, and a check called from each would be forgotten by the next. Field loops, `keyof` and decoding keep their own path, which never checks.
4. **Home modules.** Primitives leave the binder's outermost scope for declarations in `strings` and `math`. One reader of a module's exports, re-exports included, replaces the 7 places that read them directly. The clash check shares `declaringModule` with argument-dependent lookup. A primitive's functions move with it (about ten declarations, with their natives' keys), so witness search finds them through the home with no prelude exception; the prelude and `strings` import each other.
5. **Regex literals.** The scanner decides a `/` by the token before it, as JavaScript's does, so it stops being context-free: its banner and `docs/arch/architecture.md` say so. The VS Code grammar sees no previous token and approximates. `//` is scanned as one token before that decision. The checker checks a pattern through the std seam (note 8), so re2js keeps its one home in `stdlib/regex` and the checker imports no std. `regex` joins the std modules every program loads (`ProgramOptions.roles`).
6. **Explicit lifetimes.**
   - **`holder`, `onExit` and `start`** are std code (`.ista`) in `lifetimes`, beside `Holder` and `Deferred` (today's `defer` leaves the prelude for it), and the prelude re-exports them (Rule 4's `export … from`); `onExit`'s disposable is today's `Deferred`.
   - **Must-use:** the one check (`rules/disposal/must-use.ts`, reading `types/properties/held.ts`) gains the `_ =` error, so it uses its definition of holding.
   - **Removed:** the `hold` modifiers, `hold(name)`, block labels and `defer`, from parser, checker and lowering.
7. **Tests** (fast-check, beside the code):
   - an alias and its target give the same call and value, and formatting a module with alias uses gives the module the target names would have given, a commute law (test/AGENTS.md);
   - a `@Warn` function warns at every kind of use, and calling it gives what calling it unannotated gives;
   - `g(n)` for a literal `n` equals `g(Float(n))` over generated integers within ±2⁵³, and is refused beyond them where the nearest `Float` changes the value; the same for `Decimal`, unbounded;
   - decoding the JSON of any value with defaulted fields left out gives the value a literal leaving them out builds;
   - every row of the behaviour table.
8. **The std at compile time.** Two rules need a std function while compiling: Rule 23's pattern check (re2js's `compile`) and Rule 3's `Decimal` normal form. Every compile result is cached on the `Program`, so both go in one required member of `ProgramOptions` (`compiler/program/program.ts`), beside `roles`, which every app building a program fills (the CLI, the language server, tests); a function handed in beside the program would escape that caching.

## Decisions (the human's)

1. **Moved to proposal 19** (narrowing), as its decision 1: a `let` doesn't narrow.
2. **Aliases are declared by `@AliasFor`, which the formatter rewrites, and `@Warn` warns at every call.** Both are function annotations, in place of an alias list carried by the target.
3. **Every alias in the table goes in.**
4. **`unique()` and `set(k, v)` are added,** `set` under a `@Warn`.
5. **An integer literal is a `Decimal` where a `Decimal` is expected.** (Superseded by 26.)
6. **An integer literal pattern matches a `Float` or `Decimal` subject.**

Decided 2026-11-19, from the traps of the 2026-11-18 spec audit (its T-numbers; the open ones remain in `docs/review/spec-audit-2026-11-18.md`). Where the review changed the human's first wording to keep the language consistent, the change follows the decision.

7. **T6: an `Int` fits a `Float`** (Superseded by 26.) (Rule 3), superseding decision 5's literal-only rule. Review: `Decimal` too, comparisons exact, the exactness error kept for literals, decimal literals read from their text.
8. **T5: std methods on built-in types need no import** (Rule 4), by a general rule: primitives are declared in their home modules (`String` in `strings`), the prelude re-exports them with `export … from` (a re-export any module may write), and argument-dependent lookup finds their functions. No exception names a module or the prelude.
9. **T8: a leading `-` marks an item only in an indented value's listing** (Superseded by 22.) (Rule 5); in brackets a line starting with an operator continues the item.
10. **T9: `%` as the majority** (Superseded by 25.) (Rule 6). Review: `//` stays Python's floor division, the only language with that operator; the two stop being a pair, and `math.mod` gives the floored modulo.
11. **T10: slices clamp** (Rule 7). **T11: rounding as the majority** (Rule 8), `HalfAwayFromZero`. **T12: open ranges iterate** (Rule 9): today they panic.
12. **T17: `?` on optionals** (Rule 11). T16, variant facts, moved to proposal 19 with Rule 10.
13. **Moved to proposal 20** (trailing lambdas), as its decision 1: T18, deferred calls with a block form. Its `defer` part stays here: the rename to `finally` is superseded by decision 30.
14. **Enum values in top-level constants** (Rule 13), which proposal 18's manifest needs.
15. **T28: `"""…"""` is text, rewritten to a template by the formatter** (Rule 14). Review: Python's escapes, docstrings included, so the token has one meaning.
16. **Kept as they are:** T13 (half-open ranges, as Rust and Python), T23 (`UserId{id}` is the field shorthand, as Rust's; braces taking a value by position is Go's form, while Rust, Kotlin, Scala, Swift and Python build one-field types by a call), T31 (`5d` is 120 hours, as Java's `Duration.ofDays`, Kotlin's `days` and .NET's `TimeSpan` count a day; calendar days differ only across a change of offset, where `DateTime.addDays` keeps the wall-clock time).
17. **T15: a pattern binding over a constant is a compile error** (Rule 15). Review: top-level constants only, in `case` and `is` patterns; locals stay shadowable and parameter patterns untouched, as every language with patterns binds over locals.
18. **T20: decoding fills defaults** (Rule 16). Review: a `T?` field with a default reads it when missing and `none` from `null`; `@JsonSkip` reads back the field's default first.
19. **T30: `_` fields are private to the module declaring their type** (Rule 17). Review: keys too, `s["_x"]` and a `_` key through a keyed `index`; a test module importing it may name them, as it may a `_` top-level name; variants' and shared structs' fields alike; privacy is of names, so `==`, JSON, persistence and field loops still reach every field.
20. **T1–T3: explicit lifetimes** (Superseded by 31.) (Rule 18). Every disposable is consumed, kept or dropped, block first, longer when declared. `_ =` discards, and is an error on a disposable. `@Guard` only lifts the must-use error, making a bare statement a hidden variable; `hold`'s `Held` carries it. `hold` is a deferred-style function calling its lambda at once, any value, async blocks included; `fn.hold` and `label.hold` store into the scope's hidden variable; `fnName.onExit` is a std method (decision 30). `drop` takes a variable. A scope's end cancels, never waits: fire-and-forget would outlive a function an upgrade resets. Review: the lambda isn't kept by `Held` (its captures would outlive their variables unseen). Its `g expr` taking any expression moved to proposal 20.
21. **Moved to proposal 20** (trailing lambdas), as its decision 1: deferred calls and blocks are lambdas.
22. **T8 reversed** (Rule 5), superseding decision 9: §2.1's glued-or-spaced rule stays; a spaced operator line continues only indented deeper, else it is an error; the formatter writes the `,` before a glued one.
23. **Operator and runtime functions are `_` names** (Superseded by 32.) (Rule 19), so a user's `add` or `compare` clashes with nothing. A clash with a function a type's home module provides is reported at the declaration (Rule 4).
24. **`_` requirements and `implements`** (Superseded by 32.) (Rule 19), extending decision 23: `_` functions are private, methods and operators alike, keeping the `_add` spelling. A trait's `_` requirement is met only by a type whose own declaration says `implements` it, which closes a dummy trait reaching private functions; `implements` otherwise checks a structural conformance, as TypeScript's does. Operators on concrete types go through the conformance. Review: only the type's declaration may name its traits (else any module could claim one), and a `_` requirement is called by name only on a value typed by the trait.
25. **`//` dropped** (Rule 6), superseding decision 10's: the rule keeps what most languages do, and only Python has `//`. `math.div` (truncating, with `%`) and `math.floorDiv` (with `math.mod`).
26. **Only compile-time integers convert** (Rule 3), superseding decision 7: a run-time `Int` never converts implicitly, as in Kotlin, Swift, Rust and Go; a literal or literal-typed `const` does, its exactness decided at compile time. The mixed prelude overloads stay. Review: a `const` of a literal type counts, as Go's constants do, so `const rate = 2; scale(rate)` checks as `scale(2)` does.
27. **A `const` keeps its literal type** (Rule 20), widening as TypeScript's does.
28. **Escapes `\r`, `\0`, `\xNN`; no raw string form; unknown escapes stay errors** (Rule 21).
29. **`none` prints as `""`** (Superseded by 33.) (Rule 22).
30. **`defer` removed; cleanup is `fnName.onExit`** (Superseded by 31.) (Rule 18), superseding the `finally` rename: one cleanup point, the function's end, however it ends, with no block-end form. `try { … } finally { … }` as std functions was weighed and dropped: an `await` before it, no `return` out of it, and no awaiting in its cleanup made it read unlike every language's `try`.
31. **Lifetimes are variables and std holders** (Rule 18), superseding decisions 20 and 30's syntax: `@Guard`, `Held`, scopes named by functions or labels, and `fnName.onExit` go. `holder()` gives a `hold` that keeps for as long as it lives, `onExit` is a disposable running its call when released, `start` runs a child at once. Considered: scopes as `&Scope` values (no language references lifetime scopes) and `$` for the current scope (a deferred block's `$` would be the lambda's). Review: no `_x` write-only variables are needed, as anything kept unread goes through a holder; `finalizer` would be `hold onExit`.
32. **Rule 19 withdrawn** (Superseded by 34.), superseding decisions 23 and 24: `implements` added more than it solved (mixed-type operators had no conformance, conditional conformance and shapes had none). Operator functions keep their names, traits stay as they are, and no function is private by its name. A user's `fn add(x: Int, y: Int)` stays the clash it is today. Rule 4's clash at the declaration stays.
33. **`none` prints as `"None"`** (Rule 22), superseding decision 29, as Python prints it.
34. **Operator functions are `op_` names** (Rule 19), after decision 32's withdrawal: the accidental clash was the whole problem, so a name nobody writes by accident solves it with no mechanism. Review: only what a symbol calls; `includes`, `iterate`, `from`, `toString`, `onAwait`, `dispose` keep their names.
35. **Regular expression literals** (Rule 23): `/pattern/flags`, JavaScript's form, as sugar for `Regex{…}`; a raw pattern, checked at compile time. Review: `g` is an error rather than ignored, since `replace` with it would replace one match where JavaScript replaces all.
36. **A struct value can be called** (Rule 24), through `op_call`, so `holder()`'s `Holder` is called as `hold e` while its `op_call` is generic, which a closure can't be (§6.4).
37. **A branch decided by a `const`'s literal type stays unchecked** (Rule 20), as §11.1 has it: dead code is checked once live. Supersedes the compiler fix Rule 20 first named.
38. **`Holder`'s call is `it` until this proposal lands** (Rules 18, 24): `hold.it e` today, renamed `op_call` with Rule 24.
39. **A function value stays simple data** (Rule 18): simple code may pass along and release a closure or `Holder` keeping ista values, since it can't run them.

Decided 2026-11-19 and 2026-11-20, from the plan's questions (their record: `docs/work/familiar-forms/decisions.md`).

40. **A negative position counts from the end** (Rule 7): range bounds and single indexes alike, as in Python; past either end a single index still panics. `slice` stays, under `@Warn` (Rule 2).
41. **`x?` on a non-optional is the error `??` gives** (Rule 11); proposal 19 makes the three of them warnings.
42. **`onExit` keeps refusing a call that doesn't give `Unit`** (Rule 18): a cleanup that can fail says what happens to the failure.
43. **`_` refuses a disposable only as `_ =` and in a destructuring** (Rule 18), where the value is a fresh result.
44. **`==` reads an integer literal as `case` does** (Rule 3).
45. **A decimal literal where an operator's overload expects a `Decimal` is that decimal** (Rule 3); the test asserting the error goes.
46. **Fractional literals have literal types** (Rules 3, 20): a `Decimal` where one is expected, else a `Float`.
47. **A condition a constant decides keeps its warning** (Rule 20).
48. **`/` at a line's start in brackets follows `-`'s rule, and a `/` inside `[…]` doesn't end a regex** (Rules 5, 23).
49. **A body that is only `"""…"""` is its docstring** (Rule 14).
50. **`any`, `all`, `some` and `every` work on arrays and futures alike** (Rule 2), arrays preferring `some` and `every`, futures `any` and `all`; `WeakMap.includes` is an alias of `has`; an alias matches its target when the parameter types, marks and type parameters are equal.
51. **`Map.set`'s reason corrected** (Rule 2): `m[k] = v` calls `op_setIndex`, which isn't meant to be named.
52. **A `const`'s literal type widens only without an annotation** (Rule 20).
53. **`export X from` imports nothing into its module** (Rule 4), as in JavaScript.
54. **A regex literal loads `regex`,** the prelude not importing it, and its pattern is checked through a function the compiler's builder passes in (Rule 23). (Superseded by 60.)
55. **JSON reads any union with `None` as optional** (Rule 16).
56. **Narrowing and deferred calls move out** (2026-11-20): Rules 1 and 10 to proposal 19, Rule 12 to proposal 20, with decisions 1, 12's variant facts, 13 and 21, and decision 20's `g expr` part.

Decided 2026-11-20, from the second review (its record: `docs/work/familiar-forms/second-review.md`) and the type-algebra decisions (`docs/work/done/type-algebra/decisions.md`).

57. **A primitive's functions live in its home module** (Rule 4): `String`'s in `strings`, `Int`'s and `Float`'s in `math`, so trait matching needs no exception for the prelude.
58. **The number conversion is a step in checking, with literal types joining before values are built** (Rule 3), narrowing the rule's "reaches inside other types as the conversion into a union does": a value already built never converts, since an `Int` is a `bigint` at run time and a `Float` a `number`. `[[1], [2.5]]` is an `Array<Array<Float>>`; a literal where `Float | Decimal` is expected asks which.
59. **A fractional literal type is its exact decimal** (Rules 3, 20), in `Decimal`'s one form, and two of them never decide a test.
60. **`regex` is loaded in every program** (Rule 23), superseding decision 54's loading by literal: `json`, the reason given against it, already is.
61. **`holder`, `onExit` and `start` live in `lifetimes`** (Rule 18), with `Holder` and `Deferred`, and the prelude re-exports them.
62. **An alias writes no defaults** (Rule 2): it takes its target's.
63. **`\0` before a digit is an error** (Rule 21), **`//` stays one token** (Rules 6, 23), and **a backslash in a regex pairs with the character after it** (Rule 23).
64. **`ista fmt` on a module that fails to check renames only the alias uses that resolved** (Rule 2).
65. **A holder's mark is decided by use** (Rule 18): `holder()` takes no type argument in ista code either, and proposal 21, which lands before this one, decides any type argument a local's declaration didn't fix by its uses.
