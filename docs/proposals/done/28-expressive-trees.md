---
description: proposal 28 of docs/proposals — requirements for writing typed trees of values tersely: type inference from the expected type into generic struct literals and collection items, callable structs chosen before their arguments are inferred, a trailing block after a struct literal, a match inside brackets, an interface that tells calls from references, and constant exports that carry types; requirements only, no design; read before changing inference, callable structs, trailing lambdas, match, or the program interface
owner: tech-lead
status: done
applies_to: istalang
last_verified: 2026-12-16
last_updated: 2026-12-16
tags: [proposal, inference, syntax, interface]
---

# Proposal 28: expressive trees

A tree of typed values, such as a UI tree whose node types are generic in what their buttons give back, can't be
written tersely today. Each item below is a requirement observed on main (`b813e4931`).

The examples share these declarations:

```ista
trait Component<E>:
  fn draw(self: Self) -> Array<E>

struct Stat { label: String }
fn draw<E>(self: Stat) -> Array<E>: []

struct Respond<E> { label: String, value: E }
fn draw<E>(self: Respond<E>) -> Array<E>: [self.value]

struct Card<E> { title: String, children: Array<any(Component<E>)> = [] }
fn draw<E>(self: Card<E>) -> Array<E>: self.children.flatMap(fn c: c.draw())

enum Did { Cancel, Done }
```

## 1. Inference from the expected type into generic struct literals and collection items

Where the expected type is known, a generic struct literal should take its type arguments from it, and each item
of a collection literal should be read at the collection's expected item type.

```ista
fn view() -> any(Component<Did>):
  Card{title: "Leave", children: [
    Stat{label: "Days"}
    Respond{label: "Cancel", value: Did.Cancel}
  ]}
```

- **Today:** error 5301, "Every element of a collection literal must have one type: expected Stat, found
  Respond<Did>".
- **It checks only when the root names its type argument:** `Card<Did>{…}`.
- **Related cases:**
  - an argument whose expected type is a generic function's parameter: error 5100, "Can't infer 'S'";
  - the items of an array returned from a block lambda.
- **Built** (tree-inference): a witness generic in a trait parameter meets every instantiation of it, so the
  root's type argument is inferred from the expected type; a misfit item is reported at the item (spec §8.1).

## 2. Choosing a callable struct's `op_call` before its arguments are inferred

A call of a callable struct value should be chosen, and its type arguments inferred, as a call of a function with
the same signature would be.

```ista
struct Panel { title: String }
fn op_call<E>(self: Panel, children: Array<any(Component<E>)>) -> Card<E>: Card{title: self.title, children}

fn view() -> any(Component<Did>):
  Panel{title: "Leave"}([Stat{label: "Days"}, Respond{label: "Cancel", value: Did.Cancel}])
```

**Today:** error 5380, "Which 'op_call' this calls can't be chosen while what it is given is still inferred".
- **Built** (tree-inference): reduced to item 1; a struct literal written as callee or receiver joins its call's
  inference (spec §8.1).

## 3. A trailing block after a struct literal

A struct literal of a callable struct should take a trailing lambda as any call does (§6.5).

```ista
fn op_call<E>(self: Panel, children: fn() -> Array<any(Component<E>)>) -> Card<E>: …

Panel{title: "Leave"} {[
  Stat{label: "Days"}
]}
```

- **Today:** error 2001, "Expected ';', a line break or the end, found '{'".
- **It parses only as `Panel{title: "Leave"}() {[ … ]}`.**
- **Built** (trailing-block-heads): any postfix value operand takes a trailing lambda (spec §6.5).

## 4. A multi-line `match` inside brackets

A `match` should be usable as an item of a collection literal or as an argument, written over several lines.

```ista
fn badges(status: Status) -> Array<String>:
  [
    "Leave"
    match status:
      case Waiting: "waiting"
      case Done: "done"
  ]
```

- **Today:** error 2001, "Expected ',', a line break or ']', found 'case'", together with error 5400 on the
  `match`.
- **The branch must move to a function of its own.**
- **Built** (blocks-in-brackets): inside brackets a body whose next line stands deeper than its header opens an
  indented block (spec §2.1).

## 5. The interface tells calls from references

A program's interface (§17.3) should say, per start, which host externs the start may call. That is separate from
the functions the start only names as values.

```ista
ista async fn submit(by: Viewer, x: Int): record(x)        # calls an extern
fn view() -> Button: Button{run: submit}                    # names `submit`, calls nothing
```

- **Today:** `reaches` for `view` lists `record`'s extern, the same as for `submit`.
- **The result:** a host can't tell from the interface that `view` calls no extern.
- **Superseded** (drop-start-calls): no host needs a per-start list; a start may call any host extern the
  program holds, and the interface lists those once.

## 6. Constant exports carry static types

An exported constant (`--const`) should carry the static type of each part of its value, as the interface already
does for starts.

```ista
struct Page<V> { title: String, view: V }
const home = Page{title: "Home", view: Home{left: 0}}
```

**Today:** the export writes `{"title": "Home", "view": {"left": 0}}` with no type. A host reading it can't tell
that `view` is a `Home`.

- **Built** (interface-calls-and-types): a `--const` export carries its root `type` and `schema`; a part no codec
  can write fails the build.
