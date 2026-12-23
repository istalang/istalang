---
title: Computed types and field loops
description: Build a type from another one's fields, choose a type with a match, and write code that runs once per field.
references:
  - docs/spec/04-types/06-type-aliases.md
  - docs/spec/05-declarations/02-structs.md
  - docs/spec/08-generics-and-traits/01-generics.md
  - docs/spec/08-generics-and-traits/05-type-conditions.md
  - docs/spec/08-generics-and-traits/06-shapes.md
  - docs/spec/10-expressions-and-operators/02-operators.md
  - docs/spec/10-expressions-and-operators/05-comprehensions.md
  - docs/spec/11-control-flow-and-patterns/02-field-loops.md
  - docs/spec/19-standard-library/01-prelude.md
next:
  - reference/type-conditions
  - reference/annotations
  - reference/generics
---

```ista
struct Settings { retries: Int, region: String }

type Changes<S: {}> = { [F in keyof(S)]: S[F]? }          # every field, now optional

fn changed(before: Settings, after: Settings) -> Array<String>:
  let names: Array<String> = []
  for name, value in ...after:                            # once per field
    if value != before[name]: names.push(name)
  names

const change: Changes<Settings> = struct{retries: 5, region: none}
```

This page is for libraries: forms, tables, settings, anything that works for structs it hasn't seen. Everyday code rarely needs it.

## Types about fields

| Type | Is |
| --- | --- |
| `keyof(S)` | the names of `S`'s fields, as a union: `"retries" \| "region"` |
| `S["retries"]`, `S[K]` | the type of that field |
| `{ [F in keyof(S)]: … }` | a struct with a field for each name, of the type you give |
| `typeof(value)` | the type of a constant or a function of a module |

A mapped type may name some fields itself: `{ id: String, [F in keyof(S)]: S[F] }`. It may also run over a union of names: `{ [K in "low" | "high"]: Int }`.

`S` is a struct type, or a type parameter with a [shape](/reference/type-conditions/#shapes): `S: {}` takes any struct.

A key is an ordinary value. `settings[key]` reads the field it names:

```ista
struct Settings { retries: Int, region: String }

fn get<S: {}, K in keyof(S)>(settings: S, key: K) -> S[K]: settings[key]

fn example(settings: Settings) -> Int: get(settings, "retries")
```

## Some of the fields

`Pick` keeps the fields you name, and `Omit` drops them, as in TypeScript. Both need no import:

```ista
struct User { id: String, name: String, email: String }

type Contact = Pick<User, "name" | "email">    # { name: String, email: String }
type NewUser = Omit<User, "id">                # the same two here

const ada: Contact = struct{name: "Ada", email: "ada@example.com"}
```

To take several names as arguments, write `K: keyof(S)` for "some of the names", where `K in keyof(S)` is exactly one:

```ista
fn pick<S: {}, K: keyof(S)>(row: S, ...names: Array<K>) -> Pick<S, K>:
  struct{for Name in keyof(Pick<S, K>): [Name]: row[Name]}

fn contact(user: User) -> Pick<User, "name" | "email">: pick(user, "name", "email")
```

## Spreading a struct type into a struct

`...S` gives a struct all the fields of another, beside its own:

```ista
struct Saved<S: {}> { id: String, ...S }

struct Address { street: String, city: String }

fn save(address: Address) -> Saved<Address>:
  Saved<Address>{id: "a-1", street: address.street, city: address.city}
```

## Looping over fields

`for name, value in ...x:` runs the body once for each field, in alphabetical order. In each round, `value` has that field's own type.

`for K in keyof(S):` does it for a type, with no value. Inside, `S[K]` is the field's type, and `K` is its name.

```ista
struct Limits { low: Int, high: Int }

fn total<S: { [_]: Int }>(fields: S) -> Int:
  let sum = 0
  for _, value in ...fields: sum += value
  sum

fn names<S: {}>() -> Array<String>: [for K in keyof(S): K]

fn doubled(limits: Limits) -> Limits:
  Limits{for name, value in ...limits: [name]: value * 2}
```

- The last line builds a struct with the same loop. Named fields may come before it.
- `break`, `continue` and `await` work as in any loop.
- A test that one field's type decides picks code for that field alone, so `match value: case Int as n: …` can treat each type its own way.
- For the fields behind a shared struct, loop over `...*x`.
- Indexing by a key that could be any of them, `fields[k]` with `k: keyof(S)`, gives the union of their types. To treat each field by its own type, loop.

Read [annotations](/reference/annotations/#reading-one) on each field to let users steer such code.

## Choosing a type

The body of an alias can be a `match` on a type. The first case that fits gives the type:

```ista
struct Field<T> { value: T? }
struct List<Row> { rows: Array<Row> }

type DataOf<D> = match D:
  case Field<infer T>: T
  case List<infer R>: Array<DataOf<R>>
  case {}: { [F in keyof(D)]: DataOf<D[F]> }

struct Form { name: Field<String>, tags: List<Field<Int>> }

const data: DataOf<Form> = struct{name: "Ada", tags: [1, 2]}
```

- **A case is a [condition](/reference/type-conditions/),** so `case Comparable:`, `case { id: Int }:` and `case in Status:` work. `_` takes the rest.
- **`infer T` names a part** of what was matched. `case fn(...infer A) -> infer R:` takes a function's type apart.
- **A union is matched one member at a time,** and the results are joined. To match a union whole, use `match (D,):` with `case (exactly U,):`.
- **No case fits:** the result is `Never`, which drops out of a union. So `match T: case String: T` keeps only the text in a union.
- **`match (A, B):`** looks at two types.
- A case nothing can reach gets a warning. A type that would never finish computing is an error.

Such a type is unknown inside a generic function until `D` is known. It can't be worked out backwards: calling `fn g<D>(x: DataOf<D>)` needs `g<Form>(x)`.
