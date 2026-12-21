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

### One context, two readings
A function's context has two readings, and every consumer is assigned to one of them:
- **Declared** (`declaredContextOf`), safe during any body check:
  - `{kind: 'written', type}` for a written clause;
  - `{kind: 'inferred'}` for none, which means not yet known and is never read as "takes none";
  - absent only for a function that can take no context, such as an extern.
  - It is one shared function in the context module. `resolve/index.ts`' private
    `declaredContextOf` moves there; it is not a second function of that name.
- **Solved** (`contextParameterOf`): the struct type, after solving. For a written clause it is
  the written one, plus `__caller` where the body reads it. For an inferred one it is the
  solution. It is a memo table with a structural `equal` and a cyclic stand-in, so a cycle reaching
  it gives the "write a clause" error, never a broken invariant.

Consumers:
- **Declared:** in the provisional pass (Two passes over a body), a callee's context as binding
  (`applicability.ts` `takesContext`, the `'@'` key), candidate noting (`captureProviders`) and
  provisioning (`context-provisions.ts` `calleeContextOf`) read it; and conformance, where an
  inferred witness counts as fitting.
- **Solved:**
  - the same three in the final pass;
  - function values, `function-values.ts:40`, and the fit, `contextFitOf`;
  - the final pass's judgement of the inferred witnesses its calls choose;
  - lowering: `declared-types.ts`, `closed-calls.ts`, `frames.ts`, `starts.ts`,
    `trait-objects.ts`;
  - the editor and type text.

### One holder
- `contextEntity(function | lambda)` generalizes `lambdaContextEntity`. It is the binder variable
  that holds the whole `__context` of every function and lambda, and no text names it.
- A written clause's names (`using{g: G}`) and its `as c` bind through it.
- The parser's synthetic `__context` Parameter (`implicit-contexts.ts`) is deleted, and so is
  `frames.ts`' `SignatureParameter.node` special case. Frames and provisions see one shape.
- Lowering passes nothing for an empty context.

### Two passes over a body
A function's body is checked in two passes, both in `FunctionChecks`:
- **Provisional:** today's check on declared readings.
  - A function writing no clause has an open frame: a field a call needs that no nearer frame
    provides is recorded as a need (name, type, call), and nothing is reported for it. A read of
    `__caller` is a need too.
  - A call to a callee whose declared context is `inferred` records an edge: the callee, the
    call's substitution, and the names and types its nearer frames provide. It binds as taking a
    context, captures nothing and records no provisions for it.
  - An inferred witness counts as fitting its requirement: conformance never reads a solved
    context, so a recursive impl never reaches its own body.
  - Its reports are set aside (`entries.tentatively`), and an inferred result is read from it.
  - Nothing it decides lands in a memo entry the final pass reads: whatever a provisional reading
    changes is keyed by the pass, or not cached.
- **Final:** today's check with every context solved, read as if written. 5553, 5554, provisions,
  captures, the flow and lowering work as for written clauses. It judges each inferred witness its
  calls choose against the requirement (5101 at the call).
- **Reuse:** the final pass is the provisional body, its reports re-emitted, when no inferred
  context mattered to it. That holds when it recorded no need, every edge's callee solved to
  nothing but `__caller`, and no edge spread a struct into its callee. This is a check on recorded
  facts. Bodies outside context-using code are checked once.

### Solving
- `closedSets` runs over the provisional records, and one entry closes one strongly connected
  component.
- An edge inside its own component reads the member's items that `closedSets` passes in, never
  the solved table, so plain mutual recursion never reaches the cyclic stand-in.
- A function's items are its own needs. An edge carries the callee's solved needs, substituted by
  the call's type arguments, minus what that call's nearer frames provide and minus `__caller`.
- The solved table then reports:
  - the conflict (same name, two types), at the function, naming both calls;
  - 5552 for `main` or a start with a non-empty solution, at the first call bringing in the field,
    its context then the error type.
- A cycle of reads through a provisional body, such as a function value inside its own cycle,
  reaches the solved table's stand-in and reports "write a clause". `closedSets` takes a generic
  cyclic option for its edges table, so such a cycle never re-enters an entry without a stand-in.

### Edge cases
- **Lambdas and local functions** with no clause and no expected context take no context of their
  own. They read their enclosing function's frames lexically, so their needs flow up to the named
  function. A lambda stored and called later still needs the enclosing provider.
- **A callee with an open clause** (`using C`, a type parameter) has its `C` solved from the
  call's providers at check time, as today. Where a field would have to come from the caller's own
  open frame, the call is an error asking the caller to write a clause: an open need can't be
  inferred.
- **`__caller`** is one inferred field: a read is a need. Every call provides it itself, so it
  never propagates. The binder binds it in every named function's context pattern; the context
  parameter declares only the targets its type holds. `readsCaller`, `holdsCaller` and the
  parser's text scan are deleted.
- **Incremental:** the header is a function's identity, and its context is a checked fact, not a
  syntax one. `reuse.ts`' context-presence rule goes away with the synthetic Parameter. An edit
  that changes only a callee's body re-solves its callers' contexts through the table's
  dependencies, and `equal` cuts off an unchanged solution.
- **Architecture:** `architecture.md`'s checker phase contract states that a signature's solved
  context depends on bodies through the call-graph solve. P2 makes that change.

## Editor
- Hover and signature help print a function's solved context through `usingText`
  (`types/text/function-spellings.ts`), as
  `fn f(…) using{view: StateSetup} -> R`, or `using StateSetup` when a shape spells it. That is how
  an author sees an inferred signature.

## hosted-app
- `Setup` becomes `StateSetup` and `Reading` becomes `StateReader`.
- User code writes no clauses. View functions, setup helpers and named handlers drop their `using`.
- The kit keeps written clauses only where a clause is the contract:
  - `state`, `query`, `computed` and `field`;
  - the reads: `op_call` of `State` and `Computed`, `read`, `_read` and `valueOf`;
  - the trait requirements: `Encoded.toJson`, `Drawn.drawn`, `Prop.handle` and
    `Component.handle`;
  - the function types the kit takes (computed's `eval`, `runs`' handler, `Action.act`, `echo`'s
    value, `mount`'s view).
- The compile-error tests in `phases.test.ts` still hold.
  - Most still fail at the misuse.
  - A view function that only reads now fails where `mount` takes it, as decided.
  - Their messages name the new shapes.
