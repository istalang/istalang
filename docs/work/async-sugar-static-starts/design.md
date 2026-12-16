---
description: design of async-sugar-static-starts — an unmarked async fn generic over its mark, and static functions a host may start; read before judging either phase
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-12-16
last_updated: 2026-12-16
tags: [marks, async, starts, keys, static-functions, host]
---

# Design

Two language changes, independent of each other. Neither invalidates a program valid today.

## 1. An unmarked `async fn` with no type parameters is generic over its mark

### Rule

`async fn f(params) -> T` is a function generic over its mark, as if `K async fn f<K in Persistence>(params) -> T`
had been written with a mark parameter that nothing can name. This holds only when the head declares
**no type parameters of its own** (`<…>` absent). A head with any type parameter keeps today's rule: an unmarked
`async fn` is a compile error, and the head writes its mark (`K async fn f<T, K in Persistence>`) itself.

It covers every async function head with that shape:
- top-level, static and nested functions, methods (a receiver `self` is not a type parameter), and trait
  requirements (`async fn fetch(self: Self) -> Int` in a trait is a requirement generic over its mark; §9.3
  already says a function generic over its mark meets any requirement, and an implementation meets a
  generic requirement as a `K async fn` requirement is met today).

It doesn't change:
- **Function types.** An unmarked `async fn` *type* (§6.4) stays an error. A type binds no parameter.
- **Externs.** An unmarked `extern async fn` stays an error. §17.2 forbids externs generic over their mark, and
  the error says to write `live`.
- **Lambdas.** They already infer their mark.
- **Owner type parameters.** A static of a generic type (`fn Box.make…` on `Box<T>`) counts only its *own*
  written `<…>`.

### Consequences, all following from "it is generic"

- **Settling.** By §9.2: a call bounds the mark by the caller's, and an async head whose mark nothing bounds
  takes the calling code's. `async fn pause(): await time.delay(1s)` is an ista timer in ista code and a live
  one in live code.
- **No explicit mark argument.** The mark can't be named, so `f<…>` type arguments are refused as they are for
  any function without type parameters.
- **Not a start.** A host starts only non-generic code. `isGeneric` in the start shape counts the implicit mark,
  so `isStartable` and `isMainShaped` (`foundation/language/starts.ts`) refuse it with no rule of their own. An
  unmarked `async fn main()` is therefore not `main`, and `ista run` says so as it does today.
- **Body.** The body is checked as a `K async fn` body: it handles simple data and its mark's, and calls
  unmarked functions and its mark's. It can't call `live` or `ista` code directly. That is the point of being
  generic.

### Construction: one place

The implicit mark is added where the checker builds a function head's type parameters and mark, so every reader
(signature, call inference, instantiation, lowering, requirement matching, editor hover and signature help) sees
an ordinary mark parameter. Nothing downstream asks "was this written?". Exception: printing a head for a person
(hover, messages) shows the head as written, `async fn f()`. The current "unmarked 'async fn'" diagnostic stays
only for the two refused forms above (type parameters present; function types; externs keep their own).

### Spec

§9.1 "Unmarked is simple", §9.2 "Mark parameters", §9.3 requirement marks, §6.4 (types unchanged, cross-reference),
cheat sheet. Spec headings are test keys and stay unchanged.

## 2. Static functions are starts

### Rule

A host may start a static function (§6.2, `fn Approval.render(…)`) on the same terms as a top-level one (§17.3):
a body, not generic, by-value parameters, `Decodable` arguments, an `Encodable` result. "Not generic" covers the
owner too: a static of a generic type is not a start, since the owner's type parameters make it generic.

`StartShape.isStatic` drops out of `isStartable`. `isGeneric` covers the owner's parameters, read where the
shape is built, so the rule in `starts.ts` stays one predicate. `isMainShaped` keeps `main` a top-level function
by name (`isMain` already matches the name `main` among the module's top-level functions; a static is never
found there).

### Key: the spelling extern keys already use

A static start's key is `module.Owner.name(params)`, built by the existing `keyOf` → `externKey` with
`staticName`, exactly as the std's static natives are keyed today (`/std/time.Time.of(/std/time.DateTime, /std/time.Zone)`).
One key syntax for every function a key names (clean-dev:no-double-standards).

`::` was considered and rejected. It would only disambiguate a module whose file name holds a `.`
(`views.Approval.ista` declaring `render`) from type `Approval`'s static in `views.ista`. Extern keys already
accept that ambiguity, and a second key syntax would split one concept in two. A clash between two starts'
keys in one build is reported as a build error naming both functions, never left to Definition validation's
"no two starts share a key".

### Naming a static

- **`ista build --start`** takes `Owner.name`, qualified by the module or not (`/pkg/views.Approval.render`),
  naming every overload, or the key. It goes through `namesStart`/`namesDeclaration`, which learn the owner.
- **Whole build** (no `--start`, no `--const`) lists every start, statics included.
- **`--const`**. A static referenced in an exported constant (`Page{load: Home.load}`) is a start, and its
  export is written as its key. This goes through the same path a top-level function takes today.
- **Interface.** Statics are listed among starts with the same fields.

### `runtime.keyOf` through a type parameter

`runtime.keyOf(V.render)` in generic code, instantiated with `V = Approval`, gives `Approval.render`'s key when
that static is a start of the build. The function value is the concrete static's entry, the one a call
`V.render(…)` in that instance runs, never a wrapper. So the run-time lookup (`runtime/run/start-keys.ts`)
needs no change once the static is listed. If lowering wraps a static named through a type parameter, the
reference is lowered to the entry itself.

### Spec

§6.2 (statics may be starts), §17.3 (start rule, `--start` naming), §19.2 (`runtime.keyOf` gives statics
their keys, also through a type parameter).
