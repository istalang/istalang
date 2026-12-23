---
title: Types a trait asks for
description: An associated type is a type that belongs to another type and is read from it, as NumberField.Data. It lets generic code name what a type gives without being told it separately.
references:
  - docs/spec/05-declarations/02-structs.md
  - docs/spec/08-generics-and-traits/02-traits.md
  - docs/spec/08-generics-and-traits/01-generics.md
---

A form has fields of several kinds, and each gives data of its own type: a text field a `String`, a number field an `Int`. A [trait](/reference/traits/) with a type parameter can say so:

```ista
struct NumberField { typed: String }

trait FieldOf<T>:
  fn read(self: Self) -> T?

fn read(self: NumberField) -> Int?:
  match Int.parse(self.typed):
    case Ok(number): number
    case Err(_): none

struct AnswerOf<T, F: FieldOf<T>> { field: F, saved: T? }

fn ageOf(answer: AnswerOf<Int, NumberField>) -> Int?: answer.field.read() ?? answer.saved
```

But whoever writes `AnswerOf<Int, NumberField>` states the `Int` again, although `NumberField` has already settled it. Each struct and function that holds a field takes two type parameters for one choice.

## A type inside a struct

A struct can name a type among its fields. It isn't a field: no value is stored for it. It belongs to the type, and is read with a dot:

```ista
struct TextField:
  typed: String
  type Data = String

struct NumberField:
  typed: String
  type Data = Int

const nobody: NumberField.Data = 0        # an Int
```

Such a type can use the struct's own parameter, and an enum may have one too. Below, `Choice<Int>.Data` is `Int`:

```ista
struct Choice<T>:
  options: Array<T>
  type Data = T
```

## A trait that asks for one

`type Data` in a trait says that the type must name one, without saying which. `Self.Data` is then the one it names:

```ista
trait FormField:
  type Data
  fn read(self: Self) -> Self.Data?

fn read(self: TextField) -> String?: if self.typed == "": none else: self.typed
fn read(self: NumberField) -> Int?:
  match Int.parse(self.typed):
    case Ok(number): number
    case Err(_): none

struct Answer<F: FormField> { field: F, saved: F.Data? }

fn valueOf<F: FormField>(answer: Answer<F>) -> F.Data?: answer.field.read() ?? answer.saved

fn age(answer: Answer<NumberField>) -> Int?: valueOf(answer)
```

One parameter is left. `F.Data` is the data of whatever field `F` is, so `valueOf` on an `Answer<NumberField>` gives an `Int?`, and on an `Answer<TextField>` a `String?`.

Only a struct or an enum can declare such a type, in its own declaration. You can't add one to `String` or to somebody else's struct from outside.

A trait like this can't stand in `any(…)`, so there is no `Array<any(FormField)>`. With only [an `any`](/reference/any-types/) in hand, nobody could say what type `read` gives.

## With a condition

Inside generic code, nothing is known about `F.Data`. It can be passed on and compared with `==`, as a value of a type parameter can. To print it, the body needs a promise, and the trait can ask for that with a [condition](/reference/type-conditions/):

```ista
trait Shown:
  type Data: Stringable
  fn read(self: Self) -> Self.Data?

fn summary<F: Shown>(field: F) -> String:
  match field.read():
    case None: "left empty"
    case value: `answered ${value}`

fn example() -> String: summary(NumberField{typed: "42"})      # "answered 42"
```

A field whose data has no `toString` is now refused at the call to `summary`.

## A parameter or a type inside?

The question is who chooses the type:

| Who chooses | Write | Such as |
| --- | --- | --- |
| whoever uses the type | a parameter | `Array<T>`: a list can be of anything |
| the type itself | a type inside | `NumberField` always gives an `Int` |

A type has only one inside type of each name. So a type that should meet a trait in two ways, such as converting from both an `Int` and a `String`, needs a trait with a parameter.

## Give the type argument yourself

The compiler reads `Data` from a type, but can't go back from the data to the type. An `Int` is the `Data` of a `Choice<Int>`, and of `NumberField` too. So this call has nothing that tells `T`:

```ista error 5100
fn only<T>(option: Choice<T>.Data) -> Choice<T>: Choice{options: [option]}

fn example(): only(5)
```

`only<Int>(5)` says it. So does a place that expects a `Choice<Int>`.
