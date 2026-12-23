---
title: Modules and imports
description: A module is one file. How files import names from each other, how a path is written, what other files can see, and which names need no import.
references:
  - docs/spec/13-modules-and-packages/01-modules.md
  - docs/spec/19-standard-library/01-prelude.md
---

A program grows over several files, and each says at its top what it uses from the others. So a reader can tell where every name comes from.

`prices.ista` and `orders.ista` stand in one folder. The first declares two functions and a constant:

```ista title="prices.ista"
const tax = 21

fn total(prices: Array<Int>) -> Int: prices.reduce(0) fn(sum, price): sum + price

fn withTax(cents: Int) -> Int: _rounded(cents * (100 + tax))

fn _rounded(hundredths: Int) -> Int: div(hundredths + 50, 100)
```

The second uses them:

```text title="orders.ista"
from './prices' import total, withTax

fn due(prices: Array<Int>) -> Int: withTax(total(prices))
```

The path comes first, then the names. `_rounded` can't be imported, because its name begins with `_`.

## A file is a module

| Written | Gives |
| --- | --- |
| `import total, tax` | these names |
| `import (…)` | the same, over several lines |
| `import total as sum` | `total`, called `sum` here |
| `import * as prices` | the whole file, used as `prices.total(…)` |

Files may import each other, since a file only declares and nothing runs when it is imported. One name imported twice is an error, so rename one of the two with `as`.

## Paths

| Path | Leads to |
| --- | --- |
| `/std/time` | a module of the standard library |
| `./prices` | a file beside this one |
| `../billing/tax` | a file in another folder, one up from here |
| `/pkg/shop/prices` | `shop/prices.ista`, from the root of your package |
| `/lib/forms/form` | a file of a [package you added](/reference/packages/) |

A path has no `.ista` at its end. Your package is the folder with `package.ista`, and `..` never leads out of it.

The standard library has [`time`](/std/time/), [`json`](/std/json/), [`log`](/std/log/), [`math`](/std/math/), [`decimal`](/std/decimal/), [`regex`](/std/regex/), [`random`](/std/random/), [`crypto`](/std/crypto/), [`futures`](/std/futures/), [`inbox`](/std/inbox/), [`fanout`](/std/fanout/), [`rpc`](/std/rpc/), [`collections`](/std/collections/), [`runtime`](/std/runtime/), [`reactives`](/std/reactives/) and [`testing`](/std/testing/). The functions of text, numbers and lists need no import.

## What others can see

Everything at the top level of a file can be imported, except names that begin with `_`. A file or a folder whose name begins with `_` can be imported only within its package.

A [test file](/reference/testing/), `….test.ista`, may import private names too, so what is private can be tested. Only another test file can import one.

## What needs no import

- **The prelude:** `Result`, `Error`, `panic`, `clone`, `spawn` and the [other names](/std/prelude/) that every file has. A struct, a constant or an import of yours can't take one of these names, so `struct Error` and a top-level `const start` are refused. A variable in a function may.
- **The functions in the file of a value's type.** With a `Time` in hand, `t + 5d` works without importing the function behind `+`. So importing a type is usually enough.

The second rule holds for a struct or an enum itself, whose file is known. A function on a type alias or on a list of your type is imported by name. If `fn label(self: Status)` stands beside `type Status = "draft" | "sent"`, another file imports `label`. Without that, `status.label()` is error 5214, "has no field or method".

## Passing names on

A file can offer what another one declares, so that its users need only one path:

```ista
from '/std/json' export encode
from '/std/time' export now as currentTime
```

This doesn't make the names usable in the file itself. Import them as well if you need them there.
