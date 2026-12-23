---
title: Methods and static functions
description: A function whose first parameter is called self can be called with a dot, on any type.
references:
  - docs/spec/06-functions/02-methods-and-static-functions.md
  - docs/spec/05-declarations/02-structs.md
  - docs/spec/06-functions/04-function-types-and-closures.md
  - docs/spec/08-generics-and-traits/02-traits.md
  - docs/spec/13-modules-and-packages/01-modules.md
next:
  - reference/traits
  - reference/overloads
  - reference/functions
---

```ista
struct Stack<T> { items: Array<T> }

fn Stack.empty<T>() -> Stack<T>: Stack{items: []}

fn push<T>(self: &Stack<T>, esc item: T): self.items.push(item)

fn top<T>(self: Stack<T>) -> T?: self.items.at(-1)

fn example() -> Int?:
  let stack = Stack.empty<Int>()
  stack.push(3)                          # changes stack
  stack.push(5)
  stack.top()                            # 5
```

## Methods

There are no classes. A method is a function declared outside the type, with `self` first.

- `self: Stack` can't change the value. `self: &Stack` can, and the call needs no `&`: write `stack.push(3)`.
- `stack.top()` and `top(stack)` are the same call. With a reference, the second is `push(&stack, 3)`.
- `self` may be any type: `fn shout(self: String) -> String`, `fn total(self: Array<Order>) -> Int`.
- `self` is always given first, never by name.

## Which files can call it

The file that declares the type brings its methods along, so `text.toUpperCase()` works with no import. A method that another file adds to the type must be imported by name. [Modules](/reference/modules/#what-is-visible-without-an-import) has the rule.

A field that holds a function is called the same way, `button.onClick()`. If the type has a field and a method of one name, that call is an error: write `(button.onClick)()` for the field.

## Static functions

`fn Type.name(…)` belongs to the type itself, and is called through it: `Stack.empty<Int>()`. Use one to build values in a meaningful way. Your file sees those declared in it, in the type's module, and in modules it imports.

In generic code, a type parameter works too: `T.default()`, when `T` meets a [trait](/reference/traits/) that asks for it.

## Calling a struct

Declare `op_call` and a value of the type can be called like a function:

```ista
struct Multiplier { by: Int }

fn op_call(self: Multiplier, x: Int) -> Int: x * self.by

fn example() -> Int:
  const double = Multiplier{by: 2}
  double(21)                             # 42
```

It stays a struct. Where a function value is expected, wrap it: `fn(x): double(x)`.

## A method isn't a value

`xs.map(stack.push)` doesn't work. Use a lambda, `xs.map { stack.has(it) }`, or name an ordinary function, `xs.map(double)`.
