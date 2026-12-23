---
title: Context parameters
description: A function lists with using what it needs from around it. Callers provide it once, and every call inside gets it by name.
references:
  - docs/spec/06-functions/01-function-declarations.md
  - docs/spec/06-functions/04-function-types-and-closures.md
  - docs/spec/06-functions/03-overloading.md
  - docs/spec/17-programs-and-the-host/03-host-interface.md
  - src/stdlib/_contexts/_contexts.ista
next:
  - reference/functions
  - concepts/reactive-state
  - reference/closures
---

```ista
struct Theme { accent: String }

fn button(label: String) using{ theme: Theme } -> String:
  `[${label}](${theme.accent})`

fn toolbar(labels: Array<String>) using{ theme: Theme } -> String:
  labels.map(fn(label): button(label)).join(" ")     # button gets toolbar's theme

fn page() -> String:
  Using{theme: Theme{accent: "blue"}} {
    toolbar(["Save", "Cancel"])
  }                                                  # "[Save](blue) [Cancel](blue)"
```

This keeps a value that many functions need, such as a theme, the signed-in user or a database, out of every argument list.

## Taking one

`using{ name: Type }` after the parameters lists the fields. The body reads each by its name. They can't be changed.

- Several: `using{ theme: Theme, user: User? }`. Their order means nothing.
- `using{ theme: Theme } as c` reads them as `c.theme` instead.
- `using Ctx` takes the fields of a [shape](/reference/type-conditions/#shapes) named `Ctx`, and `using S` those of a type parameter. Both are read through `as`.

## Providing one

A call takes each field from the nearest place around it, in the code as written, that has it:

- the function's own `using`;
- a `Using{…} { … }` block;
- a lambda whose expected type has one.

The nearest one wins, and an inner block can replace a field. A field nobody provides is `none` if its type allows it. Otherwise the call is an error:

```ista error 5553
struct Theme { accent: String }

fn button(label: String) using{ theme: Theme } -> String: label + theme.accent

fn page() using{} -> String: button("Save")
```

To hand over a whole context, spread it as the last argument: `button("Save", ...context)`. It must be a [struct without a name](/reference/structs-and-tuples/#structs-without-a-name), as in `...struct{theme}`.

## You can leave `using` out

A function with no `using` takes on what the calls in its body need. So `fn page() -> String: button("Save")` compiles, and `page` itself then needs a `theme`. Your editor shows it.

Write the clause on functions other files use. It fixes what they need, and an unexpected need is then reported inside, not at every caller. `using{}` says "nothing".

Calls through a function value aren't counted. What they need must be provided in sight.

## In function types

`fn() using{ theme: Theme } -> String` is a function that needs a theme. A function that needs less fits there too. A lambda written for such a type needs no clause of its own:

```ista
struct Theme { accent: String }

fn themed(accent: String, body: fn() using{ theme: Theme } -> String) -> String:
  body(...struct{theme: Theme{accent}})

fn button(label: String) using{ theme: Theme } -> String: label + theme.accent

fn page() -> String:
  themed("red") { button("Save") }
```

## Where it can't go

- `main` and test suites can't have a `using` clause. What their calls need must be provided inside them, unless it may be `none`.
- A host can't start a function that needs a field which can't be `none`.
- An `extern` function takes none.
- Two functions that differ only in their context are the same function twice, an error.
