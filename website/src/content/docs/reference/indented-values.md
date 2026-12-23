---
title: Indented values
description: Write a struct, a map or an array as an indented block, one entry per line, with no brackets.
references:
  - docs/spec/03-literals-and-values/02-indented-values.md
  - docs/spec/02-lexical-structure/01-source-text.md
  - docs/spec/05-declarations/02-structs.md
next:
  - reference/structs-and-tuples
  - reference/trailing-lambdas
---

```ista
struct Service:
  name: String
  replicas: Int = 1
  ports: Array<Int>
  env: Map<String, String>
  retry: { times: Int, backoffMs: Int }

const api = Service:
  name: "api"
  ports:
    - 80
    - 443
  env:
    "LOG_LEVEL": "debug"
    "x-region": "eu"
  retry:
    times: 3
    backoffMs: 200
```

This builds exactly what `Service{name: "api", ports: [80, 443], …}` builds. Fields left out take their defaults.

## The lines say what is built

| Lines | Build |
| --- | --- |
| `name: value` | a struct |
| `"key": value` | a map |
| `- item` | an array |

One value holds one kind of line. A map's keys are quoted, always. A map whose keys aren't text needs brackets: `[1: "one"]`.

## Where one opens

At the end of a line, right after:

- the `=` of a `const`, a `let`, an assignment or a field's default;
- `return`;
- an entry's `key:`, or an item's `-`.

After the `=` you may name the struct, `= Service:`, or leave it out when the type is written elsewhere. `new Lease:` builds a [shared struct](/reference/shared-structs/).

```ista
struct Proxy { name: String, port: Int }

const labels: Map<String, String> =
  "team": "payments"
  "tier": "1"

fn proxy() -> Proxy:
  return Proxy:
    name: "proxy"
    port: 80
```

It doesn't open inside `(…)`, `[…]` or `{…}`: an argument is written `Proxy{…}`. Enum variants with fields are calls, so they have no indented form either.

## Entries

```ista
struct Task { name: String, minutes = 5 }

const name = "wash"

const tasks: Array<Task> =
  - name: "sort"             # an item that is itself a struct
    minutes: 10
  - Task{name}
  - Task:
      name: "dry"

const again: Array<Task> =
  - ...tasks                 # a spread, in arrays, maps and structs

const long = Task:
  name                       # short for name: name
  minutes: 90
```

:::caution[Watch out]
`- 1` with a space is an item. `-1` is the number, so a line starting with it isn't one: write `- -1`.
:::

- A block ends at the first line that isn't indented deeper than the one that opened it.
- `,` may separate entries on one line. Comments and empty lines are fine anywhere.
- An array inside an array is `- [1, 2]`, or `-` alone with its items below.
- A struct with one field still needs the field's name here. Only `UserId{"u-1"}` in braces may leave it out.
