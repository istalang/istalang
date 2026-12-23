---
title: Generics
description: Functions and types can take types as parameters. Calls work them out from the arguments.
references:
  - docs/spec/08-generics-and-traits/01-generics.md
  - docs/spec/08-generics-and-traits/05-type-conditions.md
  - docs/spec/04-types/02-unions.md
  - docs/spec/04-types/03-literal-types.md
next:
  - reference/type-conditions
  - reference/traits
  - reference/computed-types
---

```ista
struct Pair<A, B> { first: A, second: B }

fn swap<A, B>(pair: Pair<A, B>) -> Pair<B, A>:
  Pair{first: pair.second, second: pair.first}

fn largest<T: Comparable>(items: Array<T>) -> T?:
  let best = items.at(0)
  for item in items:
    if best is not None and item > best: best = item
  best

fn example() -> Int?:
  largest([3, 9, 4])                     # 9
```

## Conditions

Inside the body, a `T` can be copied, passed on and compared with `==`. For more, say what `T` must be, after a colon. `T: Comparable` allows `<` and `>`. `T: Comparable & Stringable` asks for both. [Type conditions](/reference/type-conditions/) has every form.

The body is checked once, on its own. So a call can fail to meet a condition, but never causes an error inside the function.

## Type arguments

They come from the arguments and from the type the call is expected to have. Write them when neither says enough:

```ista
fn read<T: Parsable>(text: String) -> T?:
  match T.parse(text):
    case Ok(value): value
    case Err(_): none

fn example() -> Int?: read<Int>("42")
```

- A literal gives its general type: `box("draft")` makes a `Box<String>`. To keep `"draft"`, use `S in Status`, below.
- Several arguments for one `T` must agree on one type. Together with `none`, they agree on an optional.
- The compiler never makes up a union. `both(1, "a")` for `fn both<T>(a: T, b: T)` is an error until you write `both<Int | String>(1, "a")`.
- A method's `self` fixes its types: for an `xs: Array<Int>`, `xs.includes(none)` is an error, not a wider array.
- Trailing ones with a default may be left out.
- Every type parameter must be used in the function, or it is an error.

## Defaults

`enum Result<T, E = Error>` lets you write `Result<Int>`. A default may use the parameters before it.

## One choice from several

`<S in Status>` stands for exactly one member of a union. The function knows which:

```ista
type Status = "draft" | "sent" | "paid"

struct Entry<S in Status> { state: S, count: Int }

fn entry<S in Status>(state: S, count: Int) -> Entry<S>: Entry{state, count}

const drafts = entry<"draft">
```

A value that may be several members doesn't fit, and neither does the type `Entry<Status>`. Test the value first, so its type is one of them. When all members are literals, `S` can also be read as a value inside the function.

## Any number of parameters

`<...A>` stands for a list of types. It lets one function wrap another, whatever it takes:

```ista
fn counted<...A, R>(calls: Shared<Int>, esc f: fn(...A) -> R) -> fn(...A) -> R:
  fn(...args: A) -> R: {
    calls->value += 1
    f(...args)
  }
```

`args` is a tuple. It can be kept, compared and spread into another function that takes `...A`. A function can have one such parameter, last, and types can't have any.

## When types with parameters fit each other

An `Array<Int>` fits an `Array<Int?>`, since every item fits. A `Slot<Int>` doesn't fit a `Slot<Int?>`, since the other side could put a `none` in. The compiler works out which case a type is:

| The type | `X<A>` fits `X<B>` when |
| --- | --- |
| only gives its `T` out, as arrays and most structs do | `A` fits `B` |
| only takes a `T` in, such as a struct holding a `fn(T)` | `B` fits `A` |
| does both, or is a handle: `Slot`, `Shared`, `Inbox`, a map's key | they are the same type |

To state it, and have it checked, write `gives` or `takes` before the parameter: `struct Source<gives T>`.

## `<` as a comparison

`f(a < b, c > d)` compares, since variables are lowercase. If a comparison with a PascalCase name is read as type arguments, add parentheses.

## Limits

A generic function that calls itself with an ever larger type, such as `f<Array<T>>` inside `f<T>`, is an error.
