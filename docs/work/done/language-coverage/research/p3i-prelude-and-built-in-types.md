---
description: raw rule-by-rule test-coverage map of spec §19.1 (prelude), §19.3 (built-in types) and the Array/String/Map rows of §19.2's "Standard function aliases", with untested boundaries, test262 peer ideas, spec gaps and misplaced/duplicate tests
status: active
last_updated: 2026-12-15
---

# p3i research: prelude and built-in types

Method: split `docs/spec/19-standard-library/01-prelude.md`, `03-built-in-types.md` and the alias table
at the end of `02-standard-modules.md` into atomic rules; grep `test/conformance/**`,
`src/stdlib/**/*.test.ista`, `src/stdlib/**/*.test.ts` and other `*.test.ts` holding `.ista` text,
reading each hit. Nothing was run. Status: **covered** (accepted, and rejected/boundary where the rule
has one), **thin** (happy path only, incidental, or only in a TS unit/property test), **missing**.

Path abbreviations: `C/` = `test/conformance/`, `P` = `src/stdlib/prelude/prelude.test.ista`,
`S` = `src/stdlib/strings/strings.test.ista`.

Totals: **139 rules: 105 covered, 29 thin, 5 missing** (§19.1: 30/9/1; §19.3 + aliases: 75/20/4).

---

## 1. §19.1 Prelude

