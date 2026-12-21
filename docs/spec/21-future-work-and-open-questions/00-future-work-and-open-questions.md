---
description: features deliberately left out of v0.1, and open questions; read before proposing a language feature
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-11-19
last_updated: 2026-12-05
tags: [language, spec]
---

# 21. Future work and open questions

Features deliberately left out of v0.1:

- **Associated types with type parameters,** and associated types for types declared elsewhere, such as primitives (§5.2).
- **Filtering by field type, renaming or making fields optional per field** in a mapped struct type, and carrying field annotations into one (§5.2); filtering by name is a key set's (`Pick`, `Omit`, §8.1).
- **Field loops over enums or tuples** (§11.2).
- **Closed shapes,** met only by a struct with exactly the named fields, and conformance for every struct meeting a shape at once, such as `derive FormNode for { [_]: FormNode }` (§8.6).
- **`where`,** a condition on a subject that is no binder being declared, such as an associated type: `where K.Key: Comparable` (§8.5).
- **Inline traits,** `T: trait { fn size(self: Self) -> Int }`, and a shape converted to a trait outside `any`, so a shape serves types that aren't structs without a second trait (§8.5).
- **`some(C)`,** an anonymous type parameter, as Rust's `impl Trait`: `fn area(p: some({ x: Int, y: Int }))`, and with it `_` in parameter and `let` types (§8.5).
- **Projection by copy,** a wider struct value to a narrower struct type, written out (§8.5).
- **Writes through getters and `any` types,** setter requirements, as Swift's `{ get set }` (§8.2).
- **Key filters,** a condition on a mapped type's or a field loop's key skipping the keys it refuses, as TypeScript's `as` clause does (§5.2, §11.2); keys named by a key set or a difference need none (§8.1).
- **Conditions on packs** (§8.1).
- **A trait or shape as a value pattern,** `x is Stringable` for `x is any(Stringable)` (§11.3).
- **Associated types of unions and `any` types,** such as `(A | B).Meta` as the union of its members' where every use of it stays sound; today neither has associated types, so neither meets a trait requiring one as a type argument (§5.2, §8.2).
- **A named field overriding a struct comprehension's,** as a mapped type's named entry skips its key; today a field both named and given by the comprehension is given twice (§10.5).
- **Union patterns with `infer` variables** beyond `infer T | rest` in a type `match` case (§4.6).
- **Indented maps with keys other than Strings,** written today as a bracket literal, `[1: v]` (§3.2).
- **Struct comprehensions in compile-time constants** (§5.1).

- **Type predicates returned by functions,** as in TypeScript, so that `fn isOk(x): x is Ok` narrows its argument in the caller's later code, for example a `map` after a `filter`. Within one function, a test already narrows the names it tests (§11.3).
- **Codecs written in the language,** and with them JSON for any union, deciding how a codec reads a member without a tag (§17.4).
- **Inferred unions,** if ever wanted: an `if` whose branches differ, typed as their union instead of an error (§4.2).

No open questions remain for v0.1. New ones go here as they come up.
