---
title: Narrowing
description: Narrowing means that a test gives a variable a smaller type in the code after it. It lets you use a value that may be missing, or one of several types, without a second name.
references:
  - docs/spec/11-control-flow-and-patterns/03-patterns.md
  - docs/spec/10-expressions-and-operators/02-operators.md
---

A discount that may be missing can't be subtracted from a price. Once you have tested that it is there, you shouldn't have to say so again. So the compiler follows your tests, and knows at each place which type a variable can still have:

```ista
struct Customer { name: String, email: String? }
struct Order { id: String, total: Int, customer: Customer }

fn toPay(order: Order, discount: Int?) -> Int:
  if discount is None: return order.total
  order.total - discount                     # an Int from here on
```

## A test changes the type below it

These tests narrow: `is`, `match`, and `==` or `!=` against `none`, a literal such as `"draft"`, or a variant without fields. In the `else`, the opposite holds. `and`, `or` and `not` combine tests:

```ista
fn shown(discount: Int?, limit: Int?) -> String:
  if discount != none and discount > 0: `${discount} euros off`
  elif limit is None or limit == 0: "no discount"
  else: `from ${limit + 1} euros`            # limit is an Int
```

A stored field counts like a variable, and so does a part of a tuple such as `pair.0`:

```ista
fn domain(customer: Customer) -> String:
  if customer.email is None: return ""
  customer.email.split("@")[1]
```

## After leaving early

When the body of an `if` always leaves, with `return`, `break`, `continue` or `panic`, the code after it runs only if the test failed. So the rest of the block has the type that is left, as in `toPay` and `domain`.

## A variable forgets when it is assigned

A `let` stays narrow until its next assignment, and then has the type of the new value:

```ista statements
let found: Int? = none
found = 5
log.info(`${found + 1}`)                     # an Int after the assignment
found = none                                 # allowed: its written type is Int?
```

A `let` that [a function written in place](/reference/closures/) assigns never narrows, because that function may run at any time.

## What can't be narrowed

A test is worth nothing if the value may change before you use it. So the compiler doesn't narrow these:

- a call, a [getter](/reference/methods/), or an item `xs[i]`;
- a field read through `->` from a [shared struct](/reference/shared-structs/), which others can change;
- a parameter with `&`, `self: &Cart` included, and its fields.

```ista error 5001
shared struct Desk { owner: String? }

fn greet(desk: Desk) -> String:
  if desk->owner is None: return "nobody"
  desk->owner
```

Give the value a name first, or take one in the test with `is String as owner`. The name can't change:

```ista
shared struct Table { owner: String? }

fn ownerOf(table: Table) -> String:
  const owner = table->owner
  if owner is None: "nobody" else: owner

fn greeting(table: Table) -> String:
  if table->owner is String as owner: `Hello ${owner}` else: "Hello"
```

A test inside a function you call tells nothing to its caller. `filter` therefore gives a list whose items may still be missing, while a [comprehension](/reference/comprehensions/) has the test in view:

```ista
fn known(emails: Array<String?>) -> Array<String>:
  [for email in emails if email is not None: email]
```

`emails.filter { it is not None }` would be an `Array<String?>`.

## Reading a variant's fields after a test

After a test for one [variant](/reference/enums/), its fields can be read with a dot. They can't be changed that way.

```ista
enum Payment { Paid(by: String, amount: Int), Declined(reason: String), Expired }

fn reason(payment: Payment) -> String:
  if payment is Declined(...): payment.reason else: ""

fn amountIn(text: String) -> Int:
  const read = Int.parse(text)
  if read is Err(...): return 0
  read.value
```

The last function rules out the other variant instead. A `Result` is `Ok` or `Err`, so after the `return` only `Ok` is left, and its field `value` can be read.

## Reading a value at a wider type

`as` in an expression goes the other way. `5 as Int?` reads the number as an `Int?`, a type it already fits. It never converts a value and never narrows, so `discount as Int` is refused for an `Int?`.