| # | Rule (clause) | Status | Evidence |
|---|---|---|---|
| P1 | `extern struct Array<gives T>`: "an Array<Int> is an Array<Int?>" | covered | `C/08-generics-and-traits/01-generics/variance.ista` (array items convert) |
| P2 | `Map<K, gives V>`: "keys invariant: widening them would rehash" (values covariant) | covered | `C/08-…/01-generics/invalid-variance.ista` (map keys invariant), `variance.ista` (map values) |
| P3 | `extern shared struct Slot<T>`: "a handle, not sendable" | thin | only `C/17-…/01-program-structure/invalid-instances.ista` (`spawn slot()` result 5101) and `C/17-…/02-extern-declarations/invalid-externs.ista` (5101 `Slot<Int>` at the host); no negative for a Slot captured by a `sendable` fn or passed to `spawn` |
| P4 | `WeakRef<T: Disposable>` | thin | positive only (`C/16-…/weak-refs.ista`, `live-weak-refs.ista`); no reject of `WeakRef(5)` / `WeakRef<Int>` |
| P5 | `Live`, `Ista`, `type Persistence = Live \| Ista`, "a mark is a type within it" | covered | `K in Persistence` generics across `C/15-concurrency/02-futures-and-resolvers/*`, `C/19-…/01-prelude/awaitables.test.ista`; marks.test.ts / data-kinds tests (unit) |
| P6 | `Future<T, K in Persistence> { type Mode = K }`, "waited on in its kind" | covered | §15.2 files (`C/15-…/02-futures-and-resolvers/*`); `src/stdlib/futures/futures.test.ts` "futures over two kinds is an inference error" |
| P7 | `Resolver<T, K>`: "one wait's one-shot resolver" | covered | awaitables.test.ista "a resolver resolved twice panics" |
| P8 | `Tethered`, `Disposing`, `type Captures`, `Fn<takes Args, gives Result, gives Kind: Persistence = Never, gives Send: Captures = Captures>` | thin | TS only: `src/compiler/parser/grammar/parts/parameter-words.test.ts`, `src/compiler/proposal-8-behaviour.test.ts`, `src/compiler/checker/rules/words/words.test.ts`; no conformance program writes `Fn<…>` with defaults omitted vs written, or relies on `Kind = Never` / `Send = Captures` defaults |
| P9 | `Instance<T>`: sendable, "compared by identity" | covered | P "an instance's handle compares by identity" |
| P10 | `Instance<T>`: "never Encodable" | covered | `C/17-…/01-program-structure/invalid-instances.ista` (5101 at `extern fn report(instance: Instance<Int>)`) |
| P11 | `shared struct Shared<T> { value: T }`, "not sendable (§5.4)" | covered | `C/19-…/01-prelude/shared.ista`; `C/06-functions/04-…/invalid-sendable.ista` (captures `Shared`) |
| P12 | `trait Awaitable<T>` with `type Mode in Persistence`, `onAwait(self, done)`: what `await` and a `select` case wait on | covered | awaitables.test.ista ("an awaitable starts its work only once it is awaited", "…races in a select…", "…implicit conversion") |
| P13 | `onAwait` on `Future`: "the runtime's" | covered | awaitables.test.ista "an awaitable waits on a future through that future's onAwait" |
| P14 | `resolve`: "a second one panics" | covered | awaitables.test.ista "a resolver resolved twice panics" |
| P15 | `tryResolve -> Bool`: "took it?" | covered | awaitables.test.ista "tryResolve says whether it took the value", "tryResolve gives false on a later case resolver…" |
| P16 | `Resolver.of(callback)`: "calls back" | covered | `C/15-…/02-…/callbacks.test.ista`, `future-disposed.ista`, `one-future-disposed.ista` |
| P17 | `Resolver.at(done, position)`: "decides done" | covered | `C/16-…/cold-positions.ista`; awaitables.test.ista "a Resolver.at made for a resolver no longer pending is cancelled at once" |
| P18 | `onCancel(callback)`: "once cancelled" | covered | awaitables.test.ista "a resolver's onCancel runs once another case decides its wait", "an onCancel runs at once when given to a resolver cancelled already"; `C/15-…/on-cancel-after-resolve.ista` |
| P19 | `Slot.create`: "starts empty; a slot is ista data" | covered | `C/15-concurrency/01-slots/slots.ista` |
| P20 | `put`: "waits until empty, then fills" | covered | `slots.ista` ("a put waiting on a full slot fills it once a take empties it") |
| P21 | `take`: "waits until full, then empties" | covered | `slots.ista`, `slot-queue-order.ista` |
| P22 | `read`: "waits until full, keeps the value" | covered | `read-beats-take.ista`, `slot-queue-order.ista` |
| P23 | Slot functions are `ista` (`extern ista fn …`): not callable from live code | missing | no reject of `live fn f(): Slot.create<Int>()` or a live `s.put(1)` found (5951 in `C/18-testing/00-testing/invalid-suites.test.ista` is a different rule) |
| P24 | `WeakRef.from`: "WeakRef(x): the one weak handle to x" | covered | `C/16-…/weak-refs.ista` ("same true, other false"), `live-weak-refs.ista` |
| P25 | `deref -> T?` | covered | `live-weak-refs.ista`, `deref-in-round.ista` |
| P26 | `disposed -> Future<Unit, Ista>` | covered | `src/stdlib/collections/collections.test.ista` (awaits `watched.value.disposed()`); weak-refs.ista (not yet resolved) |
| P27 | `result<T: Sendable>(self: Instance<T>) -> Future<Result<T>, Ista>`: "its first end" | covered | P "result gives what a spawned instance's function returned", "…panic as an Err"; invalid-instances.ista (non-sendable T 5101) |
| P28 | `type Optional<T> = T?`, "whose static functions are every optional's" | thin | only through a generic `T.default()`: `C/04-types/02-unions/traits-and-values.ista` (`optDefault<Int?>()`), `C/19-…/03-built-in-types/default.ista` does not touch Optional; no direct `Optional.default()` / `Optional<Int>.default()` call, no user-declared `fn Optional.x<T>()` reached as `Int?.x`-style static |
| P29 | `Result`, `Step`, `Error`, re-exported `try`, `catch`, `Cancelled` in scope with no import | covered | widespread; e.g. awaitables.test.ista (`try … catch`, `Cancelled` handling), `C/08-…/04-built-in-traits/stored-none.ista` (`Step`) |
| P30 | built-in traits; `Stringable` and `Parsable` "which Int, Float, Bool and String satisfy" | thin | `Int.parse`, `Bool.parse`: `C/08-…/04-built-in-traits/text-forms.ista`, P "a Bool writes and reads back its words…"; **`Float.parse` and `String.parse` untested** (no hit in any test) |
| P31 | `Warn`, `OnEmpty`, `OnUnmet`, `MustUse`, `Waypoint` annotations in scope | covered | `src/compiler/checker/rules/annotations/warn.test.ts`, `…/hints/hints.test.ts`, `C/06-functions/01-function-declarations/functions.test.ista`, `C/05-declarations/05-annotations/boundary-invalid-annotations.ista` |
| P32 | `panic` | covered | everywhere (`C/12-errors-and-panics/*`) |
| P33 | `ista fn spawn<R>(f: sendable ista async fn() -> R) -> Instance<R>`: starts a new instance running `f` | covered | `C/17-…/01-program-structure/instances.ista`, `invalid-call-sendable.ista`, `spawn-isolation.ista` |
| P34 | `clone`: O(1) second holder; "what it gives equals its argument"; "a write through either holder later copies what it changes" | covered | `C/10-expressions-and-operators/02-operators/span-replace.ista` (`before` untouched), `C/07-…/03-references/elements.ista`, `C/07-…/02-value-semantics-and-handles/*` (incl. `aliasing.test.ista`) |
| P35 | re-exported `lifetimes`: `Holder`, `holder`, `Deferred`, `onExit`, `start` in scope | thin | `Holder`/`holder`/`onExit` used with no import (`C/06-…/holders.test.ista`, `C/07-…/01-variables/lifetimes.ista`, `C/13-…/01-modules/names-main.ista`); **`Deferred` and `start` never used without importing `/std/lifetimes`** |
| P36 | "The prelude declares the collection operators" (`in`, ranges, indexing) | covered | `C/10-…/02-operators/membership.ista`, `C/03-literals-and-values/01-literals/ranges.ista` |
| P37 | re-exports the primitive types from their homes (§4.1) | covered | `src/compiler/checker/home-modules.test.ts` "checks an unrelated extern struct as nominal and built-in aliases as primitives" |
| P38 | previously public overloads join the prelude: "`xs.map(length)` works for an `Array<String>`" | thin | TS only: `src/compiler/checker/home-modules.test.ts` "makes literal receiver calls, witnessed methods and prelude callbacks available" (checker), `src/cli/commands/home-modules.test.ts` (run); no conformance file |
| P39 | "A bare reference to `trim` needs an import" | thin | TS only: home-modules.test.ts "leaves a bare new function out of scope" (4000) |
| P40 | "An explicit call such as `op_add(1, 2)` selects the same declaration as `1 + 2`" | thin | P "an operator's function, passed as a value, computes as the operator does" (function values only); warn.test.ts "warns on an implicit operator at its use…" (implicit form only); no test that one `@Warn`/overload choice applies identically to `op_add(1, 2)` and `1 + 2` |

