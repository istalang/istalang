---
title: Externs
description: An extern is a function, value or type that a program declares and its host provides. Externs are the only way a program reaches anything outside itself.
references:
  - docs/spec/17-programs-and-the-host/02-extern-declarations.md
  - docs/spec/17-programs-and-the-host/03-host-interface.md
next:
  - reference/disposable-types
  - how-to/node-host
---

The language has no files, no network and no environment variables. Each thing a program needs from outside is declared with `extern` and a type, so the compiler can check how it is used without seeing its code. This program uses a card service and an address that the host sets:

```ista title="orders.ista"
struct Receipt { id: String, amount: Int }

extern fn findOrder(id: String) -> Order?
extern live async fn charge(id: String, total: Int) -> Result<Receipt>
extern supportEmail: String

ista async fn pay(id: String) -> String:
  const order = findOrder(id)
  if order is None: return `There is no order ${id}.`
  match await runtime.delegate charge(id, order.total):
    case Ok(receipt): `Paid, receipt ${receipt.id}.`
    case Err(error): `${error.message}. Write to ${supportEmail}.`
```

## A function the host provides

An `extern fn` has a head and no body. It answers at once, and any code can call it like a function of the program.

What the host gives back is checked against the declared type. A failure you want to handle, such as a declined card, is part of that type: a `Result`.

## One that takes time

An `extern live async fn` answers later. In JavaScript it returns a promise. Live code awaits it directly, and durable code hands it over as a [job](/reference/jobs/), as `pay` does.

There is no `extern ista fn`, because the host can't run durable code.

## A value the host sets

`extern supportEmail: String` declares a value that differs from one place to another, such as an address or a limit. In JavaScript it is a function without arguments:

```js
'/pkg/orders.supportEmail': () => 'help@shop.example',
```

An instance reads the value once, when it first needs it, and keeps it from then on. A repeat after a crash therefore sees the same value, and so does an instance that runs for a year.

## A type only the host understands

Some things have no form in the language, such as a folder on a disk. An `extern struct` gives them a type without fields. Only externs make one or do something with it:

```ista
extern sendable struct Folder

extern live async fn openFolder(path: String) -> Folder
extern live async fn listFiles(folder: Folder) -> Array<String>
```

To the host, a `Folder` is whatever JSON it gave, for example a path. The program passes it on unchanged. The word before `struct` says how it behaves:

| Word | `==` compares | Sendable | Used for |
| --- | --- | --- | --- |
| none | the content | yes | an id, a reference |
| `sendable` | which one it is | yes | a folder or queue that all instances share |
| `shared` | which one it is | no | something one instance must [give back](/reference/disposable-types/) |
| `live` | which one it is | no | a connection of this process; only live code holds it |

[Sendable](/reference/sendable-values/) values may go to another instance.

## How the host names it

The host finds each extern by its **key**: the file, the name and the parameters' types. `/pkg` is the root of your package.

| Declared in `orders.ista` | Key |
| --- | --- |
| `extern live async fn charge(id: String, total: Int)` | `/pkg/orders.charge(String, Int)` |
| `extern fn sendInvoice(order: Order)` | `/pkg/orders.sendInvoice(/pkg/orders.Order)` |
| `extern fn search(name: String?)` | `/pkg/orders.search(/std/prelude.Optional<String>)` |
| `extern supportEmail: String` | `/pkg/orders.supportEmail` |

Moving a declaration to another file, or changing a parameter's type, therefore changes its key. You don't have to work keys out: `ista build --interface` writes a file with all those the program uses.

## When a host function goes wrong

| What happens | What follows |
| --- | --- |
| A function called directly gives a value of the wrong type | The instance [panics and freezes](/concepts/errors-and-panics/) at that call. |
| A function called directly throws | The host's own call into the program fails. Nothing since the last save is kept, and nothing is frozen. |
| A job's promise rejects, or gives a value of the wrong type | The same as for one that throws. The job runs again the next time the host runs the instance. |

`ista run` ends at the last two. The program never sees any of the three as an error it could handle, so a failure that is an answer comes back as an `Err`.
