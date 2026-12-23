---
title: Compiler errors
description: How to read what ista check prints, and what the errors you will meet first are telling you.
references:
  - src/foundation/diagnostics/code-blocks.ts
  - src/foundation/diagnostics/render.ts
  - src/foundation/diagnostics/diagnostic.ts
  - website/src/content/docs/concepts/lifetimes.md
  - docs/spec/11-control-flow-and-patterns/04-exhaustiveness.md
  - docs/spec/10-expressions-and-operators/04-optionals.md
  - docs/spec/09-marks/01-marks-and-the-data-rule.md
  - docs/spec/07-variables-and-references/02-value-semantics-and-handles.md
  - docs/spec/06-functions/05-trailing-lambdas.md
---

`ista check` prints a problem as a place, a code and a sentence, then the line it is about:

```ista error 5025
fn finish(id: String):
  chargeCard(id)
  notify(id)
```

- **The place** is `file:line:column`. Most terminals open it when you click.
- **The code** names the kind of problem, so it is what to search for.
- **The marks** under the line show exactly which part is wrong.

An error stops the program from running. A warning doesn't, and tells you what to write instead.

## A future that goes nowhere

Calling an async function starts it and gives you a future. Left alone, nothing holds it:

```ista statements error 5025
time.delay(1d)
notify("c-1")
```

Write `await` to wait for it, or keep it in a variable or a `holder` to let it run alongside.

## A case left out

A `match` must handle every variant. When you add one to an enum, the compiler shows each place that must change:

```ista error 5400
enum Decision { Approved, Rejected, Expired }

fn text(decision: Decision) -> String:
  match decision:
    case Approved: "approved"
    case Rejected: "rejected"
```

## A misspelled name

```ista statements error 4000
const price = 40
const total = pirce * 2
```

The place names the exact spot. Check the spelling first, then whether the name needs an import.

## A value where nothing may be

An optional can be `none`, so you must say what happens then:

```ista error 5001
fn total(price: Int?) -> Int: price
```

Give another value, `price ?? 0`, or check first. After `if price is not None:`, it is an `Int`.

## Durable code called from plain code

```ista error 5606
ista fn save(id: String): received.send(id)

fn handle(id: String): save(id)
```

`ista` code belongs to a running instance, so only `ista` code can call it. Mark `handle` as `ista` too. [Durable and live code](/concepts/durable-and-live/) explains the marks.

## A copy you didn't ask for

```ista error 5230
fn doubled(items: Array<Int>) -> Array<Int>:
  let more = items
  more.push(1)
  more
```

`items` belongs to the caller, and changing `more` would copy the whole array behind your back. If you want the copy, write `clone(items)`.

## A call in a short form

`spawn`, `delegate` and others take the call you write after them, to make it later. What you pass can't be a call itself:

```ista statements error 2140
await runtime.delegate archive(random.uuid())
```

Work out the value first, in a constant, and pass that.

## What the numbers mean

| Codes | About |
| --- | --- |
| 1000s and 2000s | how the code is written |
| 3000s | finding a module |
| 4000s | names: missing, declared twice, imported wrongly |
| 5000s | types, and what may be done with a value |
| 6000s | packages and `package.ista` |

One mistake can cause several errors. Fix the first and check again.

## See also

- [Editors](/tools/editors/), which show the same errors as you type, and offer fixes for some.
- [Testing](/reference/testing/), for what a compiler can't see.
