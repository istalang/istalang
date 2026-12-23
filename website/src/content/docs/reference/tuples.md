---
title: Tuples
description: A tuple is a few values in parentheses, known by their position. It is for giving back two results from a function without declaring a struct for them.
references:
  - docs/spec/04-types/05-tuples.md
---

A function gives back one value. When it finds two, such as the lowest and the highest price of a list, a struct used only once would be more to write than to read. A tuple holds both:

```ista
fn range(prices: Array<Int>) -> (Int, Int):
  let low = prices[0]
  let high = prices[0]
  for price in prices:
    if price < low: low = price
    if price > high: high = price
  (low, high)

fn spread(prices: Array<Int>) -> Int:
  const low, high = range(prices)
  high - low
```

`spread([40, 90, 20])` is 70. The line `const low, high = …` gives each part a name.

## A few values together

The type is written like the value: `(1, "x")` is an `(Int, String)`. The parts are read by position, starting at 0, and can be assigned in a `let`:

```ista statements
let pair = (1, "x")
pair.0 = 5
log.info(pair.1)
```

Two tuples are equal when their parts are.

## Giving back two results

A tuple always has its parentheses, also after `return`: `return (low, high)`. Only the names that receive the parts stand without them. [Taking values apart](/reference/destructuring/) has the other places where that works.

## When a struct is better

A [struct](/reference/structs/) names its parts, so it is clearer in these cases:

- there are more than three values;
- a position needs explaining, as in `(Int, Int, Int)`;
- other files use the result.

## A tuple of one

A tuple of one value has a comma, `(x,)`, because `(x)` is only `x` in parentheses. You meet it in tests, where `calls()` lists the arguments of each call as a tuple: `[("Sam",)]`.
