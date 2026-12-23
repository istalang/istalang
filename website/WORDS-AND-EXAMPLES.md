---
description: the docs' one word for each thing, which page explains each term, and the shop their examples are taken from — read before writing or changing a docs page's words or examples
owner: tech-lead
status: active
applies_to: website
last_verified: 2026-12-23
last_updated: 2026-12-23
tags: [website, docs, writing, glossary]
---

# The docs' words and examples

## One word for one thing

| Say | For | Never |
| --- | --- | --- |
| program | the Ista code a host runs | app, script |
| host | your application, which runs programs | server, engine, platform |
| instance | one running piece of durable work, with its own memory and name | workflow instance, process, run, context |
| workflow | the everyday word for work of several steps that waits, in two tutorial titles and on the start pages | a name for an instance or for durable code |
| durable code, live code, plain code | code marked `ista`, marked `live`, unmarked | workflow code, simple code, normal code |
| save (verb and noun); "commit" on the page that introduces it, and in names such as `runtime.commit` | what every `await` in durable code does | persist, snapshot, checkpoint |
| step | the code from one save to the next; "segment" on the page that introduces it | transaction, turn |
| repeat | code or a call that runs again after a crash | replay, re-execute |
| freeze, frozen | what a panic does to an instance | crash, fail, suspend |
| crash | the process stopping without warning | failure |
| hold, let go of | keep a value alive, and stop doing so | own, dispose, free, release |
| job | live code handed over with `runtime.delegate` | task, activity |
| call, message, event | calling a function; what is put in an inbox; something that happened outside | signal |
| fits | a value may go where a type is expected | is assignable to, conforms to |
| meets | a type has what a trait or a shape asks | implements, satisfies |
| trait, shape, condition | functions asked for; stored fields asked for; either, on a type parameter | interface, constraint, bound |
| missing | what `none` means | null, absent, empty |
| build | a compiled program; "version" for the code as people speak of it | artifact, bundle |

## Which page explains a term

The first page to use a term as a word of its own explains it, in the words here, and every later page uses it as known.
An earlier page that can't avoid it says it in a clause of plain words and links. The glossary is made of this table.

| Term | Explained on | Meaning |
| --- | --- | --- |
| host | concepts/overview | the application that runs a program, gives it functions and keeps its saves |
| instance | concepts/overview | one running piece of durable work, with its own memory and name |
| store | concepts/overview | where a host keeps what is saved |
| extern | concepts/host | a function or value the program declares and the host provides |
| job | concepts/durable-and-live | live work that durable code hands over and whose result is saved |
| mark | concepts/durable-and-live | the word `ista` or `live` before a function: the kind of code it is |
| commit, segment | concepts/awaits-and-commits | a save at an `await`; the code between two of them |
| spawn | concepts/instances-and-messages | to start a new instance from durable code |
| inbox | concepts/instances-and-messages | a queue of messages inside an instance |
| panic, frozen | concepts/errors-and-panics | the stop a bug causes; what the instance then is, until someone retries or ends it |
| build | concepts/versions | one compiled form of a program, which its instances stay on |
| value, handle | concepts/values-and-handles | data that is copied when given away; a value that leads to one shared thing |
| union | concepts/types | a type whose values are those of several types |
| narrowing | concepts/types | knowing a smaller type after a test |
| trait | concepts/types | a list of functions a type must have |
| hold, holder | concepts/lifetimes | to keep a value alive; the function that keeps many until it goes itself |
| module, package | reference/modules, reference/packages | one file; a folder with a `package.ista` |
| variant | reference/enums | one of the forms an enum's value can take |
| pattern | reference/patterns | what a `case` or `is` compares a value with, naming its parts |
| optional | reference/optionals | a type with `?`: a value or `none` |
| literal type | reference/literal-types | a type with one value, such as `"draft"` |
| lambda, closure | reference/closures | a function written in place; the same, with the variables it remembers |
| trailing block | reference/trailing-lambdas | a function in braces after the call it is given to |
| overload | reference/overloads | one of several functions with the same name |
| context parameter | reference/context-parameters | a value a function takes from around its call, with `using` |
| reference | reference/references | the caller's own variable, passed with `&` for one call |
| shared struct | reference/shared-structs | a struct made with `new`, whose copies all lead to the same fields |
| sendable, inert | reference/sendable-values | able to go to another instance; holding nothing that needs cleanup |
| key | reference/externs | the name by which a host finds a function: file, name, parameter types |
| future | reference/futures | a value that arrives later |
| slot | reference/slots | a place for one value, where senders and takers wait |
| cleanup | reference/disposal | what happens to a value once nothing holds it |
| suite, setup | reference/testing | a function that lists tests; one that prepares for a test and tidies up after it |
| waypoint | reference/testing-instances | a name for a place where an instance waits |
| type parameter, type argument | reference/generics | a type left open in a declaration; the type put there |
| condition | reference/type-conditions | what a type parameter must be |
| `extends`, `within`, `in`, `exactly` | reference/type-conditions | has these functions or fields; every value is one of these; is one member of this union; is this very type |
| associated type | reference/associated-types | a type that belongs to another and is read from it |
| shape | reference/shapes | a list of fields a struct must store |
| mapped type | reference/mapped-types | a struct type made from another's fields |
| pack | reference/packs | a type parameter that stands for a list of types |
| resolver | reference/awaitables | what answers a wait |
| annotation | reference/annotations | a value attached to a declaration with `@` |

## One world of examples

Pages take their examples from one small shop, so that a reader knows the names. A page leaves the shop only where
its subject needs it: approvals, a form, tickets and rooms. People are Sam, who asks, and Dana, who decides. Amounts are whole
euros in an `Int`; cents and `Decimal` appear only where money is the subject. These are the declarations, spelled so wherever
they appear:

```ista
struct Item { name: String, price: Int }
struct Order { id: String, items: Array<Item>, total: Int }
struct Customer { name: String, email: String? }
enum Payment { Paid(by: String, amount: Int), Declined(reason: String), Expired }
type Status = "draft" | "sent" | "paid"

extern fn findOrder(id: String) -> Order?
extern fn sendInvoice(order: Order)
extern fn sendEmail(to: String, text: String)
extern live async fn charge(id: String, total: Int) -> Result<String>   # gives the receipt's number

ista const payments = Inbox.create<Int>()
ista fn paid(euros: Int): payments.send(euros)
ista async fn place(order: Order) -> String: …                          # invoices, waits for the payment, ships
```

- A page may leave out fields it doesn't use, and give an order a `customer: Customer` where it needs one. It never uses one of
  these names for anything else. An instance is named after its order: `order-17`.
- An `Order` holds a list, so a function that keeps one, in an inbox or a job, writes `esc order` or takes the `id` and the
  `total` it needs. Card charges go through `ista async fn askCard(id: String, total: Int) -> Result<String>`.
- The hosting pages' program, `website/programs/shop`, sells one item an order: its `Order` has `item: String` in place of
  `items`.
- `Priced` is a trait with `fn price(self: Self) -> Int`, met by `Ticket` and `Room`; the shape with a `price` field is
  `HasPrice`; `Notifier` is a trait with `fn send(self: Self, text: String)`, met by `Email` and `Sms`.
