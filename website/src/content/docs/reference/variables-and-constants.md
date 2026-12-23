---
title: Variables and constants
description: let declares a variable that can change, const one that can't, inside or out. Both live until their block ends.
references:
  - docs/spec/07-variables-and-references/01-variables.md
  - docs/spec/07-variables-and-references/02-value-semantics-and-handles.md
  - docs/spec/05-declarations/01-top-level-declarations.md
  - docs/spec/04-types/03-literal-types.md
  - docs/spec/04-types/05-tuples.md
  - docs/spec/16-lifetimes-and-disposal/00-lifetimes-and-disposal.md
  - docs/spec/17-programs-and-the-host/01-program-structure.md
next:
  - reference/references
  - concepts/values-and-handles
  - reference/programs
---

```ista
const limit = 50_000                     # a constant of the module

fn total(amounts: Array<Int>) -> Int:
  let sum = 0                            # changes
  for amount in amounts:
    const counted = if amount > limit: limit else: amount
    sum += counted
  sum
```

A top-level `const` is worked out while your program compiles. It may call an ordinary function, as in `const users = tableOf<User>("users")`, but nothing that reads the clock, makes random values, logs or calls the host.

## `const` is deep

A `const` can't be reassigned, and nothing inside it can change either:

```ista error 5207
fn roles() -> Array<String>:
  const names = ["legal", "finance"]
  names.push("cfo")
  names
```

Use `let` for a value you change. The compiler warns about a `let` that never changes.

A [handle](/concepts/values-and-handles/), such as an inbox or a [shared struct](/reference/shared-structs/), can be used through a `const`: what changes is the thing it leads to.

## Types

The type comes from the value, or you write it: `const limit: Int = 50_000`. A type is needed when the value alone doesn't say enough, as with a union.

A `let` takes the general type of its first value, since it may change: `let state = "draft"` is a `String`, while `const state = "draft"` is a `"draft"`. With a type written, the first value still counts until the next assignment: after `let x: Int? = 5`, `x` reads as an `Int`.

An empty array or map learns its type from what you do with it:

```ista statements
let names = []
names.push("Ada")                        # names is an Array<String>
```

## Scope

- A name lives in the block that declares it, and in blocks inside that one. After an `if`, what its body declared is gone.
- Each round of a loop has fresh variables, the loop's own included.
- Assigning to a name nobody declared is an error. So is declaring one twice in one block. An inner block may reuse an outer name.
- A block that ends releases what its variables hold: timers, requests and messages are cleaned up. [Holding and disposal](/reference/disposal/) shows how to keep them longer.

## Several names at once

A declaration can take a value apart: `const low, high = range(xs)`, or `const Point{x, y} = start`. See [Tuples](/reference/structs-and-tuples/#tuples). Changing places works the same way: `a, b = (b, a)`.

`+=`, `-=` and the like are short for `x = x + y`.

## Copies are made when you say so

Giving an array, a map or a struct to someone else costs nothing: both share it until one of them changes it. That is when a copy is made, and the compiler wants to see it in your code:

```ista error 5230
fn withDefault(names: Array<String>) -> Array<String>:
  let all = names
  all.push("guest")
  all
```

Write `let all = clone(names)`. `clone` itself is instant, and the change after it makes the copy.

The same goes for a value read out of another: `let row = rows[0]` needs a `clone` before `row.push(2)`, since `rows` still holds it.

You need it only when two holders remain and one of them changes. If the first name is never used again, there is one holder, and no `clone`. A `clone` that serves nothing gets a warning.

Putting one value in two places makes two holders as well: after `batch.push(row)`, a second `batch.push(clone(row))` needs the `clone`. Handles, such as an inbox, are never copied, so they never need one.

## One value per context

A top-level `const` can't hold an inbox or anything else that is made while the program runs. `ista const` can. Each [context](/reference/programs/#contexts) makes its own the first time its code reads it, and keeps it for as long as the context lives:

```ista
from '/std/inbox' import Inbox

struct Vote { voter: String, yes: Bool }

ista const votes = Inbox.create<Vote>()

ista fn vote(voter: String, yes: Bool): votes.send(Vote{voter, yes})
```

Only `ista` code can read it. Its first value can't `await`.

## One value per outermost call

`transient let` declares a variable that a function and all the calls inside it share. The outermost call makes it, and it is gone when that call ends. It suits a cache for a recursive function:

```ista
fn paths(stairs: Int) -> Int:            # ways to climb, one or two at a time
  transient let known: Map<Int, Int> = [:]
  if stairs <= 1: return 1
  if stairs in known: return known[stairs]
  const count = paths(stairs - 1) + paths(stairs - 2)
  known[stairs] = count
  count
```

It stands first in the function's body, and its starting value can't use the function's own variables or parameters.
