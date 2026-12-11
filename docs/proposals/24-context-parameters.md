---
description: proposal 24 of docs/proposals, not taken (transients stay; proposal 25 treats them as values no analysis can track) — context parameters, a `using(...)` clause on functions and function types filled from the caller's scope and provided by the prelude's `using(v) { ... }`, replacing `transient let` (proposal 13); resolution, lambdas, lowering and what it removes; read before designing values passed implicitly down a call tree, or touching transients
owner: tech-lead
status: archived
applies_to: istalang
last_verified: 2026-12-11
last_updated: 2026-12-11
tags: [proposal, language, functions, transient, context]
---

# Proposal: context parameters

**Not taken.** The human chose to keep `transient`: it passes through code that doesn't know it,
and is otherwise at least as powerful. Proposal 25 (visible copies) keeps copy-on-write, so a
transient needs no restriction there: reads of one kept past code that may write it need `clone`.
Kept for the comparison.

**Motivation.**
- `transient let` (§7.1, proposal 13) exists for one need: a value a call shares with every call
  nested in it, such as the view and current reader `Computed` reads report to
  (`examples/FormBuilder/computed.ista`). React calls it context.
- A transient is a cell any nested activation may write, outside every signature. So no analysis
  can see who reads or changes it, and proposal 25's borrows can't be checked over it without a
  runtime check.
- A context parameter is an ordinary parameter the compiler passes for you. Every use shows in a
  signature, it is borrowed like any parameter, and it lowers to a plain argument.

Prior art: Kotlin's context parameters (`context(v: View) fun f()`, provided by
`context(v) { ... }`) and Scala 3's `using` clauses. Section numbers refer to `docs/spec/`.

## Example

`computed.ista` without a transient:

```ista
struct View { graph: Graph, tick: Int, reader: _Dependency? }
type Eval<T> = inert fn() using(View?) -> T

fn computed<T: Inert>(self: Graph, eval: Eval<T>) -> Computed<T>: ...

fn read<T: Inert>(self: Computed<T>) using(view: View?) -> T:
  _track(self._dep)                       # passes view on
  ...

fn _track(dep: _Dependency) using(outer: View?):
  const current = outer ?? View{graph: dep->graph, tick: dep->graph._tick(), reader: none}
  ...
  fn evaluate(node: _Dependency):
    node->reads = []
    const kept = using(View{...current, reader: node}) { node->refresh() }
    if kept: node->changed = node->graph._tick()
```

Code that reads computeds doesn't change:

```ista
const total = graph.computed(fn(): price.read() * qty.read())   # the lambda has View? in scope
assertEq(total.read(), 42)                                       # no view in scope: none, starts one
```

`evaluate` no longer sets `view` and restores it afterwards: the lambda ends the scope, a panic
included.

## Rules

### 1. Declaring

- A function declares its context parameters in a clause after its parameter list, before `->`:
  `fn f(x: Int) using(v: View?, t: Theme) -> R`. They are bound in the body by name, immutable,
  like any parameter.
- A function type writes the types alone: `fn(Int) using(View?) -> R`, with its marks as usual
  (`inert fn() using(View?) -> T`).
- A lambda gets the clause of its expected type, so `fn(): a.read()` has `View?` in scope with no
  name. It may name it: `fn() using(v: View?): ...`.
- Two context parameters of one type in one clause are a compile error: no call could tell them
  apart.
- A function's own context parameter can't have a bare type parameter as its type
  (`using(x: T)`): what a call resolves to must be fixed by the declaration, not by an
  instantiation. `using(c: Config<T>)` is fine. A function type's clause may (`fn() using(T) -> R`),
  since a lambda takes it at the concrete type its call gives, as `using`'s own does (rule 2).

### 2. Providing

`using` is a prelude function taking a trailing lambda (§6.5), so providing adds no syntax:

```ista
fn using<T, R>(value: T, body: fn() using(T) -> R) -> R
```

