---
description: inferred `using` clauses — a function writing none takes the context its body's calls need, as __caller is taken today; read before changing how a function's context is computed, provided or shown
owner: inferred-contexts lead
status: active
applies_to: compiler (parser, binder, checker, lowering, editor), examples/hosted-app
last_verified: 2026-12-21
last_updated: 2026-12-21
tags: [context-params, checker, spec]
---

# Inferred contexts: design

Evidence: `research/checker-contexts.md`. Language: spec §6.1, Context parameters and The caller.

## Rule (spec §6.1)
- A function, method or static that writes no `using` clause takes the context its body needs. That
  is each field a call in it needs and that nothing nearer inside the body provides, with the type
  that call needs. "Nearer" means a `Using{…}` block or a lambda's clause.
- It applies through calls: a call to a function whose context is inferred needs that context.
- Functions that call one another in a cycle take theirs together, as the least fixpoint.
- Exported functions are inferred too. A written clause is never inferred: it is the function's
  whole context, apart from `__caller`. Writing one is how an author pins a signature against
  versioning surprises, or moves an error to the function itself.
- `__caller` is one inferred field like any other. A body reading it needs `__caller: Caller?`. A
  call always provides it itself, with its caller's key, so it never reaches the caller's own
  context. This keeps §6.1's rule that a function's own `__caller` provides nothing.
- Errors:
  - A body needing one name as two types is a compile error at the function. It names both calls,
    for example "'f' needs 'view' as 'StateSetup' (state, line 4) and 'StateReader' (s, line 9)".
  - A provider of the wrong type is 5554 at the call, as today. The provider is a `Using` or a
    lambda's clause nearer than the function, or the function's own written clause.
  - `main`, a start or an extern whose inferred context isn't empty is 5552. It is reported at the
    first call that brings in the field.
- A function whose type is needed while its own context is still being inferred has no answer. For
  example, it is passed as a value inside its own cycle. That is a compile error asking for a
  written clause, as recursion asks for a written result today.

## Shape in the compiler
- **Holder.** Every function and lambda has a binder entity for its `__context`, which no text
  names. Lambdas already have `lambdaContextEntity`; named functions gain its counterpart. Frames
  and provisions bind it whether the clause is written, inferred or empty. Lowering passes nothing
  for an empty context.
- **Body checking never waits on a callee's inferred context.** It goes the way an open lambda
  context does today (`mayProvide`, `whenHeldSolved`):
  - The function's own frame, when it writes no clause, is open. It records what each call needs
    from it (name, type, call) and reports nothing.
  - A call to a function whose context is inferred records the call's providers, meaning each
    nearer frame's names and types, and its edge to that callee. Its 5554 check waits until the
    context is solved.
  - Binding treats a function writing no clause as taking a context, so a struct spread
    `f(...s)` fills whatever it infers. The fit is checked once the context is solved.
- **Solving.** `closedSets` runs over the recorded edges. Each function starts with its own
  needs, and each call edge carries its callee's needs minus what that call's nearer frames
  provide. One entry closes one strongly connected component. Then come the conflict check (same
  name, two types) and the deferred 5554 checks, which record provisions for lowering.
- **One `__caller` rule.** The checker decides whether a function takes `__caller`, from its
  solved context. The parser's `readsCaller` text scan and the syntactic `bindsCaller` checks are
  removed.
- **The `'context parameters'` table** gets a structural `equal`, so an edit that leaves an
  inferred context the same cuts off there. It also gets the cyclic stand-in that the rule above
  turns into the "write a clause" error. Incremental header reuse no longer depends on the body.
- **Lowering** is unchanged at call sites, which already read `checker.contextParameterOf` and
  the recorded provisions. Frames bind the holder entity instead of a clause node.

## Editor
- Hover and signature help show a function's context, inferred or written, as
  `fn f(…) using{view: StateSetup} -> R`, or `using StateSetup` when a shape spells it. That is how
  an author sees an inferred signature.

## hosted-app
- `Setup` becomes `StateSetup` and `Reading` becomes `StateReader`.
- User code writes no clauses. View functions, setup helpers and named handlers drop their `using`.
- The kit keeps written clauses only where a clause is the contract: `state`, `query`, `computed`,
  the reads, and the trait requirements.
- The compile-error tests in `phases.test.ts` still hold.
  - Most still fail at the misuse.
  - A view function that only reads now fails where `mount` takes it, as decided.
  - Their messages name the new shapes.
