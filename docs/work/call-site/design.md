---
description: final state of __caller — the implicit caller parameter, Caller, how callers are keyed (named functions and lambdas) and which calls pass it; read before building or reviewing call-site
status: active
applies_to: stdlib/prelude, compiler/parser, compiler/checker, compiler/lowering, definition
last_updated: 2026-12-17
tags: [call-site, design]
---
# call-site — design

A function learns which function called it, keyed durably enough to survive upgrades that keep
the caller's name.

## `__caller`: sugar for a parameter

- A named function (top-level function, method or static) that names `__caller` in its body,
  or any lambda or local `fn` inside it, gets a parameter `__caller: Caller?`, defaulting to
  `none`, after its written ones. No other function changes. Its own defaults can't read it: a
  default sees only the parameters before it (§6.1), and `__caller` must be last so a value of
  the shorter type, called by position, leaves it to its default.
- Lambdas and local `fn`s take no defaulted or named parameters (§6.4), so they never declare
  it: naming `__caller` inside one reads the enclosing named function's parameter, captured like
  any other. As callers, local `fn`s are keyed as lambdas (§6.4: a local `fn` is a lambda bound
  to a const).
- Naming `__caller` with no enclosing named function (a top-level constant's initializer, a
  struct field default) is a check error.
- `__caller` is reserved, as this one name (not a `__` prefix): no user declaration of a
  variable, parameter, field or function may take it. It is a named argument across modules
  despite its leading `_`, which is how a caller is forwarded:
  `fn useCounter(): useState(0, __caller: __caller)`.
- No `runtime.callSite()`; the parameter is ordinary, so it survives `await`, commits and
  snapshots, and its default is computed by the callee like any default.

## Which calls pass it

- A call passes `__caller` (unless the call names it) when lowering knows the callee declares
  it: a direct call to a function, method or static, and a trait-constrained call as resolved
  per instance. The value passed is the calling function's key (below), an interned constant.
- Every other call passes nothing, and the callee reads `none`: calls through function values,
  on `any(X)` values, host starts, natives calling closures, `dispose`, remote context calls.
- Functions without `__caller` and calls that pass none emit exactly what they emit today.

## `Caller` (prelude)

- An `extern struct` in the prelude, so every module's `__caller` has its type without an
  import, with a text payload, built only by the compiler and `Caller.parse`, like `time.Zone`:
  no literal, no fields, no conversion from `String`.
- `==` and map keys from the extern payload; `Encodable`, `Decodable`, `Stringable`, `Parsable`
  over its one text (`json.encodeText` / `json.decodeText`), accepting only the canonical form.
- The text: 16 lowercase hex digits, the first 8 bytes of SHA-256 over the caller's key
  spelling. Digest and hex are the function keys' (`definition/keys/function-keys.ts`,
  generalized to name a digest of any spelling). Same in debug and release builds; leaks no
  location (§17.3).
- A call passes the key as a constant: the `Caller?` union's variant holding the extern value
  (`memberConstant`). No new Definition form, so the format version stays.

## Keying the caller

The key is the caller's durable identity, never a source position.

- **Named roots:** a top-level function, method or static is keyed by its declaration's
  qualified-name spelling, the one table and function keys use, without type arguments: every
  instance of a generic function is one caller. An overload is told apart by its parameter
  types' structure keys, never by its position among same-name overloads, so inserting an
  overload re-keys none. A top-level constant's initializer and a struct field default are
  roots too, keyed by the constant's and the field's qualified name.
- **Lambdas**, keyed from their parent, recursively. A lambda's parent is the innermost keyed
  function enclosing it: a named root or another lambda. Its siblings are the other lambdas with
  that same parent.
  1. If no sibling has the same type text, its key is parent key + its type text.
  2. Else, if no sibling has the same type text and body text, its key is parent key + type text
     + body text.
  3. Else it has no key, nor does any lambda inside it.
- A lambda's key depends on its siblings: adding a sibling of the same type moves it from rule 1
  to rule 2, re-keying it and every lambda inside it. The spec says so plainly.
- Type text is the lambda's inferred function type by the canonical structure-key walk
  (`structureKeyOf`) with the qualified-name identity spelling, never the display printer, so
  hover changes never re-key. A type parameter is spelled by its name, which its function, in the
  key already, declares once, so all instances agree. Body text is the body's nodes, each its
  kind and the words and values it holds (trivia dropped by construction), never the formatter;
  rescanning the text would reach into the compiler's front from the checker.
- The qualified-name spelling has one home the checker reaches: moved down from
  `lowering/tables/keys/names.ts` into the checker (lowering's keys then use it), or passed in
  through the existing `IdentitySpelling` seam. No second spelling of a declaration.
- A call inside a lambda with no key passes no `__caller` to a callee that declares it, and the
  checker warns at that call (a new warning in its catalog) that the caller can't be keyed.
- One checker unit owns caller keys, computed once as semantics of the checked program; its two
  consumers are the checker's warning and lowering, which only spells the digest.
  `docs/arch/architecture.md` says the checker owns caller keys.
- Spec: a caller's key is stable across edits and upgrades that keep its name and signature
  and, for a lambda, its keying text and its rule (sibling-dependent, above); a rename re-keys.

## Spec and docs

§6.1 (the `__caller` parameter, reserved name and callers' keys), §19.1 (`Caller`), §17.4 row
(its JSON form), codes 4028, 4029 and 5190, `docs/arch/architecture.md`, the reuse index.
