---
title: Code for either mark
description: A mark parameter lets one function serve durable and live code. Libraries need it for functions that take a function, such as one that runs any work twice.
references:
  - docs/spec/09-marks/02-mark-parameters.md
  - docs/spec/09-marks/03-requirement-marks.md
  - docs/spec/09-marks/01-marks-and-the-data-rule.md
---

A function marked `ista` can't be called from live code, nor the other way round. A helper that runs some work twice would therefore have to be written twice, word for word the same. With the [mark](/reference/marks/) as a type parameter, it is written once.

## An async function without a mark already does

An `async fn` without a mark takes the mark of whoever calls it:

```ista
async fn pause(): await time.delay(1s)
```

Nothing more is needed until the function has type parameters or takes a function that waits. Then its head must name the mark, because the types in it depend on which one it is.

## A mark as a parameter

`twice` runs the work it is given two times and gives both results:

```ista
K async fn twice<K in Persistence, T>(work: Fn<(), Future<T, K>, K>) -> (T, T):
  const first = await work()
  (first, await work())
```

- **`K` before `async fn`** stands where `ista` or `live` would.
- **`K in Persistence`** says that `K` is one of the two. `Persistence` is the name for both together, and the types of the two marks are written `Ista` and `Live`.
- **`Fn<(), Future<T, K>, K>`** is a [function type](/reference/packs/) in its long form, which has a place for the mark: no parameters, a result that arrives later, and the mark `K`. For `K` as `Ista` it is the same as `ista async fn() -> T`.

Each call finds `K` from the function it passes. `priceAt` is a live function of the host, and `answered` is durable:

```ista
ista async fn answered(votes: Inbox<Bool>) -> Bool: await votes.receive()

ista async fn both(votes: Inbox<Bool>) -> (Bool, Bool): await twice { await answered(votes) }

live async fn compared(address: String) -> (Int, Int): await twice { await priceAt(address) }
```

A function that doesn't wait can also be plain, so its mark may be a third thing, none. This one calls a function for each item of a list:

```ista
M fn each<T, M: Persistence = Never>(items: Array<T>, f: Fn<(T,), Unit, M>):
  for item in items: f(item)

fn show(texts: Array<String>): each(texts) fn(text): ()
ista fn sendAll(box: Inbox<String>, texts: Array<String>): each(texts) fn(text): box.send(text)
live fn drawAll(texts: Array<String>): each(texts) fn(text): redraw(text)
```

- **`M: Persistence`**, with a colon, allows `Ista`, `Live` or no mark at all, which is written `Never`.
- **`= Never`** is the default: no mark, unless the call says otherwise.
- **`Fn<(T,), Unit, M>`** takes one `T` and gives nothing back. `(T,)` is the list of its parameters, a tuple of one.

:::caution[Watch out]
Some calls give nothing to find `M` by, such as one that leaves an optional function out. With `= Never` it is then no mark. Without that default the compiler "can't infer 'M'" (error 5100), and the call must write it, as in `repeat<Never>(none)`. A `K` in the same place is the mark of the calling code.
:::

## In a trait

A function in a [trait](/reference/traits/) can have a mark like any other. `Notifier` asks for a durable one:

```ista
trait Notifier:
  ista fn send(self: Self, text: String)

struct Desk { questions: Inbox<String> }
ista fn send(self: Desk, text: String): self.questions.send(text)

struct Nobody
fn send(self: Nobody, text: String): ()
```

Both types meet it. A plain function always may stand in, since durable code can call it too. A live one may not.

| In the trait | A type meets it with |
| --- | --- |
| `ista fn send(self: Self)` | an `ista` or a plain function |
| `async fn fetch(self: Self)` | a function that works for both marks: an `async fn` without a mark, one with a `K`, or a plain one |
| `K fn send(self: Self)` in `trait Notifier<K in Persistence>` | a function of the mark that the trait is used with, `Notifier<Live>` for example |
| `Self.Mode fn send(self: Self)` beside `type Mode in Persistence` | a function of the mark that the type itself names, `type Mode = Live` |

The last one is how [`await` works](/reference/awaitables/) on types of both kinds. Generic code of your own can't call such a function, because it can't know the mark. Give the trait a `K` for that.

## What generic code may hold

A durable function can't hold an open connection, but it can have a type parameter `T` that might be one. Nothing is wrong with that, because whoever calls it names the type and has to be allowed to hold it. So `fn first<T>(items: Array<T>) -> T` needs no mark, whatever the list has in it.

A [type that a trait asks for](/reference/associated-types/) is different, because no caller names it. It has to be plain data, unless the trait says more. `Socket` here is a live type of the host:

```ista error 5101
extern live struct Socket

trait Opener:
  type Data
  live fn close(self: Self, data: Self.Data)

struct Line implements Opener:
  number: Int
  type Data = Socket

live fn close(self: Line, data: Socket): redraw("closed")
```

With `type Data: DataKind<Live>` in the trait, `Line` meets it. `DataKind<Ista>` allows durable data in the same way.
