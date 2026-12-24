---
title: Operators for your own types
description: An operator such as + or < is a function with a fixed name. Declaring it for a type of your own makes the operator work there, as for amounts of money or a list read by key.
references:
  - docs/spec/10-expressions-and-operators/02-operators.md
  - docs/spec/06-functions/02-methods-and-static-functions.md
  - docs/spec/08-generics-and-traits/04-built-in-traits.md
---

An amount of money has a currency beside its number, so it is a struct. With ordinary functions, adding three amounts reads from the inside out, and nothing in it looks like a sum:

```ista
from '/std/decimal' import Decimal

struct Money { amount: Decimal, currency: String }

fn plus(left: Money, right: Money) -> Money:
  Money{...left, amount: left.amount + right.amount}

fn bill(goods: Money, shipping: Money, fee: Money) -> Money: plus(plus(goods, shipping), fee)
```

Ista lets you write `goods + shipping + fee`, by giving the function another name.

## `+` is a function

`a + b` calls the function `op_add(a, b)`. Numbers have it already, and you declare it for `Money` in the file of `Money`:

```ista
fn op_add(left: Money, right: Money) -> Money:
  if left.currency != right.currency: panic(`${left.currency} and ${right.currency} don't add`)
  Money{...left, amount: left.amount + right.amount}

fn bill(goods: Money, shipping: Money, fee: Money) -> Money: goods + shipping + fee
```

`total += fee` works now too, since it is short for `total = total + fee`. Each operator has its function, and a [trait](/reference/traits/) by which generic code asks for it:

| Operator | Function | Trait |
| --- | --- | --- |
| `+` `-` `*` `/` `%` `**` | `op_add` `op_subtract` `op_multiply` `op_divide` `op_remainder` `op_power` | `Addable` `Subtractable` `Multipliable` `Divisible` `Remaindering` `Powerable` |
| `-x` | `op_negate` | `Negatable` |
| `<` `<=` `>` `>=` | `op_compare` | `Comparable` |
| `&` `\|` `^` `~` | `op_bitAnd` `op_bitOr` `op_bitXor` `op_bitNot` | `Bitwise` |
| `<<` `>>` | `op_shiftLeft` `op_shiftRight` | `Shiftable` |
| `x[k]`, `x[k] = v` | `op_index`, `op_setIndex` | `Indexable`, `IndexAssignable` |
| `x(…)` | `op_call` | none |
| `==`, `and`, `or`, `not`, to build a condition | `op_equal`, `op_and`, `op_or`, `op_not` | none |

`==` already works on every type, by comparing the contents, and no function gives it another answer. A type can only make it build something, [as below](#conditions-as-values). `=` can't be changed at all. There are no new operators, and `*` always binds tighter than `+`, so a line can be read without knowing its types. `in`, `for` and `Type(x)` call functions as well, which [Traits the language uses](/reference/built-in-traits/) lists.

## Ordering

One function serves all four comparisons, so they can't contradict each other. It gives a negative number if the left side comes first, a positive one if the right side does, and 0 if neither:

```ista
fn op_compare(left: Money, right: Money) -> Int:
  if left.amount < right.amount: -1 else: if left.amount > right.amount: 1 else: 0

fn cheaper(a: Money, b: Money) -> Money: if a < b: a else: b
```

It also lets a list of `Money` be sorted with `sort()`.

## Mixed types

The two sides may have different types, and the types choose the function. This one multiplies an amount by a number:

```ista
fn op_multiply(left: Money, times: Int) -> Money: Money{...left, amount: left.amount * times}

fn threeOf(price: Money) -> Money: price * 3
```

`3 * price` is still refused. It would be another function, with the `Int` on the left.

## Reading and writing by key

`stock["lamp"]` calls `op_index`, and an assignment to it calls `op_setIndex`. The second changes the value, so it takes [`&`](/reference/references/):

```ista
struct Stock { counts: Map<String, Int> }

fn op_index(self: Stock, product: String) -> Int: self.counts.get(product) ?? 0
fn op_setIndex(self: &Stock, product: String, count: Int): self.counts[product] = count
fn Stock.default() -> Stock: Stock{counts: [:]}

