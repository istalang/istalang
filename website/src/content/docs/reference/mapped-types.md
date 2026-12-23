---
title: Struct types from other structs
description: A mapped type is a struct type made from the fields of another, such as the same fields with each one optional. It keeps a form, a patch or a summary in step with the struct it is about.
references:
  - docs/spec/05-declarations/02-structs.md
  - docs/spec/10-expressions-and-operators/05-comprehensions.md
  - docs/spec/19-standard-library/01-prelude.md
next:
  - reference/type-matches
---

A settings page shows a form that may be half filled in. So its data has the fields of `Settings`, but each may be missing:

```ista
struct Settings { retries: Int, region: String }

struct SettingsDraft { retries: Int?, region: String? }
```

Nothing connects the two. When `Settings` gets a third field, the form lacks it and every line still compiles. And the next struct with a form needs a draft of its own.

## A field for each field

A mapped type says how each field follows from another struct's:

```ista
type Draft<S: {}> = { [F in keyof(S)]: S[F]? }

const started: Draft<Settings> = struct{retries: 5, region: none}
```

Read it aloud from the inside of the braces: *for each name `F` among the fields of `S`, a field with that name, whose type is that of `S`'s field, made optional.*

- [`keyof(S)`](/reference/field-keys/) is the names of `S`'s fields, and `F` is one of them at a time.
- `S[F]` is the type of the field `F` in `S`. The `?` after it is what this type changes.
- `S: {}` accepts any struct.

`Draft<Settings>` is therefore `{ retries: Int?, region: String? }`. A field added to `Settings` is in its draft at once, and `started` is then an error until it has one too. `Draft<Order>` needs no further line.

The result is a [struct without a name](/reference/anonymous-structs/), so you build it with `struct{…}`. Defaults and annotations of `Settings` don't come along.

## Some of the fields

Two mapped types are part of the language and need no import. `Pick` keeps the fields you name, and `Omit` leaves them out:

```ista
type Line = Pick<Order, "id" | "total">      # { id: String, total: Int }
type Plain = Omit<Order, "items">            # the same two here

fn line(order: Order) -> Line: struct{id: order.id, total: order.total}
```

They differ when `Order` grows: a new field joins `Plain` and not `Line`. `Pick` refuses a name that `Order` doesn't have. `Omit` accepts it, because then there is nothing to leave out.

## Extra fields beside them

Fields of your own stand before the mapped ones. The names can also come from a list that you write yourself:

```ista
type Stored<S: {}> = { id: String, [F in keyof(S)]: S[F] }
type Bounds = { [K in "low" | "high"]: Int }

const eu: Stored<Settings> = struct{id: "eu-1", retries: 3, region: "eu"}
const bounds: Bounds = struct{low: 1, high: 9}
```

If `S` has an `id` itself, the one you wrote counts.

## Building one

For a known struct you can write each field, as above. A function for any struct doesn't know the names, so it builds the value with a loop. This one turns a draft into settings, with `base` for what is missing:

```ista
fn filled<S: {}>(draft: Draft<S>, base: S) -> S:
  struct{for name, value in ...base: [name]: draft[name] ?? value}

fn settings() -> Settings: filled(started, Settings{retries: 3, region: "eu"})     # retries 5, region "eu"
```

The [field loop](/reference/field-loops/) `for name, value in ...base` goes over the fields of `base`. `[name]: …` gives the new struct a field of the same name, with the value that follows.

Fields of your own come first here too: `struct{extra: 1, for name, value in …}`.

If there is no value to start from, the loop goes over the names of the type. `S[K]` is then a type on which you can call a function. Here it is `default`, which every field must have:

```ista
fn empty<S: { [_]: Default }>() -> S: struct{for K in keyof(S): [K]: S[K].default()}

fn blank() -> Draft<Settings>: empty()        # every field none
```

The default of an optional is `none`, so an empty draft comes out.

## A struct that takes in another's fields

A mapped type has no name of its own, so it can't have methods, and two with the same fields are one type. A declared struct can take in the fields of another with `...S`:

```ista
struct Saved<S: {}> { id: String, ...S }

fn saved() -> Saved<Settings>: Saved<Settings>{id: "s-1", retries: 3, region: "eu"}
fn retries(entry: Saved<Settings>) -> Int: entry.retries
```

All the fields stand side by side, in the braces and when you read them. A struct can take in one other, and gives its own fields no defaults. If both have a field of the same name, as `Saved<Order>` would with `id`, it is an error.
