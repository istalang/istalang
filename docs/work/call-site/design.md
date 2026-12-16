---
description: final state of __caller — the implicit caller parameter, CallSite, how callers are keyed (named functions and lambdas) and which calls pass it; read before building or reviewing call-site
status: active
applies_to: stdlib/runtime, compiler/checker, compiler/lowering, definition, codegen
last_updated: 2026-12-16
tags: [call-site, design]
---
# call-site — design

A function learns which function called it, keyed durably enough to survive upgrades that keep
the caller's name.

## `__caller`: sugar for a parameter

- A function (declared or lambda) whose own body or defaults name `__caller` gets a parameter
  `__caller: runtime.CallSite?`, defaulting to `none`. No other function changes.
- `__caller` is reserved: no user declaration of a variable, parameter, field or function may
  take the name. It can be read in a function body and passed as a named argument, which is how
  a site is forwarded: `fn useCounter(): useState(0, __caller: __caller)`.
- Read in a lambda, it is the lambda's own parameter (lambdas are reached only by value calls,
  so it is `none` unless passed explicitly).
- No `runtime.callSite()`; the parameter is ordinary, so it survives `await`, commits and
  snapshots, and its default is computed by the callee like any default.

## Which calls pass it

- A call passes `__caller` (unless the call names it) when lowering knows the callee declares
  it: a direct call to a function, method or static, and a trait-constrained call as resolved
  per instance. The value passed is the calling function's key (below), an interned constant.
- Every other call passes nothing, and the callee reads `none`: calls through function values,
  on `any(X)` values, host starts, natives calling closures, `dispose`, remote context calls.
- Functions without `__caller` and calls that pass none emit exactly what they emit today.

## `runtime.CallSite`

- An `extern struct` with a text payload, built only by the compiler and the `runtime` module,
  like `time.Zone`: no literal, no fields, no conversion from `String`.
- `==` and map keys from the extern payload; `Encodable`, `Decodable`, `Stringable`, `Parsable`
  over its one text (`json.encodeText` / `json.decodeText`), accepting only the canonical form.
- The text: 16 lowercase hex digits, the first 8 bytes of SHA-256 over the caller's key
  spelling. Digest and hex are the function keys' (`definition/keys/function-keys.ts`,
  generalized to name a digest of any spelling). Same in debug and release builds; leaks no
  location (§17.3).
- A `CallSite` in a compile-time constant has a constant form (extern payload, as `Decimal`).

## Keying the caller

The key is the caller's durable identity, never a source position.

- **Named roots:** a top-level function, method or static is keyed by its declaration's key
  spelling, the one function keys use, without type arguments: every instance of a generic
  function is one caller. A top-level constant's initializer and a struct field default are
  roots too, keyed by the constant's and the field's qualified name.
- **Lambdas**, keyed from their parent, recursively. A lambda's parent is the innermost keyed
  function enclosing it: a named root or another lambda. Its siblings are the other lambdas with
  that same parent.
  1. If no sibling has the same type text, its key is parent key + its type text.
  2. Else, if no sibling has the same type text and body text, its key is parent key + type text
     + body text.
  3. Else it has no key, nor does any lambda inside it.
- Type text is the lambda's full inferred function type, spelled in its declaration's terms
  (type parameters, not an instance's arguments), so all instances agree. Body text is the
  body's canonical text: insensitive to whitespace and comments.
- A call inside a lambda with no key passes no `__caller` to a callee that declares it, and the
  checker warns at that call (a new warning in its catalog) that the caller can't be keyed.
- Keys are computed once, in one place, as semantics of the checked program; lowering only
  spells the digest.
- Spec: sites are stable across edits and upgrades that keep the caller's name and, for a
  lambda, its keying text; a rename re-keys.

## Spec and docs

§6.1 (the `__caller` parameter and reserved name), §19.2 `runtime` row (`CallSite`), §17.4 row
(its JSON form), the warning's code, `docs/arch/definition.md` and `codegen.md` if their text is
touched, the reuse index.