`using(v) { ... }` runs the lambda with `v` in scope as a context value of its type, and gives the
lambda's result. Several are nested: `using(a) { using(b) { ... } }`. It is the only way to pass
one explicitly; a call never takes one inline. `using` is built in, since no other code can hand
`body` its context: lowering generates its body, `body(value)`, as IR.

### 3. Resolving

At a call, each context parameter of the callee is filled on its own, by exact type (as `&` is,
§7.3: a `View` never fills a `View?`):

- **Candidates** are the context parameters of the enclosing function and lambdas, a lambda given
  to `using` included. A local variable is never passed implicitly.
- **The nearest wins**, as with shadowing a variable.
- **None found:** a parameter of optional type gets `none`. Any other type is a compile error at
  the call, naming the type.

### 4. Function types

- `fn() -> T` fits where `fn() using(V) -> T` is expected: a function that needs less context
  works where more is provided. The reverse is a compile error.
- The clause takes no part in overload resolution (§6.3): two overloads differing only in it are
  a compile error.

### 5. Async and persistence

A context value is a parameter: an async frame keeps it as it keeps its other parameters, so it
survives awaits and commits with no rule of its own.

## Why

- **Trackable.** Every function that reads the context says so in its type. Proposal 25 checks it
  as a borrowed parameter; a transient would need a runtime exclusivity check.
- **Scoped.** Providing is lexical: no save-and-restore, no state left behind by a panic.
- **No runtime.** It lowers to arguments: no transient scope, no cell, no snapshot format.
- **Familiar.** Kotlin and Scala ship the same feature with the same resolution rules.

## What changes in behaviour

- `transient let` is removed; using it is a compile error.
- Code that used a transient for recursion-scoped state (a memo table, a depth counter) passes it
  through a context parameter, or explicitly.
- Every function an eval passes through must name the context type in its signature
  (`counted(graph, runs, eval: Eval<Int>)`). That is the cost of making it trackable.

## Spec changes

- §6.1: the `using(...)` clause. §6.4: function types and lambdas with a clause, and the fitting
  rule. §6.3: the clause doesn't take part in overloading.
- §7.1: delete *Transient variables*.
- §19: the prelude's `using`.
- `using` stays a plain name: the clause stands only after a parameter list, where no name
  can.
- Proposal 13: its transient half is superseded; getters stay.

## Implementation notes

- Parser: the clause on declarations, function types and lambdas.
- Lowering: `using`'s body, generated as IR.
- Checker: resolving context arguments at calls, the lambda's scope from its expected type, and
  fitting.
- Lowering: context arguments are appended after the explicit ones, in clause order. A plain
  function fitting a context function type needs an adapter that drops the extra arguments.
- Deleted: the transient machinery across the binder, checker, Definition (`places`, `functions`
  tables, ownership validation), codegen and runtime (`runtime/run/executions/transients.ts`,
  `objects/transient-scope.ts`, transients in snapshots).
- Ported: `examples/FormBuilder/computed.ista` as in the Example, and its tests.

## Open questions

- **`src/stdlib/testing/testing.ista` `_metCalls` also uses a transient,** and context parameters
  don't replace it. There, the transient isn't context: it meets a mock's type-erased `_offer`
  per signature, because `Mock<F>` can't name its calls' type (a struct takes no pack). Removing
  `transient` needs that fixed first. The likely route is a type `match` naming the arguments
  (`type ArgsOf<F> = match F: case Fn<infer A, infer _, infer _>: A`), so the mock stores its
  calls typed. This has not been verified.

## Decisions (the human's)

- Replace `transient` with a trackable primitive that solves only the context case.
- The clause stands after the parameter list (`fn f() using(v: View) -> R`).
- No call-site suffix, since it would be ambiguous with trailing lambdas. Values are provided by
  `using(v) { ... }`, a generic prelude function taking a trailing lambda, as Kotlin's
  `context(v) { ... }` is, so providing needs no new syntax.
