---
description: shapes, the conditions on stored fields — the `shape` declaration and inline braces, entries as conditions on a field's type, reads and writes through `S["x"]`, `exactly` entries, variance, structural conformance, implication; read before changing struct conditions, field access on type parameters, or mapped types over them
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-12-05
last_updated: 2026-12-17
tags: [language, spec, conditions, shapes]
---

# 8.6 Shapes

A **shape** names stored fields a struct must have (§8.5): `shape Priced { price: Float }`, or inline where a condition stands, `S: { price: Float }`. It is a condition, never a type, and is met by a struct storing the fields, declared or anonymous (§5.2), with any other fields beside them; only a struct type meets one (§8.5). So wherever one is required the subject is a struct type, and `keyof`, `S[K]`, mapped types, field loops, spreads, update copies, literals building `S` and writes under `exactly` apply to it (§5.2).

```ista
shape Priced:
    price: Float

shape Titled { title: String, [_]: Stringable }

shape List:
    next: Self?

fn total<S: Priced>(items: Array<S>) -> Float:
    let sum = 0.0
    for item in items:
        sum = sum + item.price
    sum
```

- **Declaration.** `shape Name` with its entries in braces or an indented block, as a struct's fields (§5.2); `shape` is a keyword only before the declaration's name (§2.2). A shape may take type parameters, each varying as its entries use it (a `within` entry gives it, an `exactly` one is invariant, `extends C<T>` varies as `C` does), with no `gives` or `takes` written, as for a trait. It may name `Self`, the type meeting it (`next: Self?`).
- **Entries.** `x: C` is a condition (§8.5) whose subject is the field's type, `S["x"]`; `[_]: C` is the same for every stored field no other entry names, one such entry at most. A shape has no mapped entry: braces holding one where a condition stands are an error suggesting `struct { … }`.
- **`extends`.** A shape's head may name the shapes it extends, after its name and type parameters: `shape LineItem extends Priced & Named { qty: Int }`. It is `&` written once (§8.2): a struct meets `LineItem` where it stores what each part and its own entries ask, the entries of one field met into one, and a part's `[_]` asks every field none of the entries names, the extending shape's own included: with `shape Priced { price: Float, [_]: Encodable }`, `LineItem` asks `name` and `qty` to be encodable too. Its parts are declared shapes with their type arguments, joined by `&` or `and`, their `Self` its own; an alternative, a trait, a type or braces there is a compile error at it, and so is a shape extending itself, directly or through others. Parts no struct meets together are an error at the `extends`, as any condition no type with values meets is (§8.5): `shape Held extends Priced { qty: Slot<Int> }` asks a `Slot<Int>` to be encodable, which it isn't, as `shape Held { qty: Slot<Int> & Encodable }` is an error at its entry.
- **Conformance is structural.** A struct meets a shape when it stores every field the shape names, each field's type meeting its entry, and, for `[_]`, every other field meeting that. No declaration says so and no witness module holds it, so shapes raise no coherence questions (§8.2). A recursive struct type (§5.2, §4.6) meets one when its fields do, assuming the struct itself meets it while its fields are checked.

## Entries: each is a condition on its field's type

| Entry | Is the condition | In the body, `s.x` |
| --- | --- | --- |
| `x: Int`, `x: within Int` | `S["x"] within Int`: `Int`, `1`, `Int - 0` | a value of the opaque `S["x"]`, read as an `Int` (a `let` of it decided by use, §7.1) |
| `x: Stringable` | `S["x"]` meets the trait | a value of `S["x"]`, meeting the trait |
| `x: { … }` | a nested shape | a value of `S["x"]`, its fields as that says |
| `x: struct { id: Int }`, `x: Point` | `S["x"]` within that struct type | a value of it, or of a narrower one |
| `x: extends Point` | `S["x"]` meets `Point`'s shape | a value of `S["x"]`, with `Point`'s fields |
| `x: { … }?` | each member by its kind: braces a shape, `None` a type | narrowed by `?.` and `is none` (§8.5) |
| `x: exactly Int` | `S["x"]` is `Int` | an `Int`, writable |
| `x: in Status` | `S["x"] in Status` | a value of one member of `Status` |
| `x: _` | of any type | a value of the opaque `S["x"]` |
| `[_]: …` | the same, for each stored field no other entry names | the same |

- **A struct type's field is a type position,** as a type argument is: it holds a type, and in a condition's operand or a pattern also a condition, `_` or `infer`: `T: struct { x: Int, y: exactly Int? }`, `case struct { id: infer K }:`. So a struct type and a shape differ in width and in what they admit: the struct type has exactly its fields and admits only anonymous struct types, never a declared struct (§8.5), while the shape admits any struct storing the fields.
- **Reads and writes follow from `S["x"]`,** as §5.2 types `S[K]`. A place takes a value of its own type: `s.x = 0` needs `x: exactly Int`, and the error under `x: Int` suggests it; `s.title = t.title` works for `s, t: S` under any entry, both being `S["title"]`; a nested place works as its own type says (`s.inner.n = 0` under `inner: { n: exactly Int }`); a borrow `&s.x`, a compound assignment, a `&self` call, an update copy (`struct{...s, x: 5}`) and a literal building an `S` take `S["x"]` as it is, so `s.items.push(none)` under `items: Array<Int?>` is refused (the field may be an `Array<Int>`) and allowed under `items: exactly Array<Int?>`. A getter is never a place. A named field is read and written by name, `s.title`; the fields no entry names are reached only through `[_]`, a field loop or `S[K]`.
- **Why both `within` and `exactly`.** With `struct Box<T> { v: T }`, a value `Box{v: "a"}` is in both `Box<"a">` and `Box<String>`, so no set of values tells them apart, and writing `"x"` through a field known only to be inside `String` could break a `Box<"a">`. TypeScript's `{ v: string }` accepts both and allows the write, unsoundly. So the bare `:` is the familiar form, and `exactly` the one that lets a value of the written type in.
- **Indexing and keys are stored-only.** `S[K]`, `keyof`, mapped types and field loops are over stored fields (§5.2 "never stored"), so they are defined through shapes and never through getters.
- **An entry may name its own subject,** checked assuming itself while the fields are checked, as §8.1 checks a recursive struct: `S: { next: S? }` is a list, `s.next` an `S?`; `shape List { next: Self? }` names it.
- **Implication** follows from the conditions: a shape implies another whose every entry one of its entries implies, so `S: { a: Int, [_]: Stringable }` implies `{ [_]: Stringable }`, since `Int` meets `Stringable`. `x: exactly Int` implies `x: U` for every `U` that `Int` is within, and no `exactly` but itself; `x: 1` implies `x: Int`; `x: exactly "draft"` implies `x: in Status`, and `x: in Status` implies `x: Status`. A type parameter meets a shape when its own conditions imply it.
- **A meet's fields.** A meet `A & B` (§4.2) meets a shape when a part is a struct type or has a shape condition and each field the shape names is one every part has. A meet's field is exact where a part's entry is exact, the parts agreeing, and otherwise bounded by the meet of the parts' bounds: `T & U`, with `T` and `U` both `{ a: exactly Int }`, meets `{ a: exactly Int }`, while `T & { a: 1 }` doesn't, its field being `1`. A meet never meets a shape with a `[_]` entry.
- **Width stays open.** A shape is met by a struct with fields it doesn't name; a shape met only by a struct with exactly the named fields is future work (§21).
- **Converted to a trait** as §8.5 says, a shape implies that trait, and `any(Priced)` holds any type with a getter `price`.
