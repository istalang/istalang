---
description: operators as functions and traits, operators a type records rather than decides, shared-struct access, comparison chains, membership, keyed indexing and members, slicing, equality, powers, bitwise operators, mixed-type operators; read before changing operators
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-11-19
last_updated: 2026-12-25
tags: [language, spec]
---

# 10.2 Operators

An operator is sugar for a named function: `a + b` calls `op_add(a, b)`. On concrete types, the call is resolved by the same overload rules as any other function (§6.3), so mixed types work, as in `op_add(left: Time, right: Duration) -> Time`. Generic code can use an operator when a condition on the type provides its function, whether through `Addable` or any other trait that requires `op_add` (§8.2). On primitives, the operators are built in.

| Operator | Function | Trait |
| --- | --- | --- |
| `a + b` | `op_add` | `Addable` |
| `a - b` | `op_subtract` | `Subtractable` |
| `a * b` | `op_multiply` | `Multipliable` |
| `a / b` | `op_divide` | `Divisible` |
| `a % b` | `op_remainder` | `Remaindering` |
| `-a` | `op_negate` | `Negatable` |
| `a ** b` | `op_power` | `Powerable` |
| `a & b`, `a \| b`, `a ^ b`, `~a` | `op_bitAnd`, `op_bitOr`, `op_bitXor`, `op_bitNot` | `Bitwise` |
| `a << n`, `a >> n` | `op_shiftLeft`, `op_shiftRight` | `Shiftable` |
| `<`, `<=`, `>`, `>=` | `op_compare` | `Comparable` |
| `x(args)` on a struct value (§6.2) | `op_call` | |
| `x[k]` | `op_index` | `Indexable` |
| `x.k`, where `x`'s type has no member `k` | `op_index(x, "k")`, through a keyed `op_index` | |
| `x[k] = v` | `op_setIndex` | `IndexAssignable` |
| `x.k = v`, where `x`'s type has no member `k` | `op_setIndex(x, "k", v)`, through a keyed `op_setIndex` | |
| `==`, `<`, `<=`, `>`, `>=`, `and`, `or`, `not`, on a recording type | `op_equal`, `op_less`, `op_lessOrEqual`, `op_greater`, `op_greaterOrEqual`, `op_and`, `op_or`, `op_not` | |
| `for x in c` | `iterate` | `Iterable` |
| `await x`, a `select` case on `x` | `onAwait(x, done)`, `done` the wait's resolver (§15.2) | `Awaitable` |
| `x in c`, `x not in c` | `includes(c, x)` | `Container` |
| `T(x)` | `T.from` | `Convertible` |

**Shared structs.** `*x` is the value behind the shared struct `x` (§5.4), the anonymous struct of its fields (§5.2), so it fits wherever that anonymous struct is expected, and `*x = v` writes it, for every copy of the handle, from any value of the anonymous struct. `x->f` is `(*x).f`: a field of that value, read or written, as in C. Writing a part (`x->name = "Y"`, `x->count += 1`) changes it in the value as it is when the write happens: the value is read, the part stored into it and the value written back, all at once. So whatever changed another part meanwhile stays changed, such as a call on the right of `x->count += f()` writing `x->label`, and `x->count += v` writes exactly what `x->count = x->count + v` writes. An element of an `Array` or a `Map` is written where it is, as a field is; any other container's element written through it is read, changed and written back the same way (§7.3). `x?->f` reads through an optional shared struct, as `?.` does (§10.4). Both are built in and work only on shared structs, a union of them reading a field every member names (§4.2) and a type parameter within one reading through its bound (§8.5), so they call no function and can't be overloaded. A `const` shared struct stays writable, since writing through it changes what is behind the handle, not the handle.

```ista statements
const u = new Account{name: "Ares", email: "a@x"}   # a shared struct (§5.4)
u->name = "Ares K"          # writes through: every alias sees it
const snapshot = *u         # a plain copy of the fields
const alias = u             # the same handle; alias == u
accounts[0]->name = "Y"     # -> works on any expression
const next = head->next?->value   # Int?: none when head->next is none
```

All four comparisons go through a single `op_compare(left, right) -> Int` (negative, zero or positive), so they can never contradict each other.

**Recording operators.** A type may give comparisons and logic another meaning: building something, as an SQL condition, rather than deciding.

