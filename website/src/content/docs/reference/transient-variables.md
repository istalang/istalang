---
title: One value for nested calls
description: A transient let is a variable that a function shares with all the calls made inside it. It suits a recursive function that keeps the answers it has found.
references:
  - docs/spec/07-variables-and-references/01-variables.md
---

A function that calls itself often works out the same answer many times. It could keep a table of answers, but an ordinary variable is new in each call, and a parameter for the table would show in every call. A `transient let` is shared by the first call and all those inside it.

Take a stair that you climb one or two steps at a time. The ways up are the ways from one step below the top plus those from two below:

```ista
fn ways(stairs: Int) -> Int:
  transient let known: Map<Int, Int> = [:]
  if stairs <= 1: return 1
  if stairs in known: return known[stairs]
  const count = ways(stairs - 1) + ways(stairs - 2)
  known[stairs] = count
  count
```

For 30 stairs, `ways` is called 59 times. Without the table it would be 2,692,537 times, because each answer would be worked out again wherever it is needed.

## Shared by a call and all it calls

The outermost call, such as `ways(30)` in your code, makes `known` as an empty map. Every call of `ways` that happens inside it finds that same map, whether `ways` calls itself directly or through another function. Apart from that it is a `let` like any other: you can assign it and change it.

## When it is made and let go of

The table is gone when the outermost call ends. The next call of `ways` from outside starts with an empty one. Two async calls that run side by side have one each, since neither is inside the other.

It is therefore no cache between calls. A value that should stay belongs in an [`ista const`](/reference/instances/), which lives as long as its instance, or in a [`Shared`](/reference/shared-structs/) that you pass along.

## Where it can stand

A `transient let` stands at the top of the function's body, before any other statement. Its first value can't use the function's parameters or variables, because it is made once for many calls, each with its own:

```ista error 4021
fn countdown(from: Int) -> Int:
  transient let start = from
  if from == 0: start else: countdown(from - 1)
```

Constants and functions of the file are fine there.
