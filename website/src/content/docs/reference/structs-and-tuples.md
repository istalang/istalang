---
title: Structs and tuples
description: A struct groups named fields, a tuple groups values by position. Both are plain values, copied when you pass them on.
references:
  - docs/spec/05-declarations/02-structs.md
  - docs/spec/04-types/05-tuples.md
  - docs/spec/10-expressions-and-operators/05-comprehensions.md
  - docs/spec/08-generics-and-traits/02-traits.md
  - docs/spec/13-modules-and-packages/01-modules.md
next:
  - reference/enums
  - reference/shared-structs
  - reference/methods
---

```ista
struct Order:
  id: String
  amount: Int
  currency = "EUR"                       # a default gives the field its type
  fee: Int = div(amount, 100)            # and may use the fields before it

fn discounted(order: Order, by: Int) -> Order:
  Order{...order, amount: order.amount - by}

fn example() -> (Int, Int):
  const order = Order{id: "o-1", amount: 900}
  const cheaper = discounted(order, 100)
  (cheaper.amount, order.amount)         # (800, 900): order didn't change
```

## Declaring one

Fields stand one per line in an indented block, or in braces: `struct Point { x: Int, y: Int }`. Each has a type, a default, or both.

A default runs each time a value is built without that field. It can use fields declared before it and can't wait for anything.

Two structs with the same fields are still two types. A struct may hold itself inside an optional or a collection: `struct Node { value: Int, next: Node? }`.

A field whose name starts with `_` is private. Other files can't read it, write it or name it when building a value. `==`, JSON and copies still include it.

## Building one

```ista
struct Point { x: Int, y: Int }
struct UserId { value: String }
struct Nothing

const x = 3
const a = Point{x: 1, y: 2}
const b = Point{x, y: 4}                 # short for x: x
const c = Point{...a, y: 0}              # a copy of a, with another y
const id = UserId{"u-1"}                 # one field: its name may be left out
const empty = Nothing                    # no fields: no braces
```

- Every field without a default must be given. Order doesn't matter.
- The spread comes first, once. It adds no fields: for a struct of `r`'s fields and one more, write `struct{b: 2, for name, value in ...r: [name]: value}`. See [Computed types](/reference/computed-types/).
- `UserId{name}` always means a field called `name`. To pass a variable to a one-field struct, write `UserId{value: name}` or `UserId{(name)}`.
- `struct{x: 1, y: 2}` takes its type from where it goes.
- A long value reads better as an [indented value](/reference/indented-values/).

## Reading and changing one

`order.id` reads a field. In a `let`, you can assign to one: `order.amount = 5`. In a `const`, nothing inside can change.

Take one apart by its fields' names. Leave out the ones you don't need:

```ista statements
const Order{id, amount as total} = load("o-1")
const struct{currency, ...rest} = load("o-2")  # rest holds the other fields
```

`==` compares all the fields. [Patterns](/reference/patterns/) match on them.

## Structs without a name

`{ x: Int, y: Int }` is a type wherever a type can stand. Two of them with the same fields, in any order, are one type.

```ista
struct Shipment:
  id: String
  address: { street: String, city: String }
  items: Array<{ sku: String, count: Int }>

const shipment = Shipment{
  id: "s-1"
  address: struct{street: "Dam 1", city: "Amsterdam"}
  items: [struct{sku: "lamp", count: 2}]
}
```

A declared struct fits where a nameless one with exactly its fields is expected. The other way round never works. Neither does a struct with more fields, or one with [annotations](/reference/annotations/) on its fields. To accept any struct with *at least* some fields, use a [shape](/reference/type-conditions/#shapes).

## Getters

A function declared with `get` reads like a field and runs each time you read it:

```ista
struct Person { first: String, last: String }

fn get full(self: Person) -> String: `${self.first} ${self.last}`

fn greet(person: Person) -> String: `Dear ${person.full}`
```

It takes only `self`, can't be `async`, and can't be assigned to. JSON, `==` and patterns see only real fields. A type can't have a getter, a field and a method of one name.

## Types inside a struct

A struct or an enum may name a type among its fields. Others read it as `Field<String>.Data`:

```ista
struct Field<T>:
  value: T?
  type Data = T

fn either<T>(field: Field<T>, other: Field<T>.Data) -> T: field.value ?? other
```

A [trait](/reference/traits/#types-a-trait-requires) can ask for one.

## Checking what it can do

`implements` after the name states which traits the type meets, and the compiler checks it. It adds nothing: a type meets a trait by having its functions, with or without the word.

```ista error 5101
struct Version implements Comparable { major: Int, minor: Int }
```

## Tuples

```ista
fn range(xs: Array<Int>) -> (Int, Int):
  let low = xs[0]
  let high = xs[0]
  for x in xs:
    if x < low: low = x
    if x > high: high = x
  (low, high)

fn example() -> Int:
  const low, high = range([4, 9, 2])
  high - low                             # 7
```

- The type is written like the value: `(Int, String)`. One element needs a comma: `(1,)`. `()` is `Unit`.
- `pair.0` and `pair.1` read by position. In a `let`, `pair.0 = 5` changes one.
- `const a, b = pair` takes it apart, in `for` loops too. `_` skips a part.
- Building one always takes parentheses, also after `return`.
- `(T,)` and `T` fit each other's place.

An assignment can have several targets. All values are read first, so this swaps:

```ista statements
let a, b = (1, 2)
a, b = (b, a)
```

An assignment can't write the same place twice.

For more than two or three values, or when a position needs explaining, use a struct.
