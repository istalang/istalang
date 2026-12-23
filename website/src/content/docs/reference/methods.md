---
title: Methods
description: A method is a function called with a dot on a value, such as cart.total(). It gives a type functions of its own, and works for types you didn't write.
references:
  - docs/spec/06-functions/02-methods-and-static-functions.md
  - docs/spec/05-declarations/02-structs.md
  - docs/spec/13-modules-and-packages/01-modules.md
next:
  - reference/operator-functions
---

Ista has no classes. A struct only holds data, and what you can do with it are ordinary functions, so you can add one without touching the type. This cart has a function that builds it, one that changes it and one that reads it:

```ista
struct Item { name: String, price: Int }
struct Cart { items: Array<Item> }

fn Cart.empty() -> Cart: Cart{items: []}

fn add(self: &Cart, esc item: Item): self.items.push(item)

fn total(self: Cart) -> Int: self.items.reduce(0) fn(sum, item): sum + item.price

fn example() -> Int:
  let cart = Cart.empty()
  cart.add(Item{name: "lamp", price: 40})
  cart.add(Item{name: "desk", price: 250})
  cart.total()                           # 290
```

The word [`esc`](/reference/parameter-words/) says that the function keeps the argument, here in the cart's list.

## A function whose first parameter is `self`

The name `self` for the first parameter makes a function a method. It is declared beside the type, not inside it. `cart.total()` and `total(cart)` are the same call.

## A method that changes its value

A method gets its value as a constant. To change the caller's variable, it takes `self: &Cart`, where `&` means the variable itself and not its value. The call has no `&`, but the variable must be a `let`.

There must also be a variable to change. A value that nothing holds is refused, because the change would be lost:

```ista error 5210
fn lost(): Cart.empty().add(Item{name: "lamp", price: 40})
```

`cart?.add(item)` on a cart that may be missing is refused for the same reason: [test it first](/reference/optionals/).

## Getters

A getter is a method that is read like a field, without parentheses. It has `get` before its name, and runs each time you read it:

```ista
fn get isEmpty(self: Cart) -> Bool: self.items.length() == 0

fn label(cart: Cart) -> String: if cart.isEmpty: "Nothing yet" else: `${cart.total()} euros`
```

- It takes only `self`, can't be `async`, and nothing can be assigned to it.
- It isn't a field, so `==`, JSON, patterns and changed copies don't see it.
- On one type, a name is a field, a getter or a method, never two of them.

## Functions of the type itself

`fn Cart.empty()` in the first example belongs to the type and not to a value, so it has no `self`. You call it through the type: `Cart.empty()`. It suits functions that build a value, because the call says what comes out.

## Methods for types you didn't write

`self` can have any type, even one of the language's own:

```ista
fn shout(self: String) -> String: self.toUpperCase() + "!"

fn greeting(name: String) -> String: name.shout()
```

Where a method can be called depends on where it is declared:

| The method is declared | Another file |
| --- | --- |
| in the file of its struct or enum | calls it with no import |
| in any other file, as `shout` for `String` | [imports it by name](/reference/modules/): `from './texts' import shout` |
| on an alias, or on a list such as `Array<Item>` | imports it by name, even from the file that declares `Item` |

You can't declare a method the type already has with the same parameters, such as `fn trim(self: String)`.

## A method isn't a value

A function's name can be passed to another function, but `cart.has` without a call can't. Put the call in [a block](/reference/trailing-lambdas/), where `it` stands for each item:

```ista
fn has(self: Cart, name: String) -> Bool: self.items.some { it.name == name }

fn found(cart: Cart, names: Array<String>) -> Array<Bool>: names.map { cart.has(it) }
```

A value of your type can itself be called like a function, `price(3)`, once you declare [the function for it](/reference/operator-functions/).
