---
description: final design of context parameters (`using{…}` shape clauses, the `Using{…} { … }` provider) and `__caller` built on them, as one packed hidden parameter filled by projection — shape, contracts and rules; read before changing context parameters, `__caller`, function-type fitting or hidden parameters
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-12-20
last_updated: 2026-12-20
tags: [design, proposal-24, context, caller, functions]
---

# Context parameters: design

There is one mechanism, layered as sugar: **`__caller` → context → one hidden struct parameter.**
Context entries are named and resolved by name, like Haskell's implicit parameters and React's
context. Nothing past the checker learns a new concept. Research: `research/` (the human's
revision of 2026-12-20 is in `named-rest.md` and `packed-identity.md`).

## The clause is a shape

- `using` is followed by a shape (§8.6) after the parameter list and before `->`:
  - inline: `fn f() using{g: Graph, theme: Theme?} -> R`;
  - named: `shape Ctx { g: Graph }`, then `fn f() using Ctx`;
  - a type parameter whose condition is a struct shape (`S: {}`), as in `fn() using S -> R`. The
    clause is then the struct `S` is instantiated with, and a lambda of that type binds `S`'s
    fields by name.

  It stands on function declarations, on function types (`fn(Int) using{g: Graph} -> R`) and on
  lambdas. `using` is a contextual word, recognised only after a parameter list.
- In the body, each entry is bound by its field name, immutable, as a parameter is.
- **`as c`** may follow any clause form (`using Ctx as c`, `using{g: Graph} as c`,
  `using S as c`). It binds the hidden `__context` itself as `c`, immutable, and then the fields
  are not bound bare: they are read as `c.g`, as a pattern binds either the whole or its parts
  (`as`, §11.3). `c` can be handed on explicitly with `body(...c)`. It costs nothing, since `c` is
  `__context`. On function types `as` is not allowed. A lambda may write it in its own clause.
- The checker records the clause as a shape: on the declaration, and as `FunctionType.context`.
  The latter is a new role in `functionSlots`, and the prelude's `Fn<…>` gains a `Context` slot,
  so `formVariance` keeps matching it. Field order is irrelevant and duplicate names are an
  error, both by the existing rules for shapes and anonymous structs.

## One hidden parameter, filled by projection

- **The parameter.** A function with a clause takes exactly one hidden parameter, `__context`.
  - Its type is the anonymous struct of the function's own shape, derived from the shape where
    it is needed and never stored.
  - It is a P1 hidden parameter (`isImplicit`), placed first in IR order. One unit in lowering
    decides the parameter layout, and every reader of the layout reads it from there.
  - A function with no clause has no hidden parameter. Adding or removing entries changes the
    type of that one parameter only, never the position of any other parameter.
- **Filling at a call.** One fill helper serves declared calls and value calls. It builds the
  struct literal of the callee's shape, holding only the fields the callee names (a
  projection). Each field is taken **by name** from the nearest provider, innermost first,
  through the shared frame walker:
  - a provider is an enclosing frame's written clause, or an enclosing `Using{…}` block's lambda;
  - a capture is noted through `noteUse` like any local's;
  - the nearest provider of the name shadows every outer one, as any name does. Its value must
    fit the field's type by the ordinary fitting rules, and if it doesn't, that is a compile
    error, never a search further out;
  - if no provider has the name, an optional field gets `none`, and any other field is a
    compile error at the call, naming the field.
- **Reads.** A context read is a field read of `__context`, which lowering already does.
- **Fitting function values.** A function value fits a function type when the type's shape
  implies the value's (§8.6), so a function needing `{g}` fits `fn() using{g, x}`. The
  implicit wrap, as if `fn(): f()` were written, builds the struct the value needs. Fields only
  the value needs get `none` if optional and are a compile error otherwise. It is a
  `Conversion` modelled on `asyncFitOf`; lowering builds it with `wrappedClosure`, and
  `changesLayout` is true for it.
- **Run time.**
  - Each call to a function that has a clause allocates one struct. This includes every direct
    call to a function reading `__caller`. It is an accepted cost, since passing the fields
    unpacked would shift parameter positions, which the packing exists to prevent.
  - `__context` is an ordinary parameter, so it survives awaits and commits.
  - No persisted format changes.
- **Overloads.** Hidden parameters take no part in overloads, so two overloads that differ only
  in their clause clash.
- **Errors.** A written clause on a start or an extern is an error. A hidden one is exempt: the
  host's call fills it with `none`s.

## Providing: `Using{…} { … }`

```ista
struct Using<S: {}> { ...S }
fn op_call<S: {}, R>(self: Using<S>, body: fn() using S -> R) -> R: body(...self)
```

`Using{g: graph, theme: t} { … }` builds a `Using` and calls its `op_call` with the trailing
lambda, as `Panel{title: "Leave"} {[ … ]}` does today (§6.5). The prelude's `using` is plain
`.ista`, and it needs two general rules:
- **Fields spread from a type parameter.** `struct X<S: {}> { ...S }` declares one field per
  field of `S`. A literal `X{a: 1}` infers `S = {a: Int}`, and reads, patterns and copies see
  the fields. This is the same open form as proposal 12's named rest (R4n). One unit infers an open struct
  `S` from named items, and R4n will call that unit rather than add a second one.
- **A struct spread fills a context.** At a call, `...s` with `s` of a struct type whose fields
  meet the callee's clause fills `__context` explicitly. It is the only explicit way to pass
  one.

`Using{a} { Using{b} { … } }` nests. The inner `b` wins by name, and `a` stays reachable.

## `__caller`

- A function, static or method whose body reads `__caller` (directly or in a nested lambda or
  local `fn`) has the hidden entry `__caller: Caller?` in its shape. The key and §6.1's key
  rules are unchanged.
- A direct or constrained call (§8.2) to it acts as if wrapped in
  `Using{__caller: <key of the enclosing function>} { … }`. This is one rule in the fill helper:
  at such a call, the call site provides `__caller` itself, ahead of any frame.
- **A hidden entry never provides.** When frames are searched, only written clauses and
  `Using` blocks count. So a value call reads `none`, as §6.1 says today.
- **Removed from the language:** handing a caller on by name (`who(__caller: __caller)`).
  §6.1's "Only a name gives it" goes, along with its test and the `useCounter`/`useState` idiom.
  The human approved this on 2026-12-19.
- **Deleted:** the `default` binding pun, `namedOnly`, and the remaining `isCallerParameter`
  special cases.

## Requirement on the upgrade work (proposal 10)

An upgrade that changes a function's clause changes `__context`'s struct type. The upgrade must
move that struct's unchanged fields as they are, by name, so a handle in one (a shared `Graph`)
survives. A field added with an optional type is filled with `none`, as a parameter added with
a default is.

## Not in scope

- `transient let` stays as it is.
- No example or computed module is ported.