Boundaries / rejects implied by §19.1 and untested:
- P3: `sendable fn` capturing a `Slot`; `spawn` of a function taking a `Slot`; a `Slot` field in a struct sent to `spawn`.
- P4: `WeakRef(1)`, `WeakRef("s")`, `WeakRef<Int>` in a type position (constraint `T: Disposable`).
- P8: `Fn<(Int,), Int>` equal to `fn(Int) -> Int`; `Fn<…, Live>` rejecting an ista function value; widening via `gives Kind`.
- P14: `resolve` after `tryResolve` took it; `tryResolve` after `resolve` (false, no panic).
- P23: live code calling `Slot.create`, `put`, `take`, `read`, `disposed`.
- P27: `result()` awaited twice gives the same first end; `result()` of a terminated instance.
- P30: `Float.parse("1e3")`, `Float.parse("NaN")`/`"Infinity"` (spec silent), `String.parse(x) == Ok(x)`, `String(Float.parse(s)?)` round trip; that Int/Float/Bool/String do **not** satisfy `Disposable` (see §5, issue 3).
- P34: `clone` of a map then `m2[k] = v` leaves `m1`; `clone(x) == x` for a NaN-bearing value (false: see issue 9).
- P38/P39: `xs.map(trim)` with no import must fail (same rule as bare `trim`), while `" x ".trim()` succeeds.

---

## 2. §19.3 Built-in types

### String

| # | Rule | Status | Evidence |
|---|---|---|---|
| S1 | "a sequence of Unicode code points"; length counts code points | covered | `C/19-…/03-built-in-types/strings.ista` (`"hél🙂o".length()` = 5); S "utf16Length counts what JavaScript counts" |
| S2 | indexing counts code points | covered | strings.ista (`s[3]` = 🙂) |
| S3 | slicing counts code points | covered | strings.ista (`s[..2] + s[3..4]`); P "slice direct and saved ranges…" (`"a🐝z"[-99..=1]`) |
| S4 | iteration counts code points | covered | strings.ista (for + spread); `src/stdlib/prelude/iteration.test.ts` "gives a string's code points, astral ones whole" (property) |
| S5 | "A negative index counts from the end" | thin | one case: P `"a🐝z"[-2]`; no `s.at(-1)`, `s[-length]` |
| S6 | `s[i]` gives a one-code-point string | covered | strings.ista (`"abc"[1]`, `s[3]`) |
| S7 | `s[i]` "panics outside either end" | missing | no string-index panic anywhere (array message only: `C/19-…/03-built-in-types/panic-index.ista`) |
| S8 | `s.at(i)` "gives `none` outside" | thin | upper end only (`s.at(9)` in strings.ista) |
| S9 | several-code-point emoji; `strings.graphemes(s)` for user-perceived characters | covered | S "graphemes splits into user-perceived characters" |

Boundaries untested: `s[len]`, `s[-len-1]` (panic, both ends); `s[-len]` (first); `s.at(len)`, `s.at(-len-1)` (none); `""[0]` panic, `"".at(0)` none, `"".at(-1)` none; `"👍🏽"` length 2 and `"👍🏽"[1]` = skin-tone modifier; `"e\u{301}".length()` = 2; a lone surrogate is impossible (no literal for it, spec silent: §5 issue 12); `"abc".slice(1)` method form (warn + value; only `strings.slice` qualified is tested).

### Array

| # | Rule | Status | Evidence |
|---|---|---|---|
| A1 | ordered, growable, indexed from 0 | covered | `C/03-literals-and-values/01-literals/arrays.ista` |
| A2 | `length()` | covered | arrays.ista, default.ista |
| A3 | `push(x)` | covered | arrays.ista |
| A4 | `pop()` (a `T?`) | thin | non-empty only (arrays.ista, `C/16-…/popped-disposable.ista`, `C/04-types/02-unions/collapse-optionals.ista`); **empty array `pop()` → `none` untested** |
| A5 | `at(i)` | covered | arrays.ista (`at(-1)`, `at(10)`), `C/04-types/02-unions/pipeline.ista`; native `_positionOf` by property in `src/stdlib/positions.test.ts` "indexes from either end like at…" |
| A6 | `slice(start = 0, end = none)` | thin | language-level only in `src/compiler/checker/rules/annotations/warn.test.ts` "executes the compatibility calls that report a source warning" (`[1, 2, 3].slice(-2)`); native bounds by property in positions.test.ts; no `xs.slice()`, `xs.slice(1, 99)`, `xs.slice(2, 1)` on an array |
| A7 | `indexOf(x)` (`-1` when absent) | covered | arrays.ista (`indexOf(2)`, `indexOf(7)` = -1) |
| A8 | `includes(x)` | covered | arrays.ista (true), `C/10-…/02-operators/membership.ista` (`4 in [1, 2, 3]` false) |
| A9 | `unique()`: new array, first representative per `==` group, input order | covered | P "unique keeps the first equal item in order" (incl. NaN, -0.0/0.0, receiver unchanged) |
| A10 | `lastIndexOf(x)` | covered | P "lastIndexOf gives the last position of an equal item, or -1" |
| A11 | `reverse()` (in place) | covered | P "reverse reverses in place" |
| A12 | `flat()` on an `Array<Array<T>>` | covered | P "flat joins the arrays of an array, one level deep" |
| A13 | `join(separator)` on an `Array<String>` | thin | incidental in hundreds of files; **empty array, single item, empty separator never asserted**; no reject on `Array<Int>` |
| A14 | `map` | covered | P "map gives each item's result, in order" |
| A15 | `filter` | covered | P "filter keeps…" |
| A16 | `flatMap` | covered | P "flatMap joins each item's array" |
| A17 | `find`, `findLast` (a `T?`) | covered | P "find and findIndex…", "findLast and findLastIndex…", "a search that finds nothing gives none or -1" |
| A18 | `findIndex`, `findLastIndex` (`-1` when absent) | covered | same |
| A19 | `some` | covered | P "some and every" (incl. empty), "a search stops at the first item it finds" |
| A20 | `every` | covered | P "some and every" (empty → true) |
| A21 | `reduce(initial, f)` | covered | P "reduce folds from the initial value, which an empty array gives back" |
| A22 | `sort()` on a `Comparable T` | covered | P "sort orders Comparable items in place" (Int, String) |
| A23 | `sort(order: fn(T, T) -> Int)` | covered | P "sort orders by a comparator, keeping level items in order" |
| A24 | sorts "in place" | covered | same |
| A25 | "keep equal elements in order" (stable) | covered | same (4 items) |
| A26 | "arrays have no `forEach`, `concat` or `splice`" | missing | no reject test (`xs.forEach(f)`, `xs.concat(ys)`, `xs.splice(0, 1)`) |
| A27 | "a spread concatenates" | covered | arrays.ista; iteration.test.ts "a spread" table |
| A28 | "assigning to a range splices" | covered | `C/10-…/02-operators/span-replace.ista`, `clamped-span-replace.ista`, `C/03-…/01-literals/ranges.ista`, `panic-stepped-replace.ista` |
| A29 | negative index counts from end, reads | covered | P `xs[-1]`, arrays.ista `at(-1)` |
| A30 | negative index counts from end, writes | thin | one case: P "slice direct and saved ranges…" `xs[-1] = 4`; TS `src/runtime/run/compiled/places.test.ts` "counts an element from the end when its key is negative" |
| A31 | "Outside either end, `xs[i]` panics" | thin | upper-end read only (`C/19-…/03-built-in-types/panic-index.ista`); no lower end, no out-of-range write, no `&xs[9]` |
| A32 | "`xs.at(i)` returns `none`" outside | thin | upper end only (`at(10)`) |
| A33 | "A range slices the array (§10.2)" | covered | ranges.ista, steps.ista, `clamped-slice.ista` |
| A34 | "Calling `slice` on an array or string warns to use the range subscript" | covered | warn.test.ts "executes the compatibility calls…" (9 × 5915) |
| A35 | "`xs.slice(start, end)` selects the same span as a forward range with that exclusive or omitted end" | covered | positions.test.ts "spells slice(start, end) as the corresponding exclusive or open forward range" (property, native level) |

