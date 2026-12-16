---
description: design of async-sugar-static-starts — an unmarked async fn generic over its mark; static functions and generic instantiations a host may start; read before judging either phase
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-12-16
last_updated: 2026-12-16
tags: [marks, async, starts, keys, static-functions, generics, host]
---

# Design

Two language changes. Neither invalidates a program valid today.

## 1. An unmarked `async fn` with no type parameters is generic over its mark

### Rule

`async fn f(params) -> T` is generic over its mark, as if it were `K async fn f<K in Persistence>(params) -> T`
with a mark parameter nothing can name. This holds only when the head declares **no type parameters of its own**
(`<…>` absent). A head with any type parameter keeps today's rule: an unmarked `async fn` is a compile error, and
the head writes its mark itself (`K async fn f<T, K in Persistence>`). Generic code owns its mark.

It covers top-level functions, statics, methods (a receiver is not a type parameter) and trait requirements
(`async fn fetch(self: Self) -> Int`; by §9.3, an implementation meets a mark-generic requirement as it meets a
`K async fn` one today).

Unchanged:
- **Local functions and lambdas.** They already take the kind of the code around them (`checkNested`). Local
  functions can't declare type parameters. Making them generic would break valid programs.
- **Function types.** An unmarked `async fn` type (§6.4) stays an error: a type binds no parameter.
- **Externs.** An unmarked `extern async fn` stays an error: §17.2 forbids externs generic over their mark.
- **A static's owner.** Statics never inherit the owner's type parameters (`fn Optional.default<T>()` declares
  its own), so only the function's own `<…>` counts.

### Consequences of "it is generic"

- **Settling** (§9.2): an async head's kind that nothing bounds is the calling code's. `async fn pause(): await
  time.delay(1s)` gets an ista timer in ista code and a live one in live code.
- **No explicit mark argument.** The mark has no name, so `f<…>` is refused, as for any function without type
  parameters.
- **Body.** It is checked as a `K async fn` body: simple data and its mark's, unmarked calls and its mark's. It
  can't call `live` or `ista` code directly.
- **Starts.** It is a generic function, so it starts by §2's generic-start rule. A host start settles its mark
  as a call from live code does, so it runs live. `main` stays `live async fn main()`, non-generic, as written
  today: an unmarked `async fn main()` is not `main`.

### Construction: the parser

Type parameters and marks are syntax (`TypeBinder` nodes, `declaration.mark`), and every phase reads them off the
tree (`typeParametersOf(declaration.typeParameters)`, `isMain`, `declaredStartShapeOf`). So the parser does the
desugaring, in one place. For an unmarked `async` top-level/static/method function or requirement head with no
`<…>`, it adds a `TypeBinder` bounded `in Persistence` and a `mark` naming it, both flagged **implicit**. Every
reader (binder, checker, lowering, editor, start shape) then sees an ordinary mark parameter with no rule of its
own. Only what shows a head as written skips the implicit nodes: the formatter, hover, signature help, messages,
rename. The implicit binder's name can't be spelled in source, so no code can refer to it. architecture.md's
syntax-tree contract notes the implicit nodes.

