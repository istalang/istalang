---
title: A tour of the language
description: Everyday Ista on one page, shown on the order of a small shop, from variables to waiting for a payment. It is enough to follow the programs in these docs.
references:
  - docs/spec/00-cheat-sheet/00-cheat-sheet.md
next:
  - tutorials/approval
  - concepts/values-and-handles
---

If you know Python, TypeScript or Kotlin, most of this looks familiar. A small shop provides the examples, and each part links to the page with the full rules.

## Values and variables

A `const` never changes, and a `let` can:

```ista statements
const shop = "Lamps & More"
let open = 2
open += 1
const text = `${shop} has ${open} open orders`
const patience = 5d
```

Types are worked out from the values, so `open` is an `Int`, a whole number. Text in backticks takes in values with `${…}`. A number with a unit, such as `5d` or `90s`, is a length of time. More in [Variables and constants](/reference/variables-and-constants/).

## Functions

Parameters have types, and may have a default:

```ista
fn withShipping(total: Int, shipping: Int = 5) -> Int:
  total + shipping

fn examples() -> Array<Int>:
  [withShipping(40), withShipping(40, shipping: 9)]    # 45 and 49
```

The last line of a function is its result, so `return` is needed only to leave early. An argument can be given by its name. More in [Functions](/reference/functions/).

## Lists and maps

Both stand in square brackets. A map has a key before each value:

```ista statements
const prices = [40, 15, 120]
const first = prices[0]                              # 40
const tenth = prices.at(9)                           # none: there is no tenth
const large = [for price in prices if price > 30: price]   # [40, 120]

const stock = ["lamp": 4, "desk": 0]
for product, count in stock:
  if count == 0: log.info(`${product} is sold out`)
```

`prices[9]` would stop the program, since asking for an item that isn't there is a mistake. `at` is for when it may be missing. More in [Arrays](/reference/arrays/), [Maps](/reference/maps/) and [Comprehensions](/reference/comprehensions/), which are lists made by a loop.

## Structs

A struct groups values under names. It is built with braces:

```ista
struct Item { name: String, price: Int }
struct Order { id: String, items: Array<Item>, total: Int }

const lamp = Order{id: "17", items: [Item{name: "Lamp", price: 40}], total: 40}
const free = Order{...lamp, total: 0}        # a copy with another total

fn isLarge(self: Order) -> Bool: self.total > 500
```

A function whose first parameter is `self` is called with a dot: `lamp.isLarge()`. More in [Structs](/reference/structs/) and [Methods](/reference/methods/).

## Enums and match

An enum lists the forms a value can take, and each form can have fields of its own:

```ista
enum Payment { Paid(by: String, amount: Int), Declined(reason: String), Expired }

fn describe(payment: Payment) -> String:
  match payment:
    case Paid(by, amount): `${amount} euros from ${by}`
    case Declined(reason): `declined: ${reason}`
    case Expired: "nobody paid"
```

`match` chooses by the form and takes the fields out. If a case is missing, the program doesn't compile. More in [Enums](/reference/enums/) and [Match and patterns](/reference/patterns/).

## A value that may be missing

`String?` is a `String` or `none`. The compiler has you deal with `none` before you use the text:

```ista
struct Customer { name: String, email: String? }

fn contact(customer: Customer) -> String:
  customer.email ?? "no email"               # a value in its place

fn hasShopEmail(customer: Customer) -> Bool:
  if customer.email is not None: customer.email.endsWith("@shop.example")
  else: false
```

After the test, `customer.email` is a `String`. More in [Values that may be missing](/reference/optionals/).

## A call that may fail

There are no exceptions. A function that can fail returns a `Result`, which is `Ok` with a value or `Err` with an error:

```ista
fn amountOf(text: String) -> Result<Int>:
  const euros = Int.parse(text)?
  if euros <= 0:
    return Err(Error{message: "The amount must be positive.", code: "amount"})
  Ok(euros)
```

The `?` takes the value out of an `Ok`, or returns the `Err` to the caller at once. More in [Results and panics](/reference/errors/).

## Functions as values

A function can be written where it is needed, and given to another:

```ista statements
const doubled = [40, 15, 120].map(fn n: n * 2)      # [80, 30, 240]
const large = [40, 15, 120].filter { it > 100 }     # [120]
```

Braces after a call are a function too, whose one parameter is called `it`. More in [Functions as values](/reference/closures/).

## Files and imports

A file holds declarations, and other files can import them. The standard library stands under `/std`:

```ista
from '/std/inbox' import Inbox
from '/std/log' import * as log
from '/std/time' import * as time
```

Your own files are found by their path: `from './orders' import Order` reads `orders.ista` beside this file. A name that begins with `_` stays private to its file. More in [Modules and imports](/reference/modules/).

## The world outside

A program can't send an email by itself. It declares what it needs, and your application, called its host, provides it:

```ista
extern fn sendInvoice(order: Order)
extern fn sendEmail(to: String, text: String)
extern live async fn charge(id: String, total: Int) -> Result<String>
```

The first two answer at once. `charge` asks a card service and takes a moment, which `live async` says. More in [A program and its host](/concepts/host/).

## Waiting

An `ista async fn` can wait as long as it has to, because its state is saved at every `await`:

```ista
ista async fn invoice(order: Order, email: String):
  sendInvoice(order)
  await time.delay(3d)
  sendEmail(email, `Order ${order.id} isn't paid yet.`)
```

If the process stops during the three days, the program goes on afterwards, and the invoice isn't sent again. More in [Awaits and commits](/concepts/awaits-and-commits/).

## Two things at once

`select` waits for several things and goes on with the first. Here that is a payment or the end of two weeks:

```ista
ista const payments = Inbox.create<Int>()
ista fn paid(euros: Int): payments.send(euros)

ista async fn place(order: Order) -> String:
  sendInvoice(order)
  await select:
    case payments.receive() as euros: `paid ${euros} euros`
    case time.delay(14d): "cancelled"
```

`payments` is an inbox, a queue of messages. Your application calls `paid` when money arrives, and `place` receives it. The timer is then called off. More in [select](/reference/select/) and [Instances and messages](/concepts/instances-and-messages/).