Boundaries untested (per rule):
- A4: `[].pop()` → none; pop leaves length-1; `Array<Int?>` pop of a stored `none` (issue 2).
- A5/A32: `xs.at(-len)` = first, `xs.at(-len-1)` = none, `xs.at(len)` = none, `[].at(0)`, `[].at(-1)`.
- A6/A35 at language level: `xs.slice()` = copy, `slice(-99)`, `slice(1, 99)`, `slice(2, 1)` = [], `slice(0, -1)`, `slice(len)` = [].
- A7: duplicates → first index; `[nan].indexOf(nan)` = -1; `[-0.0].indexOf(0.0)` = 0; empty array.
- A8: `[nan].includes(nan)` = false (diverges from JS, issue 1); `[0.0].includes(-0.0)`; empty.
- A9: `[].unique()`; all-equal; structs differing only in a nested NaN.
- A10: `[].lastIndexOf(x)`, single item.
- A11: `[]`, `[x]`, even length; `const xs = [1]; xs.reverse()` reject (5207); `reverse` on a `&` parameter changes the caller.
- A12: `[].flat()`, `[[]].flat()`, reject on `Array<Int>`.
- A13: `[].join(",")` = "", `["a"].join(",")` = "a", `["a","b"].join("")`, multi-char separator, reject on `Array<Int>`.
- A14–A21: callbacks called once per item in index order (observable through a `Shared` log); `every` stops at first false; `findLast`/`findLastIndex` call from the end and stop; `flatMap` stays one level (`[1].flatMap(fn n: [[n]])` = `[[1]]`); `reduce` on a single item; callback that `return`s early / panics mid-way leaves receiver unchanged (sort especially).
- A22: reject `sort()` on a non-`Comparable` T (struct, function); `sort()` of Floats with NaN / -0.0 (issue 6); `sort()` on a `const` receiver (5207).
- A23: comparator returning values other than -1/0/1 (covered: `byRank` differences); comparator that is not a total order (issue 6); comparator returning 0 for everything leaves order unchanged.
- A25: stability beyond 4 items (test262 uses 11/513/2048 elements: merge-sort split points).
- A30/A31: `xs[-len] = v`, `xs[-len-1] = v` panic, `xs[len] = v` panic (no implicit append), `[][0]` panic, `[][-1]` panic, `xs[-len-1]` read panic message.
- A26: each of `forEach`, `concat`, `splice` rejected as unknown member (code to confirm).

### Map

