---
description: String, Array, Map and Range semantics and methods, Default, methods on primitives, Shared and WeakRef in brief; read before changing these built-in types
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-11-19
last_updated: 2026-11-23
tags: [language, spec]
---

# 19.3 Built-in types

- **`String`** is a sequence of Unicode code points. Length, indexing, slicing and iteration all count code points. A negative index counts from the end. `s[i]` gives a one-code-point string or panics outside either end, while `s.at(i)` gives `none` outside. Some emoji contain several code points. Use `strings.graphemes(s)` for user-perceived characters.
- **`Array<T>`** is an ordered, growable sequence indexed from 0, like a JavaScript array, with JavaScript's method names: `length()`, `push(x)`, `pop()` (a `T?`), `at(i)`, `slice(start = 0, end = none)`, `indexOf(x)` (`-1` when absent), `includes(x)`, `lastIndexOf(x)`, `reverse()` (in place), `flat()` on an `Array<Array<T>>`, and `join(separator)` on an `Array<String>`. Methods taking a function are `map`, `filter`, `flatMap`, `find` and `findLast` (a `T?`), `findIndex` and `findLastIndex` (`-1` when absent), `some`, `every`, `reduce(f, initial)`, and `sort()` on a `Comparable` `T` or `sort(order: fn(T, T) -> Int)`, which sort in place and keep equal elements in order. Since `for` iterates, a spread concatenates and assigning to a range splices, arrays have no `forEach`, `concat` or `splice`. A negative index counts from the end for reads and writes. Outside either end, `xs[i]` panics and `xs.at(i)` returns `none`. A range slices the array (§10.2). `xs.slice(start, end)` selects the same span as a forward range with that exclusive or omitted end.
- **`Map<K, V>`** maps keys to values and compares keys with the built-in `==`, so a key holding a NaN can be stored but is never found again. `m[k]` panics on a missing key; `m.get(k)` returns `V?`. Its methods are `size()`, `get(k)`, `has(k)` and `includes(k)`, the same test, which `in` calls (§10.2), `delete(k)` (whether it held `k`), `keys()`, `values()` and `entries()`, and `Map.groupBy(items, key: fn(T) -> K) -> Map<K, Array<T>>` groups an array's items by key, keeping their order. A map keeps its entries in the order their keys were first set, as JavaScript's and Python's do: setting a key it holds keeps the entry's place, a new key goes last, and `delete` removes the entry. It iterates, lists `keys()`, `values()` and `entries()`, and spreads in that order. Two maps are `==` when they hold equal values for equal keys, whatever their order.
- **`Range`** is a sendable struct with `start: Int?`, `end: RangeEnd` and `step: Int = 1`. Its endpoint is the prelude variant `Open`, `Exclusive(value: Int)` or `Inclusive(value: Int)`. Thus `0..=2` and `0..3` visit the same integers and are distinct values and map keys. The derived JSON for `0..=-1` is `{"end":{"_type":"Inclusive","value":-1},"start":0,"step":1}`. A range retains its written bounds when passed, saved or decoded. Each consumer interprets them in its domain.
- **Iteration and membership** use absolute integers. Beginning at its start, a range advances by its step, stopping before an exclusive end or after an inclusive end in that direction. It includes the end only when a step lands on it. An end in the opposite direction gives an empty range. With a start and an open end, iteration continues until control leaves the loop: `for i in 3..:` counts up, `10.. by -1` counts down. Iteration without a start panics. Membership with an open start extends without bound and needs a step of 1 or -1. Using a range with step zero panics.
- **`Array<T>`**, **`Map<K, V>`** and **`T?`** satisfy `Default`: `Array.default()` and `Map.default()` are empty, and `Optional.default()` is `none`.
- Methods on primitives are ordinary functions whose `self` is a primitive, such as `"abc".indexOf("b")` or `2.toString()`.
- **`Shared<T>`** is the prelude's shared struct of one value (§5.4).
- **`WeakRef<T>`** refers to a disposable value without holding it (§16).
- Bracket reads on strings, arrays and maps use their `op_index` overloads. Array and map writes use `op_setIndex` (§10.2).
