---
title: Variables and constants
description: 'A name for a value: let declares one that may change, const one that can''t, inside or out. A const of a file is worked out while the program is built.'
references:
  - docs/spec/07-variables-and-references/01-variables.md
  - docs/spec/05-declarations/01-top-level-declarations.md
next:
  - reference/destructuring
  - reference/copies
---

Most values never change after they are made. Saying so with `const` lets a reader stop looking for the line that changes them, and the compiler checks it.

This function adds amounts up, counting at most 50,000 cents for each:

```ista
const limit = 50_000

fn total(amounts: Array<Int>) -> Int:
  let sum = 0
  for amount in amounts:
    const counted = if amount > limit: limit else: amount
    sum += counted
  sum
```

`limit` belongs to the file. `sum` grows, so it is a `let`. `counted` is made anew in each turn of the loop and never changes after that.

## `let` changes, `const` doesn't

A `const` can't be assigned again, and nothing inside it can change either:

```ista error 5207
fn roles() -> Array<String>:
  const names = ["legal", "finance"]
  names.push("sales")
  names
```

With `let names`, it compiles. A `let` that never changes gets a warning, so a `let` always announces a change.

A constant [handle](/concepts/values-and-handles/), such as an inbox, can't be pointed at another inbox. You can still send to it, because what changes is the thing it leads to.

## The type is worked out

`let sum = 0` is an `Int`, because its first value is. Write the type where that value says too little:

- **A union:** `let answer: Int | String = 5`, for a variable that may hold a text later.
- **A variable that begins as `none`:** `let found = none` can only ever be `none`. Write `let found: Int? = none`.
- **An empty list that the function gives back:** `let names: Array<String> = []`. One that you put something in first learns its type from that.

A `let` takes the general type of a text or number, since it may get another one later: `let state = "draft"` is a `String`. After `const state = "draft"` the type is `"draft"` itself, so it fits a type such as `"draft" | "sent"`.

## Where a name is visible

A name can be used in the block that declares it, after its declaration, and in the blocks inside that one. After an `if`, the names of its body are gone. Each turn of a loop has fresh variables.

- A block declares a name once, and a function declared in it counts too.
- A block inside may use an outer name anew. The outer variable keeps its value.
- Assigning to a name nobody declared is an error, so a misspelled name never makes a new variable.

## Constants of a file

A `const` at the top level is worked out once, while the program is built. It may hold literals, other constants, and the structs, lists and maps made of these:

```ista
struct Shipping { country: String, euros: Int }

const minute = 60_000
const home = Shipping{country: "Netherlands", euros: 5}
```

It may also hold a template with constants in it, and what a plain function gives, as in `const users = tableOf("users")`. An operator, an `if` or a field of another constant isn't allowed there itself: `60 * 1000` is refused, so write `60_000`, or let such a function work it out.

The function can't read the clock, draw a random value, write to the log or call the host, because every build must give the same constant. A value made while the program runs, such as an inbox, is held by an [`ista const`](/reference/instances/).

A declaration can also name [several values at once](/reference/destructuring/). When two names lead to one list and it is changed through one of them, the compiler asks for a [`clone`](/reference/copies/). A [`transient let`](/reference/transient-variables/) is shared by a function's nested calls.