| # | Rule | Status | Evidence |
|---|---|---|---|
| M1 | "compares keys with the built-in `==`" | covered | `C/07-…/02-value-semantics-and-handles/map-key-copies.ista`, `C/08-…/04-built-in-traits/constraints.ista` (map keys built in either order), `C/08-…/01-generics/variance-constants.ista` |
| M2 | "a key holding a NaN can be stored but is never found again" | thin | TS API only: `src/definition/values/equality.test.ts` "never find a NaN key, and treat -0 and 0 as one key"; no `.ista` test |
| M3 | "`m[k]` panics on a missing key" | covered | `C/19-…/03-built-in-types/panic-key.ista` |
| M4 | "`m.get(k)` returns `V?`" | covered | `C/03-literals-and-values/03-brackets/maps.ista` (hit and miss) |
| M5 | "`m.set(k, v)` writes through a mutable receiver" | covered | warn.test.ts "executes the compatibility calls…" (run), "requires a mutable map receiver…" (5207) |
| M6 | `m.set` "warns to use `m[k] = v`" | covered | warn.test.ts (5915) |
| M7 | `size()` | covered | maps.ista |
| M8 | `has(k)` | covered | maps.ista; P "includes a key exactly when it has one" |
| M9 | `includes(k)`, "the same test, which `in` calls" | covered | P "includes a key exactly when it has one"; membership.ista |
| M10 | `delete(k)` "(whether it held `k`)" | thin | Map: only the `false` case is asserted (maps.ista `m.delete("d")`); `true` asserted only for WeakMap (`src/stdlib/collections/collections.test.ista`); `C/16-…/removed-disposables.ista` binds `found` but never asserts it |
| M11 | `keys()` | covered | maps.ista |
| M12 | `values()` | covered | maps.ista |
| M13 | `entries()` | thin | used, not asserted as such: `C/04-types/02-unions/pipeline.ista`, `C/06-functions/04-…/persistence.ista` |
| M14 | `Map.groupBy(items, key)` "groups an array's items by key, keeping their order" | covered | P "Map.groupBy groups items by key, keeping their order", "Map.groupBy of no items is empty" |
| M15 | keeps entries "in the order their keys were first set" | covered | maps.ista (iteration text), iteration.test.ts "gives a map's entries in its order" |
| M16 | "setting a key it holds keeps the entry's place" | missing | maps.ista re-sets `"c"`, which is already last; iteration.test.ts spread `["a": 0, …, "a": 3]` is compared with `toEqual` on an object, which ignores order |
| M17 | "a new key goes last" | covered | maps.ista |
| M18 | "`delete` removes the entry" | thin | only incidentally: `C/07-…/02-value-semantics-and-handles/aliasing.test.ista` (JSON shows `"a"` gone); not asserted in maps.ista; re-set after delete going last never tested |
| M19 | "It iterates, lists `keys()`, `values()` and `entries()`, and spreads in that order" | thin | iteration and keys/values order asserted (maps.ista); spread order only with one entry (iteration.test.ts "a map's entries into an array"); `entries()` order not asserted |
| M20 | "Two maps are `==` when they hold equal values for equal keys, whatever their order" | covered | maps.ista (`["a": 1, "b": 2] == ["b": 2, "a": 1]`, `["a": 1] == ["a": 2]` false) |

Boundaries untested:
- M2: `m[nan] = 1` then `m.size()` = 1, `m.get(nan)` = none, `nan in m` false, `m[nan]` panics, two `m[nan] = …` writes give size 2 (or 1? issue 8), `-0.0` and `0.0` one key (TS only), a struct key holding NaN, `m.delete(nan)` = false.
- M3: `[:]["x"]` panic on empty map; panic message for a struct key.
- M10: `delete` true then false on second call; delete on empty map.
- M14: group order = order of each key's first item (`Map.groupBy([1, 2, 3], fn n: n % 2)` keys `[1, 0]`); single group; NaN keys (issue 8).
- M16/M18: `m = ["a": 1, "b": 2]; m["a"] = 9` → keys `["a", "b"]`; `m.delete("a"); m["a"] = 1` → keys `["b", "a"]`; same through `set` and through a map literal with a repeated key (`["a": 0, "b": 1, "a": 2]` keys `["a", "b"]`) and a map spread overriding.
- M19: `[...m]` entries order with ≥2 entries after a re-set and a delete; `entries()` equals `[for e in m: e]`.
- M20: maps of different sizes, one a subset of the other; `[:] == [:]`; equal keys with unequal nested values; maps with a NaN value (`["a": nan] == ["a": nan]` false).

### Range

| # | Rule | Status | Evidence |
|---|---|---|---|
| R1 | "a sendable struct with `start: Int?`, `end: RangeEnd` and `step: Int = 1`" | covered | P "retain the written endpoint through fields, equality, map keys and JSON" (`Range{start: 0, end: …}` defaults step); `src/stdlib/ranges.test.ts` "restores range cursors and a host-returned inclusive range in a fresh runtime" (crosses spawn and host) |
| R2 | endpoint is the prelude variant `Open`, `Exclusive(value)`, `Inclusive(value)` | covered | same P test (`RangeEnd.Inclusive(-1)`, `RangeEnd.Exclusive(0)`) |
| R3 | "`0..=2` and `0..3` visit the same integers" | thin | not asserted together anywhere; counting law only by property (ranges.test.ts "counts and reaches precisely…") |
| R4 | "…and are distinct values and map keys" | covered | same P test (`(0..=2) != (0..3)`, `keys.size() == 2`) |
| R5 | derived JSON for `0..=-1` | covered | same P test (exact string + parse round trip + two rejected shapes) |
| R6 | "retains its written bounds when passed, saved or decoded" | covered | same P test; ranges.test.ts (host echo) |
| R7 | "Each consumer interprets them in its domain" | covered | P "slice direct and saved ranges…" (`xs[0..=-1]` = whole array while iteration of `0..=-1` is empty) |

### Iteration and membership

| # | Rule | Status | Evidence |
|---|---|---|---|
| I1 | "use absolute integers" (no from-the-end resolution) | thin | membership `-7 in ..0` (P); iteration over negatives only by TS property (ranges.test.ts, ints −40..40); no `for i in -3..0` / `-1 in -3..0` program |
| I2 | begins at start, advances by step, stops before an exclusive end | covered | P "iterate every step from the start, before the end, either way"; `C/19-…/03-built-in-types/steps.ista` |
| I3 | …"or after an inclusive end in that direction" | covered | same (`10..=0 by -5`, `0..=6 by 3`) |
| I4 | "includes the end only when a step lands on it" | thin | landing case only in `.ista`; non-landing inclusive (`0..=7 by 3`) only by TS property |
| I5 | "An end in the opposite direction gives an empty range" | covered | P (`0..5 by -1`), steps.ista, ranges.ista (`5..2`) |
| I6 | open end: "iteration continues until control leaves the loop: `for i in 3..:` counts up, `10.. by -1` counts down" | thin | up: P "break out of a forward range with no end"; down: only inside ranges.test.ts's restore program (`3.. by -2`) |
| I7 | "Iteration without a start panics" | covered | `C/19-…/03-built-in-types/panic-open-range.ista`; P `missingFirst` |
| I8 | "Membership with an open start extends without bound" | covered | P "include an int they reach…" (`-7 in ..0`); ranges.test.ts "with an open start…" |
| I9 | …"and needs a step of 1 or -1" | covered | P (`1 in ..5 by 2` panics); step -1 accepted only in ranges.test.ts |
| I10 | "Using a range with step zero panics" | thin | iteration (panic-zero-step.ista) and membership (P `zeroStep`); **slicing `xs[.. by 0]` / `s[0..2 by 0]` and splice-assign with step 0 untested** |

