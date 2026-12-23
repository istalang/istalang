---
title: Annotations
description: An annotation attaches a value to a declaration, such as a column's name to a field. A library, the compiler or your host reads it, and the declaration itself stays as it was.
references:
  - docs/spec/05-declarations/05-annotations.md
  - docs/spec/05-declarations/01-top-level-declarations.md
---

A database calls a column `customer_name`, and your struct calls the field `customer`. A list of such pairs beside the struct would soon miss a field. An annotation writes the column's name on the field itself, and code that works on any struct can read it there:

```ista
struct Column { name: String }

struct OrderRow:
  id: String

  @Column{"customer_name"}
  customer: String

  total: Int

fn columns<S: {}>() -> Array<String>:
  [for K in keyof(S): annotation<Column, S, K>()?.name ?? K]

fn example() -> Array<String>: columns<OrderRow>()   # ["customer_name", "id", "total"]
```

`columns` [loops over the names](/reference/field-loops/) of the fields. Where a field has a `Column`, it takes the name in it, and else the field's own.

## A value attached to a declaration

An annotation is a struct value with `@` before it. It stands on the line above what it describes, or before it on the same line. The short forms of [structs](/reference/structs/) hold here too: `@Column{"customer_name"}` for a struct of one field, and `@JsonSkip`, without braces, for one that has none.

The compiler checks it like any value, so a misspelled field is an error. The value must be known while compiling: a literal, a constant, a variant of an enum, a struct, or a list of these.

```ista
const buyerColumn = "buyer_name"

struct Sale:
  @Column{name: buyerColumn}
  buyer: String
```

The field's name is written here, because `@Column{buyerColumn}` would mean a field called `buyerColumn`. An annotation can't call a function or join two texts. A constant can call one, `const buyerColumn = columnOf("buyer")`, so do it there and name the constant.

## The ones the language has

| Annotation | Stands on | Does |
| --- | --- | --- |
| `@JsonName{"…"}`, `@JsonSkip`, `@JsonBigInt` | a field | changes how it is [written as JSON](/reference/json-values/). From `/std/json` |
| `@Suite{"…"}` | a function | makes it a [test suite](/reference/testing/). From `/std/testing` |
| `@Waypoint{"…"}` | a line that waits | [names the place](/reference/testing-instances/) |
| `@AliasFor{"…"}` | a function without a body | makes it [another name](/reference/overloads/) for a function |
| `@Warn{"…"}`, `@BlocksRelease` | a function | [warns](/reference/own-messages/) wherever it is used |
| `@MustUse{"…"}` | a struct or an enum | makes [ignoring a value](/reference/own-messages/) an error |
| `@OnUnmet{message: "…"}` | a trait | [words the message](/reference/own-messages/) for a type that doesn't meet it |
| `@OnEmpty{"…"}` | a type alias | words the message for a [type `match`](/reference/type-matches/) without a fitting case |

## Your own

Any struct can be an annotation, and nothing declares it as one. Yours can stand on fields, functions, structs, enums and constants, each at most once in one place. It can't stand on a field of a [struct without a name](/reference/anonymous-structs/), because such a type has no declaration.

An annotation does nothing by itself. Something has to read it: generic code as above, or your host. `ista build --interface` [writes them out](/tools/cli/) for the host, which can draw a form from a struct's labels, for example.

## Reading one

| Write | Gives |
| --- | --- |
| `annotation<Column, S, K>()` | the `Column` on field `K` of `S` |
| `annotation<Table, S>()` | the `Table` on the declaration of `S`, a struct or an enum |

Both give `none` where there is no such annotation. Here the table's name stands on the struct:

```ista
struct Table { name: String }

@Table{"orders"}
struct StoredOrder { id: String, total: Int }

fn everything<S: {}>() -> String:
  const table = annotation<Table, S>()?.name ?? "unknown"
  `select ${columns<S>().join(", ")} from ${table}`

fn query() -> String: everything<StoredOrder>()          # "select id, total from orders"
```

The answer is worked out while compiling, so reading an annotation costs nothing when the program runs.

## The name of a type

Every struct and enum has a `TypeName` that you never write. `annotation<TypeName, StoredOrder>()?.name` is `"StoredOrder"`, without its file and without type arguments. It serves as a default, such as for a table that has no `Table`.
