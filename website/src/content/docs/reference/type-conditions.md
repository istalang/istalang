---
title: Type conditions and shapes
description: What you can ask of a type parameter - functions, stored fields, or lying within another type.
references:
  - docs/spec/08-generics-and-traits/05-type-conditions.md
  - docs/spec/08-generics-and-traits/06-shapes.md
  - docs/spec/08-generics-and-traits/01-generics.md
  - docs/spec/08-generics-and-traits/03-trait-objects.md
next:
  - reference/computed-types
  - reference/traits
  - reference/generics
---

```ista
shape Priced { price: Int }

fn total<T: Priced>(items: Array<T>) -> Int:
  let sum = 0
  for item in items: sum += item.price
  sum

struct Lamp { price: Int, watts: Int }

fn example() -> Int:
  total([Lamp{price: 30, watts: 7}, Lamp{price: 45, watts: 12}])     # 75
```

`T: Priced` takes any struct that stores a `price`, whatever else it holds.

## What can follow the colon

| Write | `T` must | Such as |
| --- | --- | --- |
| a [trait](/reference/traits/) | have its functions | `T: Comparable` |
| a [shape](#shapes), named or in braces | be a struct storing those fields | `S: { price: Int }` |
| a type | lie within it: each `T` is one | `T: Status`, `T: Int?`, `T: U` |
| `extends` a struct | store at least that struct's fields | `T extends Point` |
| `in` a union, without the colon | be exactly one member | `S in Status` |

`&` asks for both sides, and `|` for either. `and` and `or` do the same between conditions with a keyword: `S in Status and Stringable`.

:::caution[Watch out]
`T: Point` means "a `Point`", since `Point` is a type. For "anything with `Point`'s fields", write `T extends Point`. The compiler warns about the first, since a plain parameter `p: Point` says the same.
:::

The keywords also have a long form each: `T extends Comparable` is `T: Comparable`, and `T within Status` is `T: Status`. `ista fmt` writes the short one. `exactly` asks for the very same type. It stands inside a shape or a [type `match`](/reference/computed-types/#choosing-a-type), not on a type parameter. `_` stands for "some type": `T: Box<_>` takes any `Box`.

A condition no type can meet is an error where it is written.

## Shapes

A shape names fields that a struct must store. It isn't a type: a variable or a parameter can't have one, only a type parameter.

```ista
shape Named { name: String }
shape LineItem extends Named { quantity: Int, note: String? }

fn label<T: LineItem>(item: T) -> String:
  `${item.quantity} × ${item.name}`

fn rename<T: { name: exactly String }>(item: &T, name: String):
  item.name = name
```

- **`field: Type`** lets you read it. The field may hold something narrower, so you can't write to it.
- **`field: exactly Type`** lets you write it too.
- **`field: Trait`** asks the field's type to have those functions, `field: { … }` asks for a struct with those fields, `field: in Status` for one member, and `field: _` for anything.
- **`[_]: Trait`** asks it of every other field.
- **`next: Self?`** refers to the struct itself.
- A shape may take type parameters and extend others, joined with `&`.

Only structs meet a shape. A union or an enum doesn't, and neither does a shared struct, whose fields are read with `->`. For those, ask for a trait with a `get`.

A shape can still follow `any`: `any(Priced)` is a value of any type with a readable `price`. It can be read, not written.

## Which should I use?

- One known struct: no type parameter. Write `p: Point`.
- Its functions matter: a trait.
- Its stored fields matter, or you change them or [loop over them](/reference/computed-types/#looping-over-fields): a shape.
- The caller should get back the type it gave: a type parameter, with any of these.

## Conditions on union values

A type parameter may be asked for one of several shapes. A test then tells them apart, as for a union:

```ista
fn area<S: { kind: "circle", radius: Float } | { kind: "box", width: Float, height: Float }>(
  shape: S
) -> Float:
  if shape.kind == "circle": 3.14 * shape.radius ** 2 else: shape.width * shape.height
```