Boundaries untested: `for i in 0..0` / `0..=0` (one item) / `0..=-1` (empty) iteration; `5 in 0..=5`, `5 not in 0..5`, `0 in 0..0` false; inclusive non-landing membership `7 in 0..=7 by 3` false; open-end membership with negative step `4 in 10.. by -2` true, `11 in 10.. by -2` false; `x in ..=5` (inclusive end with open start); `6 in ..5 by -1` (issue 4); a range of huge ints (`0..10**30 by 10**29` membership, unbounded Int); iterating a range with `step` field written as `Range{start: 0, end: RangeEnd.Open, step: -1}` vs `0.. by -1` equal.

### Default, primitives, Shared, WeakRef, brackets

| # | Rule | Status | Evidence |
|---|---|---|---|
| D1 | `Array.default()` is empty | covered | `C/19-…/03-built-in-types/default.ista` (through `T.default()`) |
| D2 | `Map.default()` is empty | covered | same |
| D3 | `Optional.default()` is `none` | covered | `C/04-types/02-unions/traits-and-values.ista` (`optDefault<Int?>()`) |
| X1 | "Methods on primitives are ordinary functions whose `self` is a primitive, such as `"abc".indexOf("b")` or `2.toString()`" | covered | S "an imported method is called on a string", "includes, startsWith and endsWith"; home-modules.test.ts (`" x ".trim()`) |
| X2 | `Shared<T>` "the prelude's shared struct of one value" | covered | `C/19-…/01-prelude/shared.ista` |
| X3 | `WeakRef<T>` "refers to a disposable value without holding it" | covered | `C/16-…/live-weak-refs.ista`, `C/15-…/01-slots/slot-round.ista` |
| X4 | "Bracket reads on strings, arrays and maps use their `op_index` overloads" | thin | built-ins: only implicit `[]` reads; equivalence with an explicit `op_index(xs, 0)` / `op_index(m, k)` / `op_index(s, 0..1)` call untested (user types: `C/03-…/03-brackets/declared.ista`, `C/10-…/02-operators/deep-elements.ista`) |
| X5 | "Array and map writes use `op_setIndex`" | thin | same (no explicit `op_setIndex(&xs, 0, v)` on a built-in) |
| X6 | (implied) strings have no `op_setIndex` | covered | `C/03-…/03-brackets/invalid.ista` (5303 `s[0]`), `C/19-…/03-built-in-types/invalid-ranges.ista` (5303 `s[0..1]`) |

Boundaries: `2.toString()` literal-int receiver (lexing `2.` vs float, never written in a test), `(-2).toString()`, `1.5.toString()`; `Array<Int>.default()` direct static call; `Map.default<String, Int>()` direct; `Shared` of a `Shared`.

---

## 3. Standard function aliases (Array, String, Map rows)

| # | Rule | Status | Evidence |
|---|---|---|---|
| L1 | `Array<T>.any(predicate)` → `some(test)` | covered | P "some and every" (`any(predicate: isEven)`) |
| L2 | `Array<T>.all(predicate)` → `every(test)` | covered | same (`all(predicate: isEven)`) |
| L3 | `Array<T>.contains` → `includes` ("an ordinary forwarding method" because `includes` has several declarations) | missing | no `[1].contains(1)` in any test |
| L4 | `String.contains` → `includes` | covered | S "includes, startsWith and endsWith" (`"a😀b".contains("😀")`) |
| L5 | `Map.contains` → `has` | covered | P "includes a key exactly when it has one" (`not ages.contains("bob")`) |
| L6 | `Map.containsKey` → `has` | covered | same |
| L7 | `Map.includes` → `has` | covered | same |
| L8 | "The `in` operator keeps its operator spelling" (calls `includes`) | covered | `C/10-…/02-operators/membership.ista` |
| L9 | `@AliasFor` forwarding keeps labels/defaults of the target (§5.5) | covered | `src/compiler/checker/constructs/declarations/functions/function-aliases.test.ts` "calls a user module's original function with the written labels, target defaults and concrete witnesses" |

