---
title: A type that is one of a few
description: A type parameter written S in Status stands for exactly one member of a union. It is for code that must know which one it handles, such as a report line for paid orders only.
references:
  - docs/spec/08-generics-and-traits/01-generics.md
---

A report counts the orders of each status. The revenue may only be taken from the paid ones, but nothing in the types says so, and the wrong line goes in unnoticed:

```ista
type Status = "draft" | "sent" | "paid"

struct Tally { status: Status, count: Int, total: Int }

fn revenue(paid: Tally) -> Int: paid.total
fn wrong(drafts: Tally) -> Int: revenue(drafts)       # compiles, and is a bug
```

A type of its own for each status would prevent it, at the price of three structs with the same fields. A type parameter that stands for one status gives the three types from one declaration.

## `S in Status`

`S in Status` is read "`S` is one member of `Status`". Each use picks one, and the compiler knows which:

```ista
struct Entry<S in Status> { status: S, count: Int, total: Int }

fn entry<S in Status>(orders: Array<Order>, status: S) -> Entry<S>:
  const found = orders.filter(fn order: order.status == status)
  Entry{status, count: found.length(), total: found.reduce(0) fn(sum, order): sum + order.total}

fn paidEntry(orders: Array<Order>) -> Entry<"paid">: entry(orders, "paid")
```

The [condition](/reference/type-conditions/) with a colon, `S: Status`, looks close but allows more:

| Given | `S in Status` | `S: Status` |
| --- | --- | --- |
| `"draft"` | `S` is `"draft"` | `S` is `"draft"` |
| a value that is `"draft"` or `"sent"` | refused | `S` is `"draft" \| "sent"` |
| a plain `Status` | refused | `S` is `Status` |

With the colon, `S` may be several members, even all of them. With `in`, the body can count on one. Use `in` when the code differs for each member, and the colon when you only hand the value back.

The members can be types of any kind. `T in Int | String` stands for one of these two.

## Its value is its name

A type such as `"draft"` has a single value, so to know the type is to know the value. Where all members are [literals](/reference/literal-types/), the body can therefore use `S` as a value. The function needs no argument at all:

```ista
fn label<S in Status>() -> String:
  match S:
    case "draft": "Not sent yet"
    case "sent": "Waiting for payment"
    case "paid": "Done"

fn example() -> String: label<"draft">()          # "Not sent yet"
```

With `S: Status` this is refused, because `S` could be several members, and then names no one value. The message suggests `in`:

```ista error 5890
fn name<S: Status>() -> String: S
```

## A union has to be narrowed first

An order's status is known only when the program runs. It may be any member, so it can't be passed on as one:

```ista error 5130
fn all(orders: Array<Order>, status: Status) -> Int: entry(orders, status).count
```

A `match` finds out which it is. In each case, `s` has the type of that one member:

```ista
fn countOf(orders: Array<Order>, status: Status) -> Int:
  match status:
    case "draft" as s: entry(orders, s).count
    case "sent" as s: entry(orders, s).count
    case "paid" as s: entry(orders, s).count
```

The cases look alike, but each calls `entry` for another type. If this appears often, the function probably wants a plain `Status` and no type parameter.

## In a struct

Each `Entry` now carries its status in its type, so the mistake from the beginning no longer compiles:

```ista error 5001
fn revenueOf(paid: Entry<"paid">) -> Int: paid.total

fn wrongAgain(drafts: Entry<"draft">) -> Int: revenueOf(drafts)
```

`Entry<Status>` isn't a type, since `S` must be one member. For "an entry of any status", write the union, `Entry<"draft"> | Entry<"sent"> | Entry<"paid">`.
