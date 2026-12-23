---
title: Keeping and changing an argument
description: 'The words mut, esc and confined say what a function does with its arguments: change a copy of its own, keep them after the call, or change nothing else.'
references:
  - docs/spec/06-functions/01-function-declarations.md
  - docs/spec/06-functions/04-function-types-and-closures.md
---

A caller needs to know whether a function only reads what it is given. If it keeps a list, or changes a copy of it, two holders may share that list, and one of them has to write a [`clone`](/reference/copies/). A word before the parameter's name says so:

| Word | The function | The caller |
| --- | --- | --- |
| none | only reads it | notices nothing |
| `mut` | changes a copy of its own | never sees the change, but may need a `clone` |
| `esc` | keeps it after the call | may need a `clone` |

This is one of each:

```ista
struct Item { name: String, price: Int }
struct Order { id: String, items: Array<Item>, total: Int }

fn sorted(mut names: Array<String>) -> Array<String>:
  names.sort()
  names

fn addOrder(day: &Array<Order>, esc order: Order): day.push(order)
```

`sorted` puts its own copy in order. `addOrder` puts the order into the caller's list, where it stays when the call is over.

## `mut`: the function's own copy to change

Without the word, a parameter is constant. With it, the function can change it as if it were a `let`, and the caller's value stays as it was.

If the caller goes on using a list that the function changes, there are two holders, so the caller writes the `clone`:

```ista
fn withGuest(mut names: Array<String>) -> Array<String>:
  names.push("guest")
  names

fn added(names: Array<String>) -> Int:
  withGuest(clone(names)).length() - names.length()
```

## `esc`: the function keeps the argument

An argument is kept when it goes into something that lives on after the call: an inbox, a [shared struct](/reference/shared-structs/), a `&` parameter, a closure that is itself kept, or the `esc` parameter of another function. Most people first meet the word when they send an order to an inbox:

```ista error 5180
ista const orders = Inbox.create<Order>()

ista fn submit(order: Order): orders.send(order)
```

`ista fn submit(esc order: Order)` is right. The word is for the caller, who may have to write a `clone` to keep a list of its own.

It is asked only where a copy could cost something: for a value that holds a list, a map or an [`any(…)`](/reference/any-types/), or one whose type is a [type parameter](/reference/generics/). An `Order` holds a list of items, so it needs the word. An `Item` holds a text and a number, so it doesn't.

Giving an argument back isn't keeping it, since the caller gets it at once. A function is the exception, because it may be called later. One that you store or give back is written `esc`:

```ista
fn both(esc first: fn() -> Unit, esc second: fn() -> Unit) -> fn() -> Unit:
  fn(): { first(); second() }
```

## `confined`: it changes nothing else

`confined` stands before `fn`, and is a promise about the whole function: it changes its parameters and nothing beyond them, such as an inbox of the file. The compiler checks it:

```ista error 5186
ista const names = Inbox.create<String>()

ista confined fn announce(order: Order): names.send(order.id)
```

## In a function's type

The words mean the same in a type: `fn(mut Array<Int>) -> Int` changes its own copy, and `fn(esc Order) -> Unit` keeps the order.

A [lambda](/reference/closures/) takes its words from the type it is given to. If that type has no `esc`, a lambda that keeps its value keeps a `clone` of it:

```ista
fn each(orders: Array<Order>, work: fn(Order) -> Unit):
  for order in orders: work(order)

fn collect(orders: Array<Order>, day: Shared<Array<Order>>):
  each(orders, fn(order): day->value.push(clone(order)))
```

## What the compiler tells you

- **A missing `esc` is an error.** The message offers the word, or a `clone` where the value is kept, which spares the caller.
- **A `mut` or `esc` that isn't needed gets a warning.**
- **Either word on a number, a text or a handle is an error,** since keeping one never copies anything. A function takes only `esc`. To count with a number you were given, put it in a `let`: `let left = count`.
- **A `&` parameter takes neither word.** It is the caller's variable, not a value of your own.