Boundaries: alias labels: `xs.any(test: f)` (target's label through the alias) accepted or rejected? spec silent (issue 11); `xs.contains` false case; `m.contains` vs `[k].contains` on a map literal; an alias as a function value (`xs.map(contains)`-style, `const f = [1].any`); `[nan].contains(nan)` (= includes, false).

---

## 4. Peer-suite ideas (tc39 test262 `test/built-ins/…`)

Only rules with an Istalang analogue. JS's sparse arrays, `this` coercion, `length` getters, Symbol.species,
property descriptors, `fromIndex` arguments and `TypeError` on non-callables have none.

| test262 folder | Rule it pins | Istalang analogue |
|---|---|---|
| `Array/prototype/at/` | `at(-len)` first, `at(-len-1)` / `at(len)` undefined, `at` on empty | A5/A32 boundaries, `none` for undefined |
| `Array/prototype/indexOf/` | strict equality: `NaN` never found, `-0` found by `+0`; first of duplicates | A7: built-in `==` gives the same answers |
| `Array/prototype/lastIndexOf/` | same equality; last of duplicates; empty | A10 |
| `Array/prototype/includes/` | **SameValueZero: `[NaN].includes(NaN)` is true** | A8: Istalang gives false (built on `indexOf`); assert the divergence explicitly (issue 1) |
| `Array/prototype/slice/` | negative start/end, start > end → empty, end > length clamps, start < -length → 0 | A6/A35 at language level |
| `Array/prototype/reverse/` | empty, length 1, even/odd lengths, returns same object | A11 (in place, returns Unit) |
| `Array/prototype/flat/` | default depth 1, empty inner arrays, deeper nesting kept | A12 |
| `Array/prototype/flatMap/` | depth exactly 1, callback order, called once per item | A16 |
| `Array/prototype/join/` | empty array → "", single element, empty separator | A13 (separator is required, no "," default) |
| `Array/prototype/map/`, `filter/`, `find/`, `findIndex/`, `findLast/`, `findLastIndex/`, `some/`, `every/` | callback called in ascending (or, for `findLast*`, descending) index order, once each; `some`/`every`/`find*` stop early; result for empty array | A14–A20 via a `Shared` call log |
| `Array/prototype/reduce/` | left fold order, initial value returned for empty | A21 (no initial-less form, no TypeError) |
| `Array/prototype/sort/` | `stability-11-elements.js`, `stability-513-elements.js`, `stability-2048-elements.js`; comparator called with (a, b); empty/one element; already sorted/reversed | A22–A25; port the stability files as one `.ista` test over sizes 11/513/2048 |
| `Array/prototype/push/`, `pop/` | pop on empty → undefined; push appends at end | A3/A4 (`none`; push returns Unit) |
| `Map/groupBy/` | group order = first occurrence of key, items in order, `-0` normalised to `+0`, **NaN keys grouped together (SameValueZero)** | M14: Istalang groups by `==`, NaN behaviour unspecified (issue 8) |
| `Map/prototype/set/` | re-set keeps position, `-0` key normalised to `+0` | M16, M2 (-0/0 one key) |
| `Map/prototype/delete/` | returns true/false; deleted then re-added goes last; delete during iteration | M10, M18 (iteration runs over a copy: §8.4 cursor) |
| `Map/prototype/get/`, `has/` | **NaN key is found in JS** (SameValueZero), `-0`/`+0` same key | M2: Istalang never finds NaN; assert divergence |
| `Map/prototype/keys/`, `values/`, `entries/` | insertion order after set/delete/re-set | M19 |
| `Map/prototype/size/` | after set/re-set/delete | M7 |
| `String/prototype/at/` | negative index, out of range undefined | S5/S8 (code points, not UTF-16 units) |
| `String/prototype/indexOf/`, `lastIndexOf/`, `includes/` | empty search string: `"abc".indexOf("")` = 0, `lastIndexOf("")` = length, `includes("")` true | strings module (§19.2) but `includes`/`contains` are §19.3 aliases: `"".includes("")`, `"abc".includes("")` |
| `String/prototype/slice/` | negative bounds, start > end → "" | covered for `strings.slice` (warn.test.ts); method form untested |
| `String/prototype/Symbol.iterator/` | iterates code points, surrogate pairs whole | S4 (covered) |

---

## 5. Spec silent, ambiguous or self-contradictory

1. **`includes` vs JavaScript's.** §19.3 says arrays use "JavaScript's method names" but never says `includes` uses `==` (impl: `self.indexOf(item) >= 0`). JS's `includes` finds NaN.
   ```ista
   const nan = 0.0 / 0.0
   [nan].includes(nan)   # Istalang: false (by ==); JS: true
   ```
2. **`T?` results collapse on optional element types.** `pop()`, `at(i)`, `find`, `findLast` "(a `T?`)" and `m.get(k)` cannot tell "absent" from "stored none" when `T = U?` (`collapse-optionals.ista` shows the collapse but the spec never warns).
   ```ista
   let xs: Array<Int?> = [none]
   xs.pop() == none      # true; and [].pop() == none too
   ```
3. **Primitives and `Disposable`.** §19.1: "the built-in traits (§8.4, including `Disposable`, `Stringable` and `Parsable`, which `Int`, `Float`, `Bool` and `String` satisfy)". Read literally, `Int` is `Disposable`; the prelude declares no `dispose` for primitives. `fn f<T: Disposable>(x: T)` called as `f(1)`: accepted or rejected?
4. **Open start with a negative step.** §19.3: "Membership with an open start extends without bound and needs a step of 1 or -1." It does not say which way `-1` extends. Impl (`ranges.test.ts`): `6 in ..5 by -1` is true (extends upward). Write it: "…extends without bound against its step".
5. **Comparator sign convention.** `sort(order: fn(T, T) -> Int)` never says negative means "left first", nor what a non-total order (or a NaN under `Comparable`) does. `[nan, 1.0, 0.0].sort()` result unspecified; a comparator that panics mid-sort: impl leaves the receiver unchanged (`self = _sorted(…)`), spec silent.
6. **Callback call order.** Spec says nothing about the order/number of calls for `map`, `filter`, `find*`, `some`, `every`, `reduce`, `sort` comparators. The prelude comment says "in order, a search only until it finds one"; that belongs in the spec if tests are to pin it.
7. **Map `==` with NaN.** "Two maps are `==` when they hold equal values for equal keys": a map holding a NaN key is not `==` to itself.
   ```ista
   const m = [0.0 / 0.0: 1]
   m == m          # false by the rule; also clone(m) == m false
   ```
8. **`Map.groupBy` and repeated NaN keys / repeated `m[nan] = v`.** "A NaN key can be stored but is never found": does a second `m[nan] = 2` add a second entry? `Map.groupBy([nan, nan], fn x: x).size()` = 1 (JS) or 2?
9. **`unique` and NaN** (consistent but surprising): `[nan, nan].unique().length()` = 2; P asserts it. Worth a spec sentence next to M2.
10. **`slice` on strings.** §19.3 lists `slice(start, end)` only under Array but says "Calling `slice` on an array or string warns". The string `slice` lives in `/std/strings`; whether `"abc".slice(1)` resolves with no import (home-module receiver call, like `" x ".trim()`) is stated only in §19.1's `trim` example.
11. **Alias labels.** The alias table gives `any(predicate)` → `some(test)`. Spec silent on whether `xs.any(test: f)` or `xs.some(predicate: f)` is accepted.
12. **Step 0 in slicing.** "Using a range with step zero panics" vs `xs[.. by 0]`: presumably panics, untested; also `xs[.. by 0] = []`.
13. **Runtime string-size limit.** P "a string outgrowing what the runtime can hold panics" asserts a panic message ("The string would be longer than the runtime can hold.") that no spec section states (§14 only says memory beyond budgets is the host's).
14. **§19.1 fragment vs prelude.** The fragment declares `extern ista fn put/take/read`, `extern K fn resolve/tryResolve/Resolver.of/Resolver.at/onCancel/onAwait`, `extern fn deref`, `extern ista fn Slot.create`, but `src/stdlib/prelude/prelude.ista` writes these in Istalang (`ista fn Slot.create<T>(): new Slot<T>{}`, `K fn resolve…`). The intro "using the same `extern` mechanism" is no longer true for them; also `spawn` is listed in prose as `ista fn` while the prelude declares `extern ista fn`.
15. **"`0..=2` and `0..3` … are distinct values and map keys"** while "A range retains its written bounds": consistent, but `Range{start: 0, end: Exclusive(3), step: 1} == 0..3` (struct literal vs operator) is only implied.

---

## 6. Duplicates and misplaced tests seen

Misplaced (rule stated in another section than the file's folder):
- `C/19-…/01-prelude/awaitables.test.ista`: resolver/`select`/`onCancel` semantics are §15.2/§15.4 rules; only "an awaitable starts its work only once it is awaited" and the `Awaitable` shape are §19.1. Its "a wait's resolver let go of unresolved, never registered, panics" duplicates `C/15-…/02-…/dropped-after-decision.ista` (same message); its onCancel tests overlap `on-cancel-after-resolve.ista`.
- `C/19-…/01-prelude/invalid-shared.ista`: 5307 (lend to async) and 5309 (overlapping places) are §7.3 rules; 5220/5221 (`->` vs `.`) are §5.4/§10.2.
- `C/19-…/03-built-in-types/invalid-ranges.ista`: only `"a"..3` (5001) is a range rule (and that is §10.2's operator typing); `[for x in [1, 2] if x: x]` is §10.5; `for x in 5` (5302) duplicates `C/03-…/03-brackets/invalid.ista`; `s[0..1] = "x"` (5303) near-duplicates `s[0] = "x"` there; `[1, 2][true]` (5016) duplicates `[1, 2]["a"]` there.
- `C/03-literals-and-values/01-literals/arrays.ista`: `pop`, `at`, `indexOf`, `includes`, `join` are §19.3 rules living in ch03.
- `C/03-literals-and-values/03-brackets/maps.ista`: `get`, `delete`, `keys`, `values`, insertion order and order-free `==` are §19.3 rules living in ch03.
- P suites "prelude › numbers" (int/float mixing, `Bool.parse`, operator function values, `**`, bitwise), "prelude › optional text" (§4.6/§10 template text) and "prelude › limits" (issue 13) test §3.4/§10.2/§8.4 rules, not §19; overlap with `C/03-…/04-numbers/arithmetic.ista` and `C/10-…/02-operators/bitwise-precedence.ista` (int/float mixing, `/` on ints).

Duplicates:
- `C/19-…/03-built-in-types/panic-open-range.ista` ≡ P `missingFirst` (same program, same message).
- `C/19-…/03-built-in-types/steps.ista` and P "iterate every step from the start, before the end, either way" both assert `0..10 by 3`, `10..=0 by -2/-5`, `0..5 by -1`; `C/03-…/01-literals/ranges.ista` repeats half-open/inclusive/backward iteration again.
- P "include an int they reach…" vs `steps.ista` membership (`4 in 0..10 by 2`, `10 in 10..=0 by -5`) and `membership.ista` (`3 in 0..3`).
- Map `includes`/`in`: P "includes a key exactly when it has one" and `membership.ista` (`"ada" in ages`) — same map, same keys.

Language-level cases inside TS files (move candidates under the design's move rule):
- `src/compiler/checker/rules/annotations/warn.test.ts` "executes the compatibility calls that report a source warning" (array/string `slice`, `Map.set`: codes + run value) and "requires a mutable map receiver…" (5207) → §19.3.
- `src/compiler/checker/home-modules.test.ts` "makes literal receiver calls, witnessed methods and prelude callbacks available", "leaves a bare new function out of scope" → §19.1 (P38/P39).
- `src/stdlib/prelude/iteration.test.ts` "gives a map's entries in its order" and the "a spread" table (fixed programs, value assertions) → §19.3 / §3.3 (properties stay).
- Stay as API/property: `src/stdlib/positions.test.ts`, `src/stdlib/ranges.test.ts` (properties; the restore test is host), `src/definition/values/equality.test.ts` (API).
