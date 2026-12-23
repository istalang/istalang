---
title: Types chosen by a match
description: A match on a type gives another type, such as the item type of a list. It is for libraries that work out one type from another, such as a form's data from its fields.
references:
  - docs/spec/04-types/06-type-aliases.md
  - docs/spec/05-declarations/05-annotations.md
---

A form is a struct of fields, and what the user fills in is a struct of data. By hand, each form needs both:

```ista
struct TextField { label: String }
struct Choice<T> { options: Array<T> }
struct Repeat<R> { row: R }

struct OrderForm { customer: TextField, quantity: Choice<Int>, notes: Repeat<TextField> }
struct OrderData { customer: String, quantity: Int, notes: Array<String> }
```

`OrderData` follows from `OrderForm`: a text field gives a `String`, a choice gives one of its options, a repeated field gives a list. A [mapped type](/reference/mapped-types/) can go through the fields, but it does the same to each. What is missing is a way to say "for this kind of field, that type".

## A `match` on a type

An [alias](/reference/type-aliases/) can choose its type with a `match`. This one gives a list's item type, and for all else the type itself:

```ista
type ItemOf<T> = match T:
  case Array<infer I>: I
  case _: T

const one: ItemOf<Array<Int>> = 5          # an Int
const same: ItemOf<String> = "lamp"        # a String
```

It reads like a `match` on a value, but it runs while compiling, and types stand on both sides. The first case that fits decides.

A case takes any [condition](/reference/type-conditions/), written as after a type parameter:

| Case | Fits |
| --- | --- |
| `case String:` | `String` and what is within it, such as `"draft"` |
| `case Comparable:` | a type with the trait's functions |
| `case { id: Int }:` | a struct with at least that field |
| `case extends Point:` | a struct with the fields of `Point` |
| `case in Status:` | one member of `Status` |
| `case _:` | everything |

A type `match` can't stand inside another type. It is the whole of an alias, or of [a type inside a struct](/reference/associated-types/).

## Naming a part

`infer I` in a case means "whatever type stands here, call it `I`". It works in every place where a type can stand:

```ista
type IdOf<T> = match T:
  case { id: infer K }: K
  case _: None

type ResultOf<F> = match F:
  case fn(...infer A) -> infer R: R

type ArgsOf<F> = match F:
  case fn(...infer A) -> infer R: A

const id: IdOf<{ id: Int, name: String }> = 17
const args: ArgsOf<fn(Int, String) -> Bool> = (1, "a")
```

`...infer A` takes all the parameters of a function together, as a [tuple](/reference/tuples/).

## A union goes through one member at a time

Each member of a union is matched by itself, and the results are joined. `ItemOf<Array<Int> | String>` is therefore `Int | String`.

A member that no case takes drops out. That makes a filter:

```ista
type OnlyText<T> = match T:
  case String: T

const text: OnlyText<Int | String | None> = "lamp"      # only a String is left
```

If nothing is left, the type is `Never`, which has no values.

## Matching a union whole

Since members go through one by one, no case ever sees all of `Status`. A tuple isn't a union, so putting the type into a tuple of one keeps it whole. `exactly` then asks whether it is this very type:

```ista
type IsStatus<T> = match (T,):
  case (exactly Status,): true
  case _: false

const whole: IsStatus<Status> = true
const part: IsStatus<"draft"> = false
```

A tuple also lets you match two types at once: `match (A, B):` with cases such as `case (Int, Int):`.

## Types that go deep

An alias may use itself in a case. With that, the form's data can be worked out, however deep its fields go:

```ista
type DataOf<D> = match D:
  case TextField: String
  case Choice<infer T>: T
  case Repeat<infer R>: Array<DataOf<R>>
  case {}: { [F in keyof(D)]: DataOf<D[F]> }

const data: DataOf<OrderForm> = struct{customer: "Sam", quantity: 2, notes: ["ring twice"]}
```

1. `OrderForm` is none of the three fields, but it is a struct, so the last case takes it. The result has a field for each of its fields.
2. For `notes`, `D[F]` is `Repeat<TextField>`. The third case makes it an `Array` of the data of `TextField`.
3. The data of a `TextField` is a `String`, and there it ends.

`OrderData` is no longer needed. A form inside a form works too, by the same last case. Each step must come closer to an end: an alias that leads back to itself with nothing around it is an error.

## What generic code can do with one

Two things surprise. The first is at the call. Many types have a `String` as their data, so from the data alone the compiler can't tell the form:

```ista error 5100
fn store<D>(data: DataOf<D>): ()

fn example(): store("Sam")
```

`store<TextField>("Sam")` says it. So does another parameter, such as `form: D`.

The second is in the body. There `D` can still be anything, so which case will fit isn't known. A value of `DataOf<D>` can be kept and passed on. It can also go where the types of all the cases could go. But the body can't make one, since no value is right for every `D`:

```ista error 5001
fn first<T>(value: T) -> ItemOf<T>: value
```

## A better message for no match

If no case fits, the user of your alias meets a `Never` and may not know why. `@OnEmpty` above the alias says it in your words, with the type in place of `{T}`:

```ista error 5001
@OnEmpty{"wants a list, given {T}"}
type Listed<T> = match T:
  case Array<infer I>: I

fn show(item: Listed<Int>): ()
fn example(): show(1)
```
