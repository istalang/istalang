---
title: Traits
description: A trait is a list of functions that a type must have. It lets generic code call them on any type that has them, such as asking a ticket or a room for its price.
references:
  - docs/spec/08-generics-and-traits/02-traits.md
  - docs/spec/13-modules-and-packages/01-modules.md
---

A shop sells tickets and rooms, and each knows how to work out its price:

```ista
struct Ticket { seats: Int }
struct Room { nights: Int, rate: Int }

fn price(self: Ticket) -> Int: self.seats * 12
fn price(self: Room) -> Int: self.nights * self.rate
```

A total over a list of either should be one function. A [generic function](/reference/generics/) alone can't do it, because most types have no `price` to call:

```ista error 5214
fn total<T>(items: Array<T>) -> Int:
  items.reduce(0) fn(sum, item): sum + item.price()
```

A trait describes what is missing, and a [condition](/reference/type-conditions/) asks for it:

```ista
trait Priced:
  fn price(self: Self) -> Int

fn total<T: Priced>(items: Array<T>) -> Int:
  items.reduce(0) fn(sum, item): sum + item.price()

fn example() -> Int:
  total([Ticket{seats: 2}, Ticket{seats: 1}]) + total([Room{nights: 2, rate: 90}])    # 36 + 180
```

## A list of functions a type must have

`Priced` lists one function, without a body. `Self` stands for the type that will have it: a `Ticket` for tickets, a `Room` for rooms.

A trait has no fields, and its functions have no bodies and no defaults. Code that all such types share is an ordinary generic function, as `total` is.

## Meeting one is having the functions

A type that has the functions **meets** the trait, and nothing declares it. To have that checked where the type is declared, write `implements`:

```ista error 5101
struct Voucher implements Priced { worth: Int }
```

- A function may take more than the trait gives it, or give something narrower. One that takes an `Int?` is fine where the trait passes an `Int`.
- It may have more parameters if they have defaults.
- A list can meet a trait when its items do. With this function in the trait's file, a list of rooms has a price as well:

```ista
fn price<T: Priced>(self: Array<T>) -> Int: total(self)
```

## Reading a value

A `fn get` in a trait asks for something that is read with a dot. A field of that name is enough, and so is a [getter](/reference/methods/):

```ista
trait Named:
  fn get name(self: Self) -> String

struct Guest { name: String }

fn greeting<T: Named>(who: T) -> String: `Dear ${who.name}`
fn example() -> String: greeting(Guest{name: "Sam"})
```

Generic code can only read it. A getter has nothing to write to, and `greeting` doesn't know which it has. A field of a [shared struct](/reference/shared-structs/), which is read with `->`, doesn't count, so such a type declares a getter. To write a field, ask for [a stored one](/reference/shapes/).

## Functions without a value

A sum has to start somewhere, and an empty list has no item to ask. A function on `Self` belongs to the type, so it needs no value. Generic code calls it on `T`:

```ista
trait Summable extends Addable:
  fn Self.zero() -> Self

fn Int.zero() -> Int: 0

fn sum<T: Summable>(items: Array<T>) -> T:
  items.reduce(T.zero()) fn(sum, item): sum + item

fn example() -> Int: sum([1, 2, 3])          # 6
```

## Traits with parameters, and `Self`

A trait can leave a type open, as a struct can. What gives values one by one gives them of some type `T`:

```ista
trait Source<T>:
  fn next(self: &Self) -> T?

struct Countdown { left: Int }
fn next(self: &Countdown) -> Int?:
  if self.left == 0: return none
  self.left -= 1
  self.left

fn nextOr<T, S: Source<T>>(source: &S, other: T) -> T: source.next() ?? other

fn example() -> Int:
  let launch = Countdown{left: 3}
  nextOr(&launch, 0)                         # 2
```

`Self` is the type that meets the trait, here `Countdown`. `T` is what it gives, here `Int`. A call finds `T` from an argument such as `0` or from where the result goes, but not from the condition. The `&` lets a function [change the caller's variable](/reference/references/), since counting down changes `launch`.

## One trait built on others

`Summable` above `extends Addable`, the language's trait for `+`. A type meets `Summable` when it has what `Addable` asks and a `zero` too. Several are joined with `&`:

```ista
trait Ordered extends Comparable & Stringable:
  fn rank(self: Self) -> Int
```

## Where the functions must stand

A function counts for a trait only in the file that declares the type or the file that declares the trait. Were it to count anywhere, one type could have two prices in two parts of a program.

- **Your trait, somebody's type:** declare the function beside your trait, as `Int.zero` is above.
- **Somebody's trait, somebody's type:** you can't join these. Pass a function to code that needs one, as you do with `map`.

If you declare such a function in a third file, it can still be called by name. Where the trait is needed it is passed over, and you get a warning that says so.

## Unions meet a trait when every member does

A `Ticket | Room` has a price, whichever it is. So it meets `Priced`, and the function can be called on it:

```ista
fn either(thing: Ticket | Room) -> Int: thing.price()
fn basket(things: Array<Ticket | Room>) -> Int: total(things)
```

In another file, `thing.price()` needs `Priced` imported, although a call on a single `Ticket` needs no import. Without it, the message is that the union "has no field or method 'price'".

This doesn't work for a trait such as `Comparable`, whose function takes two values of one type: the two could be different members. The rule is the one for [`any`](/reference/any-types/).
