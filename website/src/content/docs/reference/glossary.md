---
title: Glossary
description: The words of these docs that have a meaning of their own in Ista, each in one sentence with a link to the page that explains it.
---

A word here means the same on every page. The link leads to the page that explains it.

## Running

- **[Build](/concepts/versions/)**: One compiled form of a program, which its instances stay on.
- **[Commit](/concepts/awaits-and-commits/)**: The moment durable code is saved, at every `await`.
- **[Extern](/concepts/host/)**: A function or value that the program declares and the host provides.
- **[Frozen](/concepts/errors-and-panics/)**: How a panic leaves an instance: standing still at its last save, until someone retries or ends it.
- **[Host](/concepts/overview/)**: The application that runs a program, gives it functions and keeps what it saves.
- **[Instance](/concepts/overview/)**: One running piece of durable work, with its own memory and name.
- **[Job](/concepts/durable-and-live/)**: Live work that durable code hands over with `runtime.delegate`, and whose result is saved.
- **[Key](/reference/externs/)**: The name by which a host finds a function, made of its file, its name and its parameter types.
- **[Panic](/concepts/errors-and-panics/)**: The stop that a bug causes.
- **[Segment](/concepts/awaits-and-commits/)**: The code from one commit to the next, saved whole or not at all.
- **[Setup](/reference/testing/)**: A function that prepares for a test, runs it, and tidies up after it.
- **[Spawn](/concepts/instances-and-messages/)**: To start a new instance from durable code.
- **[Store](/concepts/overview/)**: Where a host keeps what is saved.
- **[Suite](/reference/testing/)**: A function that lists tests.
- **[Waypoint](/reference/testing-instances/)**: A name for a place where an instance waits.

## Values

- **[Cleanup](/reference/disposal/)**: What happens to a value once nothing holds it, such as a timer that stops.
- **[Future](/reference/futures/)**: A value that arrives later.
- **[Handle](/concepts/values-and-handles/)**: A value that leads to one shared thing, so each copy leads to the same one.
- **[Hold](/concepts/lifetimes/)**: To keep a value alive, as a variable or a field does.
- **[Holder](/concepts/lifetimes/)**: A function that keeps many values alive until it goes itself.
- **[Inbox](/concepts/instances-and-messages/)**: A queue of messages inside an instance.
- **[Inert](/reference/sendable-values/)**: Holding nothing that needs cleanup.
- **[Reference](/reference/references/)**: The caller's own variable, passed with `&` for the length of one call.
- **[Resolver](/reference/awaitables/)**: What answers a wait.
- **[Sendable](/reference/sendable-values/)**: Able to go to another instance, because it is complete by itself.
- **[Shared struct](/reference/shared-structs/)**: A struct made with `new`, whose copies all lead to the same fields.
- **[Slot](/reference/slots/)**: A place for one value, where senders and takers wait.
- **[Value](/concepts/values-and-handles/)**: Data that is copied when you give it away, such as a number, a text or a struct.

## Types and code

- **[Annotation](/reference/annotations/)**: A value attached to a declaration with `@`.
- **[Associated type](/reference/associated-types/)**: A type that belongs to another type and is read from it, as `NumberField.Data`.
- **[Closure](/reference/closures/)**: A lambda together with the variables it remembers.
- **[Condition](/reference/type-conditions/)**: What a type parameter must be, as `T: Comparable` says.
- **[Context parameter](/reference/context-parameters/)**: A value that a function takes from around its call, with `using`.
- **[`exactly`](/reference/type-conditions/)**: The condition of being this very type and no other.
- **[`extends`](/reference/type-conditions/)**: The condition of having these functions or fields.
- **[`in`](/reference/type-conditions/)**: The condition of being one member of a union.
- **[Lambda](/reference/closures/)**: A function written in place, such as `fn n: n * 2`.
- **[Literal type](/reference/literal-types/)**: A type with one value, such as `"draft"`.
- **[Mapped type](/reference/mapped-types/)**: A struct type made from the fields of another.
- **[Mark](/concepts/durable-and-live/)**: The word `ista` or `live` before a function, which says what kind of code it is.
- **[Module](/reference/modules/)**: One file.
- **[Narrowing](/concepts/types/)**: Knowing a smaller type for a variable after a test.
- **[Optional](/reference/optionals/)**: A type with `?`, whose value may be `none`.
- **[Overload](/reference/overloads/)**: One of several functions with the same name.
- **[Pack](/reference/packs/)**: A type parameter that stands for a list of types.
- **[Package](/reference/packages/)**: A folder with a `package.ista`.
- **[Pattern](/reference/patterns/)**: What a `case` or `is` compares a value with, naming its parts.
- **[Shape](/reference/shapes/)**: A list of fields that a struct must store.
- **[Trailing block](/reference/trailing-lambdas/)**: A function in braces after the call it is given to.
- **[Trait](/concepts/types/)**: A list of functions that a type must have.
- **[Type argument](/reference/generics/)**: The type put in the place of a type parameter, such as `Int` in `Array<Int>`.
- **[Type parameter](/reference/generics/)**: A type left open in a declaration, such as `T`.
- **[Union](/concepts/types/)**: A type whose values are those of several types, such as `Int | String`.
- **[Variant](/reference/enums/)**: One of the forms that an enum's value can take.
- **[`within`](/reference/type-conditions/)**: The condition that every value of the type is one of these.
