---
title: Reactive state
description: A state is a value a screen can change. A computed is worked out from states and keeps up by itself. You read both by calling them.
references:
  - src/stdlib/reactives/reactives.ista
  - docs/spec/14-persistence/00-persistence.md
  - website/programs/expense/form.ista
  - skills/istalang/references/apps.md
  - website/src/content/docs/reference/context-parameters.md
---

A screen shows values that change, and other values that follow from them: a total, an error message, whether a button is there. If you update those by hand, sooner or later you forget one. With `/std/reactives` you say how each value follows from the others, once:

```ista
from '/std/reactives' import computed, Computed, ReactiveSetup, state, State

struct Cart:
  price: State<Int>
  count: State<Int>
  total: Computed<Int>
  label: Computed<String>

fn cart() using ReactiveSetup -> Cart:
  const price = state(20)
  const count = state(1)
  const total = computed { price() * count() }
  const label = computed { `${count()} for ${total()} euros` }
  Cart{price, count, total, label}
```

When `count` changes, `total` and `label` are right the next time someone reads them. If you know Vue's `ref` and `computed`, or signals, this is the same idea.

## Read by calling, change with `set`

| To | Write |
| --- | --- |
| read a state or a computed | `count()` |
| change a state | `count.set(3)` |
| hand a state to an input that edits it | `count`, without calling it |
| give an input one field of a struct state | `form.field("email")` |

A computed has no `set`. Change what it follows from.

```ista
fn addOne(count: State<Int>) using ReactiveRunner:
  count.set(count() + 1)
```

## A setup runs once, a computed runs again

This is the one thing to understand about it. There are two kinds of code:

- **A setup** makes the states and computeds. It runs once, when the screen appears. It says so with `using ReactiveSetup`.
- **What reads them** runs again whenever it must: the braces of a `computed`, a drawing, a handler of a click. A function that reads says so with `using ReactiveRunner`.

`using` names what a function needs from whoever calls it. The compiler passes it along, so you don't. [Context parameters](/reference/context-parameters/) has the details.

If you read a state directly in a setup, you would get its first value and never hear of a change. So the compiler refuses it:

```ista error 5554
fn badge() using ReactiveSetup -> Computed<String>:
  const count = state(1)
  const label = `${count()} items`       # read once, in the setup
  computed { label }
```

Move the read into the braces, and it is right:

```ista
fn badge() using ReactiveSetup -> Computed<String>:
  const count = state(1)
  computed { `${count()} items` }
```

The same check stops the opposite mistake, a `state` made inside a `computed`. It would be a new state each time.

:::caution[Watch out]
Make states in the same order every time, never inside an `if`. When a screen is set up again, each state gets its value back by its place in that order.
:::

## Only what is needed is worked out

- A computed that nobody reads never runs.
- One that is read twice runs once, until something it read has changed.
- A computed depends on what it *did* read. In `if paid(): "done" else: total()`, a paid cart doesn't depend on `total`.
- When a computed gives the same value as before, what follows from it isn't worked out again.

So a `computed` costs little, and you can cut a screen into small ones.

## Keep one state for one fact

Store what a person can change, and compute the rest. A list and its filtered form are one state and one computed, not two states:

```ista
fn picker(names: Array<String>) using ReactiveSetup -> Computed<Array<String>>:
  const search = state("")
  computed { names.filter(fn name: search() in name) }
```

Several fields that belong together can be one state holding a struct. An input then edits one field of it:

```ista
struct Contact { name = "", email = "" }

fn contactForm() using ReactiveSetup -> Computed<Bool>:
  const contact = state(Contact{})
  const email = contact.field("email")   # give this to an input
  computed { "@" in contact().email }
```

## Where it runs

`/std/reactives` works out values. It draws nothing. Something must set a component up, read its drawing, and pass on what people type. That is the job of a component library, or of a short loop like the one in [A form that drives a workflow](/tutorials/interactive-form/):

```ista
ista async fn keepShown(person: String):
  const mounted = scope()                                   # holds the states
  const shown = Using{view: mounted} { cart() }             # runs the setup
  while true:
    draw(person, mounted->graph.tracked { shown.label() })  # reads the drawing
    const (key, value) = await edits.receive()
    _ = mounted.edit(key, EditTarget.Whole, value)          # applies an edit
```

This loop is `ista`, so the states are saved with it, and a half-typed form survives a restart. Written as `live`, it would start empty.

In an app that has a component library, you never write these lines. You write the setup, and use `state`, `computed` and what the library draws with.

## See also

- [Processes and views](/concepts/processes-and-views/), for how a screen and a workflow divide the work.
- [`/std/reactives`](/std/reactives/), for every function.
