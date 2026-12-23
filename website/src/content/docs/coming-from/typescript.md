---
title: Coming from TypeScript
description: Types that go by shape, unions and async you know. But the types are real at run time, values don't alias, and there is no null, no any and no exception.
references:
  - docs/spec/00-cheat-sheet/00-cheat-sheet.md
  - docs/spec/10-expressions-and-operators/01-blocks.md
  - docs/spec/10-expressions-and-operators/02-operators.md
  - docs/spec/11-control-flow-and-patterns/04-exhaustiveness.md
  - docs/spec/08-generics-and-traits/02-traits.md
  - docs/spec/10-expressions-and-operators/04-optionals.md
  - docs/spec/12-errors-and-panics/00-errors-and-panics.md
  - docs/spec/07-variables-and-references/02-value-semantics-and-handles.md
  - docs/spec/05-declarations/04-shared-structs.md
  - docs/spec/13-modules-and-packages/01-modules.md
  - docs/spec/15-concurrency/04-select.md
  - docs/spec/16-lifetimes-and-disposal/00-lifetimes-and-disposal.md
  - docs/spec/09-marks/01-marks-and-the-data-rule.md
  - docs/spec/14-persistence/00-persistence.md
  - docs/spec/17-programs-and-the-host/04-values-at-the-boundary.md
---

You will feel at home with the types. Here is a small program, with what a TypeScript reader would ask about it:

```ista
type Status = "open" | "paid"                     # a union of literals

struct Invoice { id: String, total: Int, status: Status = "open" }

fn unpaid(invoices: Array<Invoice>) -> Array<String>:
  const open = invoices.filter(fn invoice: invoice.status == "open")  # fn, not =>
  open.map { it.id }                              # `it` is the one parameter
```

The last value of a function is what it returns.

## The same

- Union types, literal types, and narrowing after a test.
- Traits go by shape, as interfaces do. You never write `implements`.
- Generics, `keyof`, and types computed from others.
- Template strings in backticks: `` `Hi ${name}` ``.
- `?.` and `??`, and spreading with `...`.
- `async` and `await`. A call without `await` is already running.

## Different

| In TypeScript | In Istalang |
| --- | --- |
| `const x = 1`, `let x = 1` | the same, but `const` is deep |
| `null`, `undefined` | `none` only |
| `string \| null` | `String?` |
| `number` | `Int` of any size, or `Float` |
| `x => x * 2` | `fn x: x * 2` |
| `{ id: "a" }` | `Invoice{id: "a", total: 5}`, or `struct{id: "a"}` without a name |
| `{ ...a, id: "b" }` | `Invoice{...a, id: "b"}` |
| `new Map([["a", 1]])` | `["a": 1]` |
| `cond ? a : b` | `if cond: a else: b` |
| `switch` | `match`, which must cover every case |
| `throw`, `try`, `catch` | return a `Result`, and pass a failure on with `?` |
| `Promise.race([…])` | `await select:` |
| `class` | a `struct`, and functions that take `self` |
| `import { a } from './b'` | `from './b' import a` |

Blocks are made by indentation, as in Python.

## What will trip you

### Braces are code, not an object

`{ a: 1 }` in an expression is a block. An object needs a name before it, or the word `struct`:

```ista statements
const invoice = Invoice{id: "a", total: 5}
const size = struct{width: 10, height: 20}
const half = div(size.width, 2)
```

### Assigning makes a copy

Two variables never share an object or an array:

```ista statements
const first = [1, 2]
let second = clone(first)
second.push(3)
const kept = first.length()    # 2: first is still [1, 2]
```

To share something that changes, use a [shared struct](/concepts/values-and-handles/).

### `==` compares contents

`[1, 2] == [1, 2]` is true, and so it is for structs. There is no `===`.

### Conditions are `Bool`

An empty string and `0` aren't false. Write `if name != "":` or `if name is not None:`.

### Dividing gives a `Float`

`7 / 2` is `3.5`. For a whole number use `div(7, 2)`.

### A forgotten promise is an error

TypeScript lets you call an async function and forget it. Here the call would be stopped at once, so the compiler refuses:

```ista error 5025
ista async fn close(id: String):
  sendReceipt(id)
  await archive(id)
```

Await it, or keep it: `const sending = sendReceipt(id)`. It then runs until your function returns.

### There are two kinds of `async`

`live async fn` waits in memory, like yours. `ista async fn` is saved at every `await`, and can wait for days. [Durable and live code](/concepts/durable-and-live/) says which to write.

### Types aren't erased

JSON from outside is checked against your types, so there is no `as Invoice` that hopes for the best:

```ista
fn read(text: String) -> Result<Invoice>: json.parse<Invoice>(text)
```

Nor is there an `any` that switches checking off. `any(Priced)` is a value of some type that has what `Priced` asks for.

## Next

- [A tour of the language](/start/tour/)
- [Processes and views](/concepts/processes-and-views/), if you come from React or Vue.
- [Call it from your own code](/how-to/node-host/): programs compile to a JavaScript module.
