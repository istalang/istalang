---
title: Failures and bugs
description: A failure is something a program expects and handles, such as a declined card. A bug is a mistake in the program, and it freezes the instance until a person decides.
references:
  - docs/spec/12-errors-and-panics/00-errors-and-panics.md
  - docs/spec/14-persistence/00-persistence.md
next:
  - reference/errors
  - how-to/fix-frozen
---

A declined card is an ordinary day in a shop, and the program should handle it. A product that stands on no shelf, although every product has one, means that the program or its data is wrong. Code can't handle its own mistakes, so Ista treats the two differently:

| | A failure | A bug |
| --- | --- | --- |
| Example | a declined card, a mistyped amount | an index outside a list, a missing shelf |
| You write | `Err(…)` | `panic("…")` |
| Who deals with it | the calling code | a person |
| What happens | the program goes on | the instance freezes |

## A failure is a value

A function that can fail returns a `Result`. It is either `Ok` with a value or `Err` with an error, which has a message and a code. `askCard` charges a card and returns a `Result<String>`, whose text is the receipt's number:

```ista
ista async fn checkout(id: String, total: Int) -> Result<String>:
  const receipt = (await askCard(id, total))?
  Ok(`Paid, receipt ${receipt}.`)

ista async fn place(id: String, total: Int) -> String:
  match await checkout(id, total):
    case Ok(text): text
    case Err(error): `Not paid: ${error.message}`
```

- **`?` hands the failure on.** It takes the value out of an `Ok`. For an `Err`, `checkout` returns that `Err` at once.
- **`match` handles it.** Both cases are there, so the program goes on either way.

Nothing is thrown in Ista. A function's result type shows whether it can fail, and calling one without using its `Result` is a compile error.

## A bug stops the instance

`panic` is for what should never happen. Here `shelfOf` gives `none` for a product without a shelf, and `??` says what to do then:

```ista
fn shelfFor(product: String) -> String:
  shelfOf(product) ?? panic(`No shelf holds a ${product}.`)
```

The language panics by itself for mistakes of the same kind: `xs[9]` in a list of three, a key that a map doesn't have, a whole division by zero.

Sometimes it is no mistake that a value is missing. Then ask in a way that allows it: `xs.at(9)` gives `none` where `xs[9]` panics, and `stock.get("lamp")` does the same for a map.

## A frozen instance loses nothing

A panic discards what the instance did since its last save, so nothing is left half done. The instance stands at that save, **frozen**, with the panic's message and the place in the code. Only this instance stops. Those it started with `spawn` go on.

```mermaid
stateDiagram-v2
  [*] --> Waiting
  Waiting --> Frozen: a panic
  Frozen --> Waiting: retry
  Frozen --> Ended: end it
  Waiting --> Finished: its work is done
```

No cleanup runs while it is frozen, and it still holds everything it held. So a person can look at it and choose:

- **Retry** runs the code since the last save again. This is right when the cause was outside, such as a product that has its shelf by now.
- **End** it, and it cleans up what it holds and never runs again.

[Repair a frozen instance](/how-to/fix-frozen/) shows both.

:::caution[Watch out]
A retry runs the same code. If the bug is in the program, the instance meets it again and freezes again. A corrected program [is for new instances](/concepts/versions/) while the old build is there, so end this one and start its work anew.
:::

Calls to the host aren't undone by a panic. An email that was sent stays sent, and a retry may [send it again](/concepts/awaits-and-commits/).

## Keeping a bug from spreading

Some parts of a program may break without harm to the rest, such as a gift text printed beside an order. `runtime.isolate` runs such a part in an instance of its own and gives its panic back as an `Err`:

```ista
ista async fn cardFor(name: String) -> String:
  match await runtime.isolate { giftText(name) }:
    case Ok(text): text
    case Err(_): "Enjoy!"
```

If `giftText` panics, only its own instance stops, and that one is ended for you. `cardFor` goes on with the plain text.
