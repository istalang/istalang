---
title: Compiler errors
description: How to read what ista check prints, and what the errors you will meet first are telling you.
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
