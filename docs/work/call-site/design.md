---
description: final state of runtime.callSite — the CallSite type, its text, the hidden site parameter and which calls pass it; read before building or reviewing call-site
status: active
applies_to: stdlib/runtime, compiler/lowering, definition, codegen, runtime/run
last_updated: 2026-12-16
tags: [call-site, design]
---
# call-site — design

## Surface (std `runtime`)

`fn callSite() -> CallSite`: the site of the call that invoked the running function.

- `CallSite` is an `extern struct` with a text payload, built only by the `runtime` module, like
  `time.Zone`. No literal, no fields, no conversion from `String`.
- `==` and map keys come from the extern payload, as for every extern value.
- `Encodable`, `Decodable`, `Stringable` and `Parsable`, all over its one text, as the std's other
  text-shaped types do (`json.encodeText` / `json.decodeText`). Decoding and parsing accept only
  the canonical forms below; anything else is an error at its path.
- Spec: the `runtime` row of §19.2, plus the §17.4 table row for its JSON form.

## The text

- A call expression's site: a fixed-length digest of (module path, span start offset, span end
  offset), at least 64 bits, written in one fixed alphabet. The same form in debug and release
  builds, so a build leaks no location (§17.3) and server and browser builds of one source agree.
  Start and end both go in: start alone repeats for `a.f().f()`.
- The unknown site: one reserved text no digest can spell, for a function invoked by a call that
  passes no `$callSite` (below).
- The digest is computed once, in lowering, by the project's existing hashing; the run never
  computes one.

## The `$callSite` parameter

- A function **reads the site** when its own body (its defaults included, its lambdas excluded)
  calls `runtime.callSite()`. Such a function, declared or lambda, gets a hidden parameter
  `$callSite: CallSite`, defaulting to the unknown site. `$` names are the compiler's: no user
  code can spell, pass or read it.
- `$callSite` is part of the function's type, so it travels with the function through inferred
  types: a variable, constant or field whose type is inferred from such a function, and a type
  argument inferred from it (`fn apply<F>(f: F): f()`), keep it.
- Every call whose callee type has `$callSite` passes it: the call's site constant (an interned
  constant: no per-call cost beyond the argument). That covers direct calls to functions,
  methods and statics, trait-constrained calls as resolved per instance, and calls through
  values whose type kept the parameter.
- A function goes **behind an explicit type** when it fits a function type the user wrote (an
  annotated variable or field, a parameter `content: fn() -> View`, a trait's declared method
  signature): that type has no `$callSite`, so calls through it pass nothing and the callee reads
  its default, the unknown site. A call on an `any(X)` value goes through the trait's declared
  signature, so it is behind an explicit type too.
- A run with no call expression (a host start, a native calling a closure, `dispose`, a remote
  context call, a top-level constant's initializer) passes nothing: the unknown site.
- `runtime.callSite()` reads the running function's `$callSite`. Defaults are the callee's, so
  `fn f(key = runtime.callSite())` gets the site of the `f(...)` call; a struct field default
  reading it gets the struct literal's site.
- Which call expression a site names: one source call expression is one site, whatever lowering
  makes of it (generic instances, folded instances, unrolled field loops, std lowering cached per
  process). Implicit calls (operators, indexing, `await`, `for`) take their construct's span: one
  construct is one site.
- `$callSite` is built on the language's existing parameters (a defaulted parameter the call
  fills), not a second calling convention: functions without it, and calls through explicit
  types, emit exactly what they emit today. It survives `await`, commits and snapshots as any
  parameter does.
- The Definition records meaning (a parameter, an argument), never a layout fixed for codegen.
  The Definition format version is bumped if its shape changes.
