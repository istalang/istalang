---
title: Annotations
description: An annotation attaches a value to a declaration, for the compiler, a library or a tool to read.
references:
  - docs/spec/05-declarations/05-annotations.md
  - docs/spec/05-declarations/01-top-level-declarations.md
  - docs/spec/11-control-flow-and-patterns/02-field-loops.md
  - docs/spec/17-programs-and-the-host/03-host-interface.md
  - docs/spec/17-programs-and-the-host/04-values-at-the-boundary.md
  - docs/spec/18-testing/00-testing.md
next:
  - how-to/json
  - reference/computed-types
  - reference/testing
---

```ista
from '/std/json' import JsonName, JsonSkip

struct User:
  login: String

  @JsonName{"user_id"}
  id: Int

  @JsonSkip
  cache: Map<String, Int> = [:]
```

An annotation is a struct value with `@` before it. It stands before what it describes, on the line above or on the same line. Its values must be known while compiling, as for a top-level `const`.

## Built in

| Annotation | On | Does |
| --- | --- | --- |
| `@JsonName{"…"}`, `@JsonSkip`, `@JsonBigInt` | fields | changes the [JSON](/reference/externs/#values-as-json). From `/std/json` |
| `@Suite{"…"}` | a function | a [test suite](/reference/testing/) |
| `@Waypoint{"…"}` | a statement that waits | names the place, for tests and operators |
| `@Warn{"…"}` | a function | warns wherever it is used |
| `@BlocksRelease` | beside `@Warn` | a release build refuses each use |
| `@MustUse{"…"}` | a struct or an enum | ignoring such a value is an error, with your text |
| `@OnUnmet{message: "…"}` | a trait | what to say when a type doesn't meet it. `{Self}` is the type |
| `@OnEmpty{"…"}` | a type alias | what to say when a [computed type](/reference/computed-types/) allows nothing |
| `@AliasFor{"…"}` | a function without a body | [another name](/reference/overloads/#another-name-for-a-function) for a function |

```ista
@OnUnmet{message: "{Self} can't be shown: declare 'fn render(self: {Self}) -> String' beside it."}
trait View:
  fn render(self: Self) -> String

@Warn{"Use 'chargeCard' instead."}
fn charge(amount: Int) -> Int: amount
```

In a hint's text, `{T}` is a type parameter and `{{` a plain brace.

## Your own

Any struct will do. It can stand on fields, functions, structs, enums and constants, once each. It can't hold an `any` value.

A host can read them from a [built program](/tools/cli/), for example to draw a form from a struct's fields.

## Reading one

`annotation<A, S, K>()` gives the annotation of type `A` on field `K` of `S`. `annotation<A, S>()` gives the one on `S` itself. Both give `none` when there is none:

```ista
struct Label { text: String }

struct Settings:
  @Label{"How often to try again"}
  retries: Int
  region: String

fn labels<S: {}>() -> Array<String>:
  [for K in keyof(S): annotation<Label, S, K>()?.text ?? K]

fn example() -> Array<String>: labels<Settings>()     # ["region", "How often to try again"]
```

It is worked out while compiling and costs nothing when the program runs. See [Field loops](/reference/computed-types/#looping-over-fields).

`annotation<TypeName, S>()` gives the name of a struct or an enum, without your writing one.
