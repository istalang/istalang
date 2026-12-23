---
title: Reading compiler errors
description: What each part of a message from the ista command tells you, and what to write for the errors a newcomer meets first.
references:
  - src/foundation/diagnostics/code-blocks.ts
  - src/foundation/diagnostics/render.ts
  - src/foundation/diagnostics/diagnostic.ts
  - docs/spec/11-control-flow-and-patterns/04-exhaustiveness.md
  - docs/spec/10-expressions-and-operators/04-optionals.md
  - docs/spec/09-marks/01-marks-and-the-data-rule.md
  - docs/spec/07-variables-and-references/02-value-semantics-and-handles.md
  - docs/spec/06-functions/05-trailing-lambdas.md
  - src/foundation/diagnostics
next:
  - tools/cli
  - tools/editors
  - reference/testing
---

The compiler checks a whole program before any of it runs, and `ista check` lists every problem it finds. Here a function promises a text and gives a number:

```ista error 5001 title="orders.ista"
fn label(order: Order) -> String:
  order.total
```

- **The place** comes first, as `file:line:column`. Most terminals open the file there when you click it.
- **The code**, here 5001, names the kind of problem. It stays the same when the wording changes, so it is what to search for.
- **The sentence** says what is wrong, here what the compiler expected and what it found. A number in parentheses at its end is a section of the language's specification.
- **The marks** (`^^^`) stand under the exact part that is wrong. A `note:` below them points at a second place that explains the first.

An **error** stops the program from running. A **warning** doesn't: it points at code that runs but is probably not what you meant, and says what to write instead.

One mistake can cause several errors, so fix the first and check again.

## A future that goes nowhere

This function starts a charge and does nothing with it:

```ista error 5025
ista async fn close(order: Order):
  askCard(order.id, order.total)
  sendInvoice(order)
```

Calling an async function starts it and gives a future, a value that arrives later. A call runs only as long as something holds its future. Nothing holds this one, so the charge would be stopped at once.

Write `await askCard(…)` to wait for the result. To let it run beside the next lines, keep it in a constant and await that later. [Futures](/reference/futures/) has more ways to hold one.

## A case left out

A payment is `Paid`, `Declined` or `Expired`, and this `match` forgets the last:

```ista error 5400
fn receipt(payment: Payment) -> String:
  match payment:
    case Paid(by, amount): `${by} paid ${amount}`
    case Declined(reason): reason
```

A `match` covers every value its input can have, because a forgotten one would leave it without a result. The message names an example of what is missing.

Add the case: `case Expired: "too late"`. When an enum gets a new variant, this error shows each `match` that has to change. [Match and patterns](/reference/patterns/) has every form of a case.

## A misspelled name

The constant is `total`, and the text asks for `totl`:

```ista statements error 4000
const total = 40
sendEmail("sam@shop.example", `Please pay ${totl}`)
```

No declaration or import in this file has that name. Look at the spelling first. If it is right, the name lives in another file and needs an [import](/reference/modules/).

## A value that may be missing

Not every customer has an email address:

```ista error 5001
fn notifyPaid(customer: Customer):
  sendEmail(customer.email, "Your payment arrived.")
```

`email` is a `String?`, which is either a text or `none`, and `sendEmail` can do nothing with `none`. So you say what happens then.

Give a value in its place, `customer.email ?? "office@shop.example"`, or test first: after `if customer.email is not None:` it is a `String`. [Values that may be missing](/reference/optionals/) has the other ways.

## Durable code called from plain code

Here a function without a mark calls one marked `ista`:

```ista error 5606
ista const payments = Inbox.create<Int>()
ista fn paid(euros: Int): payments.send(euros)

fn payHalf(order: Order): paid(div(order.total, 2))
```

`paid` reaches an inbox, which exists only inside a running instance. A plain function can be called from anywhere, also where there is no instance, so it can't call `paid`.

Put the mark on the caller too: `ista fn payHalf`. [Durable and live code](/concepts/durable-and-live/) explains the marks.

## A copy you didn't ask for

This function adds an item to a list that its caller still has:

```ista error 5230
fn withGift(items: Array<Item>, gift: Item) -> Array<Item>:
  let all = items
  all.push(gift)
  all
```

`items` and `all` lead to one list, and `items` still belongs to the caller. The `push` would therefore have to copy the whole list first, which nothing in the code shows. The `note:` points at that `push`.

If you want the copy, write `let all = clone(items)`. [Copies and clone](/reference/copies/) says when one is needed.

## A call inside a call made later

A new instance gets an id that is worked out in the same line:

```ista statements error 2140
_ = spawn place(random.uuid())
```

`spawn place(…)` doesn't call `place` here: the new instance does, later. `random.uuid()` looks as if it ran now, but it would run later too, so the compiler asks which one you mean. `onExit`, `runtime.delegate` and `hold` take a call in the same way.

- **To run it now,** work the value out first: `const id = random.uuid()`, then `spawn place(id)`.
- **To run it later,** use braces: `spawn { place(random.uuid()) }`.

[Blocks after a call](/reference/trailing-lambdas/) has the whole rule.

## What the numbers mean

The first digit tells what kind of problem it is:

| Codes | About |
| --- | --- |
| 1000s and 2000s | how the code is written: characters, brackets, indentation, the order of words |
| 3000s | finding a module |
| 4000s | names: missing, declared twice, imported wrongly |
| 5000s | types, and what may be done with a value |
| 6000s | packages and `package.ista` |
