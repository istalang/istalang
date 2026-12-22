---
title: Methods and static functions
description: A function whose first parameter is called self can be called with a dot, on any type, from the file that declares the type or one that imports the function.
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

`x.name()` finds, in this order: a field, then a method. Methods are looked for in your file, in what it imports, and in the module that declares the type of `x`. So importing a type brings its own methods along. A method that another module adds to someone else's type must be imported by name:

```ista
from '/std/strings' import toUpperCase

fn shout(text: String) -> String: text.toUpperCase() + "!"
```

A field that holds a function is called the same way. If the type has both a field and a method of that name, write `(x.save)()` for the field.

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
