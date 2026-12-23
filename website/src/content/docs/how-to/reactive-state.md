---
title: Keep values up to date on a page
description: How totals, messages and buttons follow what a person types. The library /std/reactives works them out again when something they depend on changes.
references:
  - src/stdlib/reactives/reactives.ista
next:
  - std/reactives
  - reference/context-parameters
---

On a page, some values are typed and others follow from them: a total, an error message, whether a button is there. Updated by hand, sooner or later one is forgotten. The library `/std/reactives` lets you say once how each follows:

```ista
from '/std/reactives' import computed, Computed, ReactiveSetup, state, State

struct Cart:
  count: State<Int>
  total: Computed<Int>
  label: Computed<String>

fn cart(price: Int) using ReactiveSetup -> Cart:
  const count = state(1)
  const total = computed { price * count() }
  const label = computed { `${count()} for ${total()} euros` }
  Cart{count, total, label}
```

A **state** is a value that a person can change. A **computed** is worked out from states and from other computeds. After `count.set(3)`, both `total` and `label` are right the next time they are read.

A computed that nobody reads never runs. One that was read runs again only when something it read has changed. If you know signals, or Vue's `ref` and `computed`, this is the same idea.

## Reading is a call

`count()` reads a state, and `total()` a computed. `count` without the parentheses is the state itself, which you give to an input so that it can change it. A computed has no `set`, because it follows from others.

A computed depends on what it did read. In `computed { if paid(): "done" else: label() }`, a paid cart doesn't depend on `label`.

## A setup runs once, a computed again and again

`cart` is a **setup**. It makes the states and computeds, once, when the page appears. `using ReactiveSetup` says that its caller must provide a place for them, as [Context parameters](/reference/context-parameters/) explains.

A value read directly in a setup would be read once and never follow a change. The compiler refuses that:

```ista error 5554
fn badge() using ReactiveSetup -> Computed<String>:
  const count = state(1)
  const label = `${count()} items`       # read once, in the setup
  computed { label }
```

Inside the braces, it is read each time the computed runs:

```ista
fn badge() using ReactiveSetup -> Computed<String>:
  const count = state(1)
  computed { `${count()} items` }
```

A function outside the setup that reads states, such as the handler of a click, says so with `using ReactiveRunner`:

```ista
from '/std/reactives' import ReactiveRunner

fn addOne(count: State<Int>) using ReactiveRunner: count.set(count() + 1)
```

The opposite mistake, a `state` made inside a `computed`, is refused too, since each run would make a new one.

:::caution[Watch out]
Make the states in the same order every time, never inside an `if`. When a page is set up again, each state gets its value back by its place in that order.
:::

## One state for one fact

Only what a person changes is a state. A list and its filtered form are therefore one value and one computed. As two states, you would have to keep them equal by hand:

```ista
fn picker(names: Array<String>) using ReactiveSetup -> Computed<Array<String>>:
  const search = state("")
  computed { names.filter(fn name: search() in name) }
```

## One field of a form

Fields that belong together can be one state that holds a struct. `field` gives one of them to an input:

```ista
struct Contact { name = "", email = "" }

fn contactForm() using ReactiveSetup -> Computed<Bool>:
  const form = state(Contact{})
  const email = form.field("email")      # for an input
  computed { "@" in form().email }
```

The input changes only that field, and whatever reads `form()` follows. A name that `Contact` doesn't have is a compile error.

## Drawing it

The library works out values and draws nothing. A component library, or a short loop of your own, runs the setup, reads what to show, sends it to the page, and puts what a person typed back into its state. In a durable loop the states are saved too, so a half-typed form survives a restart.

[A form that drives a workflow](/tutorials/interactive-form/) has such a loop, whole. [`/std/reactives`](/std/reactives/) lists every function.
