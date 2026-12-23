---
title: Values over several lines
description: A struct, a map or an array can be written as an indented block, with one entry on each line and no brackets. It is for long nested values, such as a configuration.
references:
  - docs/spec/03-literals-and-values/02-indented-values.md
---

Written in brackets, a value with others inside it ends in rows of closing brackets, and it is hard to see what belongs where. As indented lines it reads like a settings file, and the types are still checked:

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

This builds the same value as `Service{name: "api", ports: [80, 443], …}`. `replicas` isn't given, so it takes its default.

## Structs, maps and arrays without brackets

The lines themselves say what is built, and one block has only one kind of line:

| Each line is | It builds | In brackets |
| --- | --- | --- |
| `name: value` | a struct | `Service{name: value}` |
| `"key": value` | a map | `["key": value]` |
| `- item` | an array | `[item]` |

A map's keys always have quotes, because a name without them is a field. A map with other keys, such as numbers, is written in brackets: `[1: "one"]`.

:::caution[Watch out]
`- 1` with a space is an item, and `-1` is a number. A line that begins with `-1` is therefore no item: the item −1 is written `- -1`.
:::

## Nesting them

A field that ends in `:` opens the value on the lines below it, as `ports:` and `retry:` do above. An item can be a struct too, with its other fields below the first:

```ista
struct Task { name: String, minutes: Int = 5 }

const name = "wash"

const morning: Array<Task> =
  - name: "sort"
    minutes: 10
  - Task:
      name: "dry"
  - Task{name}

const day: Array<Task> =
  - ...morning
  - name: "pack"
```

- `- Task:` names the item's type, and its fields then stand one step deeper.
- `- ...morning` puts in all items of another list.
- Defaults and a name alone, short for `name: name`, work as they do in braces.

## Where one can start

An indented value starts at the end of a line, after an `=`, a `return`, a field's `:` or an item's `-`. A struct's name stands there with a colon, as in `const api = Service:`. A list or a map has no name to write, so its type stands on the constant:

```ista
const stock: Map<String, Int> =
  "lamp": 4
  "desk": 2

fn worker() -> Service:
  return Service:
    name: "worker"
    ports: []
    env: [:]
    retry:
      times: 1
      backoffMs: 0
```

- **As a function's last line** it needs the `return`. `Service:` alone on a line is read as the name of a loop, and refused.
- **Inside brackets** none can start, because line breaks there already separate items. An argument is therefore written in braces: `deploy(Service{…})`.
