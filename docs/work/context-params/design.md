---
description: final design of context parameters (`using(...)` clauses) and `__caller` built on them, as hidden type and value parameters — shape, contracts and rules; read before changing context parameters, `__caller`, function-type fitting or hidden parameters
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-12-19
last_updated: 2026-12-19
tags: [design, proposal-24, context, caller, functions]
---

# Context parameters: design

There is one mechanism, layered as sugar: **`__caller` → context parameters → type parameters
and function parameters.** Nothing past the checker learns a new concept.

## Context parameters

**Surface.** A `UsingClause` (entries `{ name?: Identifier, type: TypeNode }`) stands after the
parameter list and before `->`. It stands on function declarations, on function types
(`fn(Int) using(View?) -> R`) and on lambdas. Entries may be unnamed on all three. `using` is a
contextual word, recognised only after a parameter list.

**The checker's record (semantics).**
- A declaration's clause, and `FunctionType.context: Type[]`, are lists of types.
- The context is a new role in `functionSlots`, invariant.
- The checker never stores a struct copy of the clause.

**The hidden pair (derived).**
- A function declaring a clause gets a hidden type parameter `C`, whose condition is the shape
  derived from its clause. It also gets a hidden last parameter `__context: C`.
- A function type or a lambda carries the concrete anonymous struct of its clause in place of `C`.
- `contextFields(types)` is the one memoized constructor of that shape or struct. It is called
  again after substitution. Each field is named by its type's normal-form key, so instantiating
  `using(c: Config<T>)` renames the field.
- Hidden type parameters and parameters are left out of overloads, ranking, signature help, hover,
  inlay hints and type text. One predicate says which ones are hidden.

**Rules, in terms of existing constructs.**
- **Fitting by a subset.** A shape is met by a struct with extra fields (§8.6), and a function
  named as a value instantiates from its expected type (§6.4). So `read` needing `{View?}` fits
  `fn() using(View?, Theme) -> T` with no rule of its own. The clause is a set: order is
  irrelevant.
- **The implicit wrap.** A value already typed `fn() -> T`, or any non-generic value whose clause
  is a strict subset of the expected one, fits by an implicit wrap, as if `fn(): f()` were
  written. It is a `Conversion` modelled on `asyncFitOf`. Lowering builds the wrapper with
  `wrappedClosure`, and `changesLayout` is true for it.
- **Filling at a call.** One helper fills `__context` for both declared calls and value calls. It
  builds the callee's struct literal, and gets each field by exact type from the nearest frame
  (declaration, then lambda, then local `fn`) that has it in its context, walking the shared
  frame walker. A capture is noted through `noteUse` like any local's. If no frame has the type,
  an optional field gets `none`, and any other type is a compile error at the call, naming the
  type.
- **Lambdas.** A lambda takes the clause of its expected type. Its entries are bound by name, or
  through an entity like `it`'s when unnamed.
- **Errors.**
  - Two entries of one type in a clause.
  - A bare type parameter as the type of an entry in a declaration's clause. A function type's
    clause may use one.
  - A clause on a start or an extern.
  - Overloads that differ only in their clause, which follows from hidden parameters taking no
    part in overloads.
- **Run time.**
  - `__context` is an ordinary parameter, so it survives awaits and commits like any frame
    register.
  - An empty struct is not passed.
  - No persisted format changes.

## Providing

`fn using<T, R>(value: T, body: fn() using(T) -> R) -> R` lives in the prelude. Lowering builds
its body, `body({[key(T)]: value})`, the way it builds `clone`'s entry, since no syntax spells the
hidden struct. `using(a) { using(b) { … } }` nests.

## `__caller`

- A function, static or method whose body reads `__caller` (directly or in a nested lambda or
  local `fn`) declares a hidden entry `using(__caller: Caller?)`. Its key and §6.1's key rules
  are unchanged.
- A direct or constrained call (§8.2) to it acts as if wrapped in `using(<the key of the enclosing
  function>) { … }`. This is one rule in the fill helper: at such a call, the call site provides
  `Caller` itself, ahead of any frame.
- A value call fills it from the frames as any context is, and the wrap conversion drops it
  where the value's type has no clause. So a call through a plain function type reads `none`,
  as §6.1 says today.
- What is deleted: the parser's appended `__caller` parameter, the `namedOnly` slot flag, the
  `default` binding pun, and the special cases for "a parameter no text declares".

## Not in scope

- `transient let` stays as it is.
- No example or computed module is ported.