```ista
struct Expr<T> { text: String }

fn op_equal<T: Stringable>(self: Expr<T>, value: T) -> Expr<Bool>: Expr{text: `${self.text} = ${value}`}
fn op_or(self: Expr<Bool>, other: Expr<Bool>) -> Expr<Bool>: Expr{text: `(${self.text} or ${other.text})`}
fn op_not(self: Expr<Bool>) -> Expr<Bool>: Expr{text: `not ${self.text}`}

fn condition(id: Expr<Int>, age: Expr<Int>) -> Expr<Bool>: id == 3 or age != 30   # (id = 3 or not age = 30)
```

- **A recording type** is a struct or an enum whose own module declares any of the eight functions of the table taking it by value first. On it none of these operators keeps its built-in meaning: one the module doesn't declare for it, or not for the other operand, is a compile error, never a comparison of its fields. Declaring one for another module's type, for a type parameter, a union or a `&` is an error, so no import changes what `==` means for a type; and only the functions of the type's module are chosen among.
- **Its result is a type no `Bool` fits,** not `Bool`, `Bool | X`, `any(X)` or a bare type parameter. So an operator giving a `Bool` always decides, and a recorded value as the condition of an `if` or a `while` is a type error. A custom ordering stays `op_compare`.
- **Comparisons.** Where the left operand's type records, its function is called with both; else, where the right's does, the comparison is read from there: `3 == c` is `c == 3`, and `18 < c` is `c > 18`. Both operands are evaluated once, the left first, either way. `a != b` is `not (a == b)`, and an operand written as a literal is read as one (§4.3). A chain is its links joined by `and`, so it records where they do.
- **`and` and `or`** go by their left side. A `Bool` decides as it always does: `flag and c` is `false`, or `c`, evaluated only where `flag` holds and reading the facts `flag` teaches (§11.3), so its type is `Bool | Expr<Bool>`. A recorded value calls its function on both sides, both evaluated, neither teaching the other a fact. A value that may be either, as in `(flag or c) and d`, does as the one it is when the program runs, and `d` reads what holds in both cases. So a filter may be left out: in `team == none or it.teamId == team`, the right side reads `team` as present. `flag or c` is never turned into `c or flag`, which would evaluate `c` where `flag` says it means nothing. A name an `is` binds on the right of a recorded value can't be read past that `and`, which goes on whether or not it matched.
- **`not`** of a value that may be either does as the one it is, too.
- **Any other union** holding a recording type isn't one. `==` compares it with `none` alone.
- **In generic code** `==` on a type parameter compares, whatever type it stands for, since it records only where the type is known to: `xs.includes(e)` on an array of recorded values compares their fields. So does `==` on a value only holding recorded ones: `[a] == [b]` is a `Bool`. Nothing warns of either. A pattern compares nothing with a recorded value, either: `is C{c == e}` is an error.

**Chains.** Comparisons in a row chain as in Python: `a < b <= c` is `a < b and b <= c`, and any mix of `<`, `<=`, `>`, `>=`, `==`, `!=`, `in` and `not in` chains the same way, each operand compared with the next, so `0 < x in xs` is `0 < x and x in xs`. Every operand is evaluated at most once, in order, and evaluation stops at the first comparison that fails; each comparison is checked as it would be written alone. A misreading of `x < y == flag` as `(x < y) == flag` fails to check, since it compares `y` with a `Bool`; parenthesize to mean that. `is` doesn't chain, since a pattern follows it.

**Membership.** `x in c` calls `includes(c, x)`, which gives a `Bool`, or a value of a recording type, which `x in c` then gives, and `x not in c` is `not (x in c)`. An `Array` includes its elements, compared by `==`; a `Map` its keys, as `has` says; a `String` its substrings; and a `Range` the ints it reaches (§19.3).

**Upcasts.** `x as T` is `x` read as the type `T`, as in Swift and Kotlin: `x` must fit `T` (§4.1), is converted into it as an argument of type `T` would be, and the value is of type `T` whatever narrowing knows of `x` (§11.3). So `x as Int?` reads a `let x: Int? = 5`, which reads as an `Int`, at the type written for it. It never narrows: `"a" as Int?` is an error, and so is `x as Int` for an `x` that may be `none`; `x!`, `??` and `is` take a value apart (§10.4, §11.3). The type reads as far as the type grammar does, so `x as Int | String` is a union, and a `<` after it opens its type arguments, as in TypeScript, so `(x as T) < y` keeps its parentheses; a `??` after it is the expression's, `x as Int? ?? 0`. A `select` case's `as` binds its future's value (§15.4), so an upcast future there is written in parentheses.

```ista statements
const x: Int? = 5           # reads as an Int: what it is initialized with
const y = x as Int?         # an Int?, whatever x holds
const n = x as Int? ?? 0    # no warning that ?? does nothing
```