Diagnostic 5612 ("unmarked 'async fn'") stays for the three refused forms: a head with type parameters, a
function type, an extern. Its text is reworded: with type parameters, "write its mark, `K async fn f<…, K in
Persistence>`".

### Spec

§9.1 "Unmarked is simple", §9.2 "Mark parameters", §9.3 requirement marks, §6.4 (cross-reference only), cheat
sheet. Spec headings are test keys and stay unchanged.

## 2. Statics and generic instantiations are starts

### Rule

A host starts a function with a body, by-value parameters, `Decodable` arguments and an `Encodable` result
(§17.3), now including:
- **Statics** (`fn Approval.render(…)`), on the same terms as top-level functions. `StartShape.isStatic` is
  deleted.
- **Generic functions, at one instantiation.** A start is a function together with type arguments for every
  type parameter it has, marks included. The arguments are given by the host's name, or default:
  - written type arguments: `--start 'draw<Approval>'`, or in a constant, `Page{load: load<Home>}`;
  - else each parameter's written default (`<T = Int>`);
  - else, for a mark parameter, implicit or written, the host's settling: a host start is live code calling, so
    a mark nothing else fixes settles as a call from live code settles it (§9.2).
  A type parameter left with none of these fails the start where it is named, with the checker's message.
  Arguments that don't meet the parameter's bounds fail the same way, with the checker's own message.

  **One reader, one closing.** One reader (`readStartName`) reads a host's start text in four forms: a name, a
  name with type arguments (`wrap<Int>`, parsed by the parser's type-argument-list entry), a key, and a generic
  instance's key. A name's type arguments are source syntax, bound at the entry module's top level, and qualify no
  type. A key's spell every type argument as `keyTypeText` does, the implicit mark's included, each named type
  qualified by its module (`/pkg/views.Approval`), which binds to what that module declares; the implicit mark's
  argument settles the mark (`StartName.form`). A reader of the key grammar resolving `KeyType`s back was
  rejected: a second type resolver, over a projection lossy on purpose. One checker entry,
  `Checker.startInstance`, closes each named function. It binds the type arguments, resolves them, and then closes the instance as a call from live code
  (`callWithTypes` at a host site of code kind Live). So defaults, bound checks, mark settling and messages are
  the checker's own. A missing type argument reports the checker's "Can't infer 'T' for 'wrap'; give the type
  arguments explicitly." The closing is a call's, not a value reference's, because a value reference never
  settles a mark parameter (research/p2-checker-reference-closing.md). `--const` values reach the same
  `FunctionCall { typeArguments, witnesses }` through their declared constant.
- **Generic statics** combine both: `--start 'Optional.default<Int>'`.

`StartShape.isGeneric` leaves `isStartable`. Whether a generic function can start becomes a question about the
named instantiation, answered where the instantiation is closed. `isMainShaped` keeps `main` non-generic.

### Keys: the extern-key spelling, plus type arguments

A start's key is built by the existing `keyOf` → `externKey`, with `staticName` for statics, as the std's static
natives are keyed today (`/std/time.Time.of(/std/time.DateTime, /std/time.Zone)`). One key syntax
(clean-dev:no-double-standards). A generic start's key adds its type arguments, every one of them, implicit mark
last, spelled by `keyTypeText` like every other type in a key, so qualified, a kind included, before the substituted
parameters: `/pkg/views.draw</pkg/views.Approval>(/pkg/views.Approval)` and `/pkg/m.load</std/prelude.Live>()`.
Keys persist, so this spelling is permanent. A kind as a type argument is a type like any other, not a special
case. A non-generic start's key is unchanged, so every existing key holds.

`::` was considered and rejected. It only disambiguates a dotted module file name (`views.Approval.ista`) from a
type's static. Extern keys already live with that ambiguity, and a second syntax would split one concept in two.
Two starts sharing one key in a build fail it with a message naming both, never left to Definition validation.

### Naming a start

- **`ista build --start`** takes a key, or a name as a declaration is named (`namesDeclaration`,
  which already spell statics through `declaredFunctionName` → `staticName`), optionally followed by type
  arguments `<…>`, written as the entry module would write them. Without `<…>` it names every
  overload, each at its defaults.
- **Whole build** (no `--start`, no `--const`): every startable non-generic function, statics included, as
  today. A generic instantiation starts only when a `--start` or a constant names it. Otherwise every library
  helper like `pause()` would grow an entry, codecs and a promised key.
- **`--const`**: a function an exported constant references, statics and explicit instantiations
  (`load<Home>`) included, is a start. Its export is its key.
- **Interface**: lists each start, with its type arguments in its key, and the same fields as today.

### `runtime.keyOf`

`runtime.keyOf(f)` gives the key of the start `f`'s value is, when it is one of the build's starts:
`keyOf(V.render)` in `draw<V>` instantiated at `Approval` gives `Approval.render`'s key, and
`keyOf(load<Home>)` gives that instantiation's key. P2 first checks how a `V.render` value lowers in an
instance. It must be the concrete entry the call `V.render(…)` runs. If lowering makes a wrapper there, the
reference is lowered to the entry itself.

### Spec

§6.2 (statics may be starts), §8.1 (a generic function's instantiation may be a start), §17.3 (start rule,
`--start` names with type arguments, whole build, key spelling), §19.2 (`runtime.keyOf`).