fn afterSale() -> Int:
  let stock: Stock = ["lamp": 4]
  stock["lamp"] -= 1
  stock["lamp"]                          # 3
```

`["lamp": 4]` builds a `Stock` because the type also has a `default`: the compiler starts from that and sets each key. This happens when the program runs, so such a value can't be a `const` outside a function.

What `op_index` gives is a copy, made by your function. This grid keeps all its cells in one list and gives a row of them. Changing that row would leave the grid as it was, so it is refused:

```ista error 5311
struct Grid { width: Int, cells: Array<Int> }

fn op_index(self: Grid, row: Int) -> Array<Int>:
  self.cells[row * self.width..(row + 1) * self.width]

fn clear(grid: &Grid): grid[0][0] = 0
```

With an `op_setIndex` beside it, you take the row out, change it and put it back: `let row = grid[0]`, then `row[0] = 0` and `grid[0] = row`. If your `op_index` gives a list that the value still holds, the first step is `let row = clone(grid[0])`, [as with any list](/reference/copies/).

If the keys are a fixed list of names, a [parameter that is one of them](/reference/member-parameters/) makes each readable with a dot as well. Here `row.name` works, and `row.nmae` is an error:

```ista
struct Row { cells: Map<String, String> }

fn op_index<K in "name" | "city">(self: Row, key: K) -> String: self.cells[key]

fn label(row: Row) -> String: `${row.name}, ${row["city"]}`
```

An assignment works the same way: with an `op_setIndex` whose key is such a parameter, `row.name = "Ada"` calls it. If the value only holds a handle to what it changes, as a form's draft does, `op_setIndex` may take it without `&`, and then a `const` can be written through too.

## Conditions as values

A database filters rows by a condition it reads as text, so the program has to build that text rather than compare anything. A type can say that its `==`, `<`, `and`, `or` and `not` do so. Here a column records what it is compared with:

```ista
struct Column<T> { text: String }

fn op_equal<T: Stringable>(self: Column<T>, value: T) -> Column<Bool>:
  Column{text: `${self.text} = ${value}`}
fn op_less<T: Stringable>(self: Column<T>, value: T) -> Column<Bool>:
  Column{text: `${self.text} < ${value}`}
fn op_and(self: Column<Bool>, other: Column<Bool>) -> Column<Bool>:
  Column{text: `${self.text} and ${other.text}`}

fn cheapRed(color: Column<String>, price: Column<Int>) -> String:
  const filter = color == "red" and price < 20
  filter.text                            # color = red and price < 20
```

- The functions stand in the file of the type, and none may give a `Bool`. So `if color == "red":` is an error, because nothing was compared.
- The type has only the operators it declares. `price > 20` is an error here, since there is no `op_greater`; `op_lessOrEqual` and `op_greaterOrEqual` are the other two. `!=` uses `op_equal` and then `op_not`.
- The column may stand on either side: `20 > price` reads as `price < 20`.
- A `Bool` on the left of `and` and `or` still decides first. With `wanted: Int?`, the condition `wanted == none or price == wanted` is `true` when nothing is wanted, so a filter can be left out.

## Calling a value

With `op_call`, a value of your type is called like a function. It suits a function that comes with settings:

```ista
struct Discount { percent: Int }

fn op_call(self: Discount, price: Int) -> Int: price - div(price * self.percent, 100)

fn example() -> Int:
  const sale = Discount{percent: 20}
  sale(50)                               # 40
```

It stays a struct. Where a function is expected, wrap it: `prices.map { sale(it) }`. If the last parameter of `op_call` is a function, a [block](/reference/trailing-lambdas/) can follow the value, as in `Panel{title: "Leave"} { … }`.

## In generic code

The traits of the table are conditions like any other. `T: Addable` allows `+` on a `T`:

```ista
fn sum<T: Addable>(first: T, others: Array<T>) -> T:
  others.reduce(first) fn(sum, item): sum + item
```

It adds numbers, and `Money` too, because `Money` has an `op_add`.
