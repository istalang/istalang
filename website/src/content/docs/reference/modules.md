---
title: Modules and imports
description: A file is a module. Import from it by path, by name or whole; everything without a leading underscore is public.
references:
  - docs/spec/13-modules-and-packages/01-modules.md
  - docs/spec/06-functions/03-overloading.md
  - docs/spec/19-standard-library/01-prelude.md
next:
  - reference/packages
  - how-to/share-code
  - reference/files-and-names
---

```ista
from '/std/time' import * as time
from '/std/inbox' import Inbox
from '/std/strings' import (
  toUpperCase
  trim as clean
)

fn title(text: String) -> String: toUpperCase(clean(text))
```

## Paths

| Path | Leads to |
| --- | --- |
| `/std/time` | the [standard library](/std/time/) |
| `/pkg/orders/pay` | `orders/pay.ista` in your package |
| `./pay`, `../orders/pay` | a file next to this one, or in another folder |
| `/lib/forms/form` | a file of a [package you added](/reference/packages/) as `/lib/forms` |

The `.ista` is left out. A bare name such as `'time'` is no path. Your package starts at the folder with `package.ista`, and a relative path can't leave it.

Files may import each other in circles.

## What to import

| Write | Get |
| --- | --- |
| `import a, b` | those names, on one line |
| `import (a, b)` | the same, over several lines |
| `import a as b` | `a`, called `b` here |
| `import * as time` | the whole module, as `time.delay` |
| `import *` | every public name |

One import can mix them: `import (* as json, encode)`.

- A name can't clash with one you declare or with a type every file has.
- A name that two `*` imports both bring is an error only when you use it.
- Functions of one name from different files join as [overloads](/reference/overloads/).

## What is visible without an import

- `Result`, `Error`, `spawn`, `panic`, `clone`, `holder` and the rest of the [prelude](/std/prelude/).
- **Functions in the file of a value's type.** With a `Time` in hand, `t + 5d` and `t.toString()` work without importing them. This is why importing a type is usually enough. It doesn't look inside: an `Array<Time>` finds the functions of arrays.

A nameless struct or a union has no file, so import the functions for it.

## Public and private

Everything at the top level is public, unless its name starts with `_`. A file or a folder whose name starts with `_` is private to its package.

Test files, `….test.ista`, may use the private names of the files they import. No other file can import a test.

## Passing names on

A file can offer what another declares:

```ista
from '/std/json' export encode, decode
from '/std/time' export Duration as Span
```

It doesn't make those names usable in the file itself. Import them too if you need them.
