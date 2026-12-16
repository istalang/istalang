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
- The unknown site: one reserved text no digest can spell, for a function invoked by a call
  whose target lowering cannot know (below).
- The digest is computed once, in lowering, by the project's existing hashing; the run never
  computes one.

## Which call is "the call"

- The running function is the innermost function value or declaration whose body is executing:
  a lambda reading the site reads its own, the unknown site, since only value calls reach it.
- A function's parameter defaults are its own: `fn f(key = runtime.callSite())` gets the site of
  the `f(...)` call. A struct field default reading it gets the struct literal's site.
- One source call expression is one site, whatever lowering makes of it: generic instances,
  folded instances, unrolled field loops and std lowering cached per process all give the same
  site.
- Implicit calls (operators, indexing, `await`, `for`) take their construct's span: one construct
  is one site.
- The site is passed only when lowering knows the call's target reads it: a direct call to a
  declared function, method or static, and a trait-constrained call as resolved per instance.
- Every other invocation gets the unknown site: a call through a function value or lambda, a call
  on an `any(X)` value, a host start, a native calling a closure, `dispose`, a remote context call,
  a top-level constant's initializer.

## Passing the site

- A function **reads the site** when its body (defaults included, its lambdas excluded) calls
  `runtime.callSite()`. Only such a function has the hidden site parameter; no other function's
  signature or calls change.
- `runtime.callSite()` lowers to a read of the running function's site parameter, not to a
  native call.
- A call whose known target reads the site passes the call's site constant (an interned constant:
  no per-call cost beyond the argument).
- The site parameter defaults to the unknown site, so every call that cannot know its target
  (value calls, `any` dispatch, the run's own calls) stays exactly as it is: no site in the call,
  no check on the value-call path.
- The site parameter is an ordinary parameter of the frame: it survives `await`, commits and
  snapshots like any other.
- The Definition records the meaning (this function reads its site; this call's site), never a
  register or argument position fixed for codegen; codegen and the run derive the layout. The
  Definition format version is bumped.
