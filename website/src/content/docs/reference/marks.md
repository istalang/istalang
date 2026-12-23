---
title: Marks
description: ista marks durable code, live marks code that belongs to the running process, and no mark means plain code both can call.
references:
  - docs/spec/09-marks/01-marks-and-the-data-rule.md
  - docs/spec/09-marks/02-mark-parameters.md
  - docs/spec/09-marks/03-requirement-marks.md
  - docs/spec/07-variables-and-references/04-sendable-and-inert-types.md
  - docs/spec/14-persistence/00-persistence.md
  - docs/spec/08-generics-and-traits/04-built-in-traits.md
  - website/src/content/docs/concepts/durable-and-live.md
next:
  - concepts/durable-and-live
  - reference/closures
  - reference/awaiting
---

```ista
from '/std/runtime' import * as runtime
from '/std/time' import * as time

fn total(prices: Array<Int>) -> Int:                     # plain: anyone may call it
  prices.reduce(0) fn(sum, price): sum + price

ista async fn order(prices: Array<Int>) -> Result<String>:
  const amount = total(prices)
  await time.delay(1d)                                   # durable: saved here
  await runtime.delegate charge(amount)                  # asks live code to do it

live async fn charge(amount: Int) -> Result<String>:     # live: waits in memory
  await callBank(amount)
```

[Durable and live code](/concepts/durable-and-live/) says when to write which. This page has the rules.

## Who may call whom

| Code | May call and hold |
| --- | --- |
| `fn` | plain code and plain data only |
| `ista fn`, `ista async fn` | plain and `ista` |
| `live fn`, `live async fn` | plain and `live` |

An operator, a `for` loop and cleanup call functions too, `op_add`, `iterate` and `dispose`, and follow the same rule.

`ista` and `live` never call each other directly. Durable code hands work to live code with [`runtime.delegate`](/reference/awaiting/#work-that-touches-the-outside). Live code calls durable code [into a context](/reference/programs/#contexts).

```ista error 5607
ista fn order(amount: Int):
  ping()
```

## It follows the data

Some values belong to one kind of code: a future, a timer, a slot, an inbox, an open socket. A function that touches one needs its mark, even without waiting:

```ista error 5609
from '/std/inbox' import Inbox

fn same(first: Inbox<String>, second: Inbox<String>) -> Bool: first == second
```

Write `ista fn same`. The mark is always written, never guessed. Only a `fn(x): …` value takes its mark from its surroundings.

A struct can't mix `ista` data with `live` data. Holding a *function* of either kind is fine, since that calls nothing.

## `async` without a mark

A plain `async fn` works in both kinds of code. It takes the mark of its caller, and can only call plain code and functions that work for both, such as `time.delay`:

```ista
async fn pause(): await time.delay(1s)
```

It can't have type parameters. Name the mark for that, as below. An `async fn` inside a function always needs its mark.

## Code for either mark

A library function that takes a function should work with both kinds. Give the mark a name:

```ista
K async fn twice<K in Persistence, T>(work: Fn<(), Future<T, K>, K>) -> T:
  _ = consume(await work())
  await work()

M fn each<T, M: Persistence = Never>(items: Array<T>, f: Fn<(T,), Unit, M>):
  for item in items: f(item)
```

`K in Persistence` is `Ista` or `Live`: an async function always has one. `M: Persistence = Never` may also be neither, for a function that doesn't wait.

## Sendable values

Values that go to another instance or to the host must be *sendable*: complete on their own, with nothing left behind.

| Sendable | Not sendable |
| --- | --- |
| numbers, text, `none`, literals | futures, slots, inboxes |
| structs, enums, tuples, arrays and maps of sendable values | `Shared` and other shared structs, `WeakRef` |
| `Instance<T>` | plain functions, and closures over a `let` |
| `sendable fn` values | `any(…)`, unless it names `Sendable` |

You don't declare it. The compiler works it out, and says so where it matters:

```ista error 5647
ista async fn start(count: Int):
  let total = count
  total += 1
  spawn report(total)
```

Copy it into a constant first: `const now = total`, then `spawn report(now)`.

In generic code, ask for it: `T: Sendable`. A function type can ask as well: `sendable fn() -> T`.

## Inert values

A value is *inert* when nothing it holds needs cleaning up. Everything sendable is inert, and so is a `Shared<Int>`. A future or an inbox isn't. You meet the word in `inert fn` and `T: Inert`, which libraries use for [callbacks they keep](/reference/closures/#a-closure-and-cleanup).

## In traits

A trait's function has a mark like any other. A type meets it with a function of that mark or a plain one. `async fn fetch(self: Self)` without a mark asks for one that works in both.

A type can choose its mark through a type of its own, `type Mode in Persistence`, used as `Self.Mode fn`. When a [type a trait requires](/reference/traits/#types-a-trait-requires) may hold such data, its condition must say so: `type Data: DataKind<Live>`. Without that it is plain.
