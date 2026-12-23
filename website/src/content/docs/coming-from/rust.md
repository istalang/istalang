---
title: Coming from Rust
description: Enums, match, traits, Result and ? work as you expect, and values are dropped at the end of their block. There is no borrow checker, no lifetimes to write and no impl.
references:
  - docs/spec/00-cheat-sheet/00-cheat-sheet.md
  - docs/spec/11-control-flow-and-patterns/04-exhaustiveness.md
  - docs/spec/08-generics-and-traits/02-traits.md
  - docs/spec/10-expressions-and-operators/02-operators.md
  - docs/spec/12-errors-and-panics/00-errors-and-panics.md
  - docs/spec/07-variables-and-references/02-value-semantics-and-handles.md
  - docs/spec/07-variables-and-references/03-references.md
  - docs/spec/05-declarations/04-shared-structs.md
  - docs/spec/07-variables-and-references/04-sendable-and-inert-types.md
  - docs/spec/15-concurrency/04-select.md
  - docs/spec/16-lifetimes-and-disposal/00-lifetimes-and-disposal.md
  - docs/spec/14-persistence/00-persistence.md
---

You will recognize the ideas, in Python's clothes. Here is a small program, with what a Rust reader would ask about it:

```ista
enum Shape { Circle(radius: Float), Square(side: Float) }   # fields have names

fn area(self: Shape) -> Float:          # no impl block
  match self:
    case Circle(radius): 3.14 * radius * radius
    case Square(side): side * side      # the last value is returned

fn largest(shapes: Array<Shape>) -> Float?:      # Option<f64>
  let most: Float? = none
  for shape in shapes:
    if most is None or shape.area() > most: most = shape.area()
  most                                  # a value, not Some(value)
```

## The same

- Enums whose cases carry data, and a `match` that must cover them all.
- `Result`, `?`, and no exceptions.
- Immutable by default at a function's edge, and `&` where a function may change your variable.
- Traits with associated types and static functions, and generics with conditions.
- What a block holds is dropped when it ends, in reverse order.
- An unused `Result` is reported. Here it is an error.

## Different

| In Rust | In Istalang |
| --- | --- |
| `let x`, `let mut x` | `const x`, `let x` |
| `Option<T>`, `Some(x)`, `None` | `T?`, `x`, `none` |
| `if let Some(x) = found` | `if found is not None:`, and `found` is the value |
| `vec![1, 2]`, `&[T]` | `[1, 2]`, `Array<T>` |
| `i64`, `u8`, … | `Int`, of any size |
| `impl Trait for Type` | write the functions: that's all |
| `dyn Trait` | `any(Trait)` |
| `Rc<RefCell<T>>` | `Shared<T>`, or a `shared struct` |
| `Drop` | a `dispose` function, or `onExit` |
| `drop(x)` | `drop x` |
| `\|x\| x * 2` | `fn x: x * 2` |
| `x.clone()` | `clone(x)` |
| `tokio::select!` | `await select:` |
| `Send` | `sendable` |
| `format!("Hi {name}")` | `` `Hi ${name}` `` |

Blocks are made by indentation, as in Python.

## What will trip you

### Nothing is moved

You can use a value after you have given it away. Structs and arrays behave as if they were copied each time, and the copy is made only when someone writes:

```ista
fn twice(names: Array<String>) -> Int:
  const first = count(names)
  const second = count(names)           # still yours
  first + second
```

`clone` has another purpose here. The compiler asks for it where a write would really copy, so that you see the cost. It isn't needed to pass something twice.

### `&` is only for changing

There is no shared borrow, since passing by value is already cheap and safe. `&` means that the function changes your variable:

```ista
fn addTax(price: &Int): price += div(price * 20, 100)
```

A reference can't be stored or returned, so there are no lifetimes to write.

### A future runs without being polled

Calling an async function starts it. `await` only waits for it:

```ista
ista async fn both() -> Int:
  const first = load("a")               # running already
  const second = load("b")
  await first + await second
```

Dropping its future cancels it, as you are used to.

### A trait is met by having its functions

There is no `impl` to look for, and none to write. The functions must stand in the file of the type or in the file of the trait. That is the same idea as the orphan rule.

### `/` always gives a `Float`

Use `div(7, 2)` for a whole result. It rounds toward zero, as integer division does in Rust.

### A panic freezes instead of unwinding

`panic` runs no destructors. The instance stops where it was last saved and waits for a person, who can retry it. [Errors and panics](/concepts/errors-and-panics/) explains why.

### Memory can outlive the process

An `ista async fn` is saved at every `await`, with everything it holds, and goes on after a restart. So it can hold a `Shared` value or a pending call for a week. [Awaits and commits](/concepts/awaits-and-commits/) says how.

## Next

- [A tour of the language](/start/tour/)
- [Lifetimes and cleanup](/concepts/lifetimes/)
- [Values and handles](/concepts/values-and-handles/)