```ista
struct Duration { value: Int }

fn op_add(left: Duration, right: Duration) -> Duration:
    Duration{value: left.value + right.value}

fn op_multiply(left: Duration, factor: Int) -> Duration:
    Duration{value: left.value * factor}
```

- **Fixed syntax.** Precedence and associativity are fixed by the language (§10.3). Overloads can't change them, and no new operator symbols can be defined, so parsing never depends on types.
- **Indexing by key.** A struct is indexed by its keys (§5.2), built in like `->` and before any `op_index`: `s[k]` with `k` within `keyof(S)` reads the field `k` names when the program runs, typed `S[K]`. Where `S` declares no `op_index` of its own the brackets expect a key, so `s["region"]` is one; where it does, `s["region"]` calls it, and a value whose type is a key reads the field. A key that is one name, a literal or a member type parameter `K in keyof(S)` (§8.1), names one field, a place as `s.name` is (§7.3): read, written, passed by `&` and the receiver of a method taking `&self`, with nothing copied in or out. Through a key that may name several fields, `s[k] = v` needs `v` to fit every field it may name, each through its own conversion, and a compound assignment reads first, so `s[k] += 1` needs `S[K]` to allow `+`: it does when every field is an `Int`, not for `Int | String`. Neither `&s[k]` nor a method taking `&self` takes one, since the callee could write another field's type. A key's value is a tag of the union of its literals, and each struct type has a static table from that tag to its field's position, so nothing is looked up by name. For fields of types `Decimal` and `Float`, `row[k] = 1.25` and an inferred constant alias of those digits supply either field. So does an expression of type `2`, evaluated once before the key. With `const x: Float = 1.25`, `row[k] = x` is an error because `x` cannot supply the Decimal field. The same holds for a conditional already yielding an ordinary Float (§3.4).
- **Keyed members.** An `op_index` whose key is a member type parameter of String literals, `K in keyof(S)` or `K in "click" | "hover"` (§8.1), is keyed, and member syntax reads through it: `x.k`, where `x`'s type has no field, getter or method `k`, is `x["k"]`. `x[k]` chooses `op_index` as the method call `x.op_index(k)` does (§6.2), `x` giving its type parameters exactly (§8.1), among the `op_index` functions taking `x` and the key by value, a literal key having its literal type where `op_index` takes one, and each key is its own instantiation, so each read has its own type: with `fn op_index<S: { [_]: FormNode }, K in keyof(S)>(self: GroupScope<S>, key: K) -> S[K].Scope`, `data.city` is a `String?` and `data.company` a `GroupScope<Company>`, whose `.size` reads through it again. An `op_index` taking any `String`, as a `Map<String, V>`'s does, is not keyed, so a map has no such members. `x.k(…)` calls the function the read gives, as for a getter (§5.2), and `x?.k` is `x?.["k"]` (§10.4). A name no member and no key serves is a compile error listing the keys. A keyed read is no place, so `&x.k` is a compile error; it is never stored and meets no trait's getter requirement, since which names it serves is known only per instance.
- **Keyed writes.** An `op_setIndex` whose key is such a parameter is keyed too: `x.k = v`, where `x`'s type has no field, getter or method `k`, is `x["k"] = v`, and `x.k += v` is `x.k = x.k + v`. Only the last name of the target is written so: `x.k.f = v` is a compile error, `x["k"].f = v` writing the element back (Indexing, below). A name no key serves is a compile error listing the keys, and a value of another type is one at the value. Overloads may give one key several types of value, `value: S[K]` beside `value: Expr<S[K]>`, and the value written then chooses.
- **Indexing.** `x[k]` calls `op_index(x, k)`, chosen as the method call `x.op_index(k)` is (§6.2), and `x[k] = v` calls `op_setIndex(&x, k, v)`, so assigning through an index needs a `let` binding. An `op_setIndex` may take its container by value instead, `op_setIndex(x, k, v)`, where it holds a handle to what it changes, and then `x` needs none. `x[k] += 1` is sugar for `x[k] = x[k] + 1`. An element of an `Array` or a `Map` is a place like a field (§7.3): `a[i].b = v`, `a[i][j] = v` and `&m[k]` change it where it is, panicking as `op_index` does for a key it doesn't hold, and `x[k] = v` alone still calls `op_setIndex`, which adds a key a `Map` doesn't hold. Any other container's element is no place: `g[i].b = v` reads it with `op_index` and writes it back with `op_setIndex`, and passing it by `&`, or opening an `Array` or a `Map` through it, is a compile error (§7.3). `op_index` is the panicking form; a type can offer a separate safe read that returns an optional, as `Array`'s `at(i)` and `Map`'s `get(k)` do. A `String` has no `op_setIndex`, so `s[i] = x` is a compile error. Such an element is read with `op_index` and written back with `op_setIndex` around the change made to it, and a map literal is built by `default` and `op_setIndex` before it has a value, so none of them may be `async`.
- **Slicing** uses the ordinary `op_index` and `op_setIndex` overloads for a `Range`. An array slice is a copy, no place (§7.3), and a string slice counts Unicode code points. Negative positions count from the end. Resolve a written negative end first, include it for `..=`, then clamp the span to the sequence. Thus `xs[..-1]` leaves out the last item and `xs[0..=-1]` selects all items, including through a saved range. An open forward slice runs from 0 to the length. With a negative step, it runs from the last item to before the first, so `xs[.. by -1]` reverses the items. An explicit `-1` still names the last item. A range facing away from its end selects nothing. Assigning a unit-step slice splices at its clamped start and may change its length, including inserting at an empty span. Assigning any other step replaces exactly the selected positions in order and panics on a length mismatch.
- **Equality is built in.** `==` and `!=` work on every type, and no declaration changes what they decide, only that a recording type's record instead (above): values compare structurally, handles by identity (§7.2), floats as IEEE 754 does (a NaN equals nothing, itself included, so a value holding one is unequal to itself, and `0.0 == -0.0`), and a union's values by their members' types, then the values, as `any` values do (§8.3). This keeps `Map` keys consistent, a union's too. They take two values when either fits the other's type, so `s == name` compares a `Status` with a `String`, or two literals of one base, a constant comparison, so a field loop's key compares with any field's name (§11.2). Sides neither of which fits the other compare only where one is a literal or `none`: their types decide the test where they say, so `u == true` on an `Int | String` is always false, a condition decided by types (§11.1), and each instantiation runs it where they don't, as `t == 5` on a type parameter `T`; `i == s` on an `Int` and a `String` is an error.
- **Integer quotients and remainders.** For `Int` and `Decimal`, `div(a, b)` truncates toward zero and `a % b` takes the dividend’s sign. `floorDiv(a, b)` rounds down and `mod(a, b)` takes the divisor’s sign. Both pairs satisfy `a == q * b + r` for a nonzero divisor. For example, `div(-7, 3) == -2` and `-7 % 3 == -1`, while `floorDiv(-7, 3) == -3` and `mod(-7, 3) == 2`. These functions resolve in the operands’ home modules (§13.1).
- **Powers.** `**` groups to the right, `2 ** 3 ** 2` being `2 ** 9`, and binds tighter than a prefix operator on its right, so `2 ** -1` reads as written. A prefix operator directly on its left (`-x ** 2`) is a syntax error, since languages disagree on whether the sign applies first: write `(-x) ** 2` or `-(x ** 2)`. An `Int` to an `Int` power is an exact `Int`, which a negative exponent can't be, so it panics; any `Float` operand makes a `Float`. `Powerable<E = Self, T = Self>` lets the exponent have a type of its own, as a `Decimal`'s `Int` does.
- **Bitwise operators** work on `Int` only, as on a two's complement of unbounded width, as in Python: `~x` is `-x - 1`, and `>>` rounds toward negative infinity, so `-9 >> 1` is `-5`. A negative shift count panics. A type of a program's own takes `&`, `|`, `^` and `~` through `Bitwise`, and the shifts through `Shiftable`, which a set of flags has no use for.
- **Not overloadable:** `is`, `??`, `=`, `.`, `->`, prefix `*` and `&`, and patterns. `and`, `or` and `not` on a `Bool` aren't either: they short-circuit, and a function call would evaluate both sides. `await` and `select` aren't overloaded either: they wait on any awaitable, through its `onAwait` (§15.2, §19.1).
- **Compound assignment.** `x += y` is sugar for `x = x + y`.
- **Operand types.** A numeric constant may be built to fit an operand (§3.4). Mixed stored operand types work through overloads, for primitives as for a program's own types. The `math` module declares them for `Int` and `Float`, such as `op_add(Int, Float) -> Float`, and `Decimal` declares its own beside it for `Int` only: mixing it with `Float` would bring back the rounding it exists to avoid. Any `Stringable` value appends to a string, on either side, through `op_add<T: Stringable>(left: String, right: T)` and its mirror, so `"Total: " + count` and `count + " items"` just work. Anything else converts explicitly with `T(x)` (§8.4).
