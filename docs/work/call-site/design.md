---
description: final state of runtime.callSite — the CallSite type, its text, the $callSite parameter, its place in function types and which calls pass it; read before building or reviewing call-site
status: active
applies_to: stdlib/runtime, compiler/checker, compiler/lowering, definition, codegen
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
- `runtime.callSite()` is no native call: lowering reads the running function's `$callSite`.
  Naming `runtime.callSite` as a value (not called) is a check error.
- Spec: the `runtime` row of §19.2 (sites are stable only within one source version: an edit, a
  reformat, or an upgrade re-spells them, so durable state keyed by one does not carry across
  an upgrade), the §17.4 row for its JSON form, §6.1 and §6.4 for `$callSite` in functions and
  function types.

## The text

- A call expression's site: 16 lowercase hex digits, the first 8 bytes of SHA-256 over the
  spelling `<module's canonical name>@<start>-<end>` (span offsets). Digest and hex are the
  function keys' (`function-keys.ts`, generalized to name a digest of any spelling); the
  `<module>@<start>` part is `entry-keys.ts`'s spelling of a node, extended by its end. No third
  position-to-text path. Start and end both: start alone repeats for `a.f().f()`.
- The canonical module name makes server and browser builds of one source agree; the digest
  leaks no location (§17.3); debug and release builds give the same text.
- The unknown site: the text `unknown`, which no hex digest spells.
- Computed once, in lowering; the run never computes one. A `CallSite` in a compile-time
  constant has a constant form (extern payload, as `Decimal` has).

## The `$callSite` parameter

- A function **reads the site** when its own body (its defaults included, its lambdas excluded)
  calls `runtime.callSite()`. Such a function, declared or lambda, gets a hidden parameter
  `$callSite: CallSite`, defaulting to the unknown site. `$` names are the compiler's: no user
  code can spell, pass or read it.
- Reading is decided before signatures are checked, by a scan of each function's body for calls
  bound to `runtime.callSite` (aliased imports included). It is direct only (not transitive), so
  recursion and overloads need nothing: each overload is its own function.
- `runtime.callSite()` reads the running function's `$callSite`. Defaults are the callee's, so
  `fn f(key = runtime.callSite())` gets the site of the `f(...)` call; a struct field default
  reading it gets the struct literal's site. A function that wants its own caller's site passed
  further on takes it as an ordinary parameter: `fn useCounter(key = runtime.callSite()):
  useState(0, key)`.
- A call expression whose callee reads the site passes the call's site constant (an interned
  constant: no per-call cost beyond the argument).
- `runtime.callSite()` with no running function (a top-level constant's initializer, read
  directly) gives the unknown site. A call inside that initializer (`const K = f()`) is an
  ordinary call expression and passes its site.
- A run with no call expression (a host start, a native calling a closure, `dispose`, a remote
  context call) passes nothing: the unknown site.
- One source call expression is one site, whatever lowering makes of it (generic instances,
  folded instances, unrolled field loops, std lowering cached per process). Folding never merges
  instances whose calls differ in passing a site. Implicit calls (operators, indexing, `await`,
  `for`) take their construct's span: one construct is one site.
- Functions without `$callSite` and calls that pass none emit exactly what they emit today. The
  Definition's shape is unchanged (a parameter, a constant argument, the leaving-out rule
  definition.md already has: a function called with fewer arguments); its constants gain the
  `CallSite` form, so the format version is bumped.

## `$callSite` in function types (P2)

The site follows a function wherever its type is inferred, and stops where a written type holds
it.

- A function type **carries the site** or not, as its own part of the type, apart from its
  parameters, result, kind and sendability. A type the user writes (`fn() -> X`, `Fn<…>`, a
  trait's declared method signature, a field's or annotation's type) never carries it.
- A function value's inferred type carries the site when the function reads it: `const g = f`,
  `[f, h]`'s `Array<T>`, a type argument inferred from it. Substitution and instantiation keep
  it.
- Carrying never affects fitting: a function fits a type that carries the site and one that
  doesn't, either way. A value of a type carrying the site called on a function that does not
  read it hands an argument that function ignores. Types differing only in carrying are the same
  type for identity, overloads and trait conformance (one relation ignores carrying, and those
  three go through it); a trait impl method reading the site conforms to the trait's written
  signature. Type keys include carrying, so memos and interning never hand one variant for the
  other.
- A join (`if c: f else: g`, an array literal's item type) carries the site only when every
  part does.
- A call through a value passes the site when the value's static type carries it. Behind a
  written type it passes nothing: the callee reads the unknown site. A call on an `any(X)` value
  goes through the trait's written signature: unknown site.
- Type text (hovers, diagnostics) shows a carrying type with a trailing `$callSite` parameter:
  `fn($callSite) -> X`.
