---
description: inferred `using` clauses — a function writing none takes the context its body's calls need, as __caller is taken today; read before changing how a function's context is computed, provided or shown
owner: inferred-contexts lead
status: active
applies_to: compiler (parser, binder, checker, lowering, editor), examples/hosted-app
last_verified: 2026-12-22
last_updated: 2026-12-22
tags: [context-params, checker, spec]
---

# Inferred contexts: design

Evidence: `research/checker-contexts.md`. Language: spec §6.1, Context parameters and The caller.

## Rule (spec §6.1)
- A function, method, static or local function that writes no `using` clause takes the context its body needs. That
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
  - A body needing one name as two types is a compile error at the function (5558). It names both
    calls by their callees: "'f' writes no 'using' clause, and its calls need 'view' as
    'ReactiveSetup' ('state') and as 'ReactiveRunner' ('s')".
  - A provider of the wrong type is 5554 at the call, as today. The provider is a `Using` or a
    lambda's clause nearer than the function, or the function's own written clause.
  - An extern takes none. `main` and a test suite, which the host calls, take `__caller` and the
    optional fields their bodies need, which the host gives as `none`; a field `none` can't stand
    for is 5552 at the first call that brings it in.
- A host starts no function whose context, written or inferred, holds a field `none` can't stand
  for (§17.3).
- A function named as a value carries its inferred context in its type; a call through the value
  takes it where the value is called (§6.4), never through the function naming it, so such a call
  brings nothing into that function's context. Inference follows direct calls only: a call through
  any value, whatever context its type writes, needs nothing of an open frame, so what it takes is
  provided around it (5553 otherwise; `throughValue`, `throughWrittenValue` in
  invalid-inferred-contexts.ista). Chosen by the human over inferring through values, which would
  type values solved while solving and bring back cycles, and over today's split by how the value
  was typed.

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
Every body is checked in two passes (`constructs/declarations/body-passes.ts` `BodyPasses`): a
function's, a constant's initializer, a context constant's, a function's defaults.
- **Provisional:** today's check on declared readings.
  - A function writing no clause has an open frame: a field a call needs that no nearer frame
    provides is recorded as a need (name, type, call), and nothing is reported for it. A read of
    `__caller` is a need too.
  - A call to a callee whose declared context is `inferred` records an edge: the callee, the
    call's substitution, and the names and types its nearer frames provide. It binds as taking a
    context, captures nothing and records no provisions for it.
  - A function named as a value is typed with its written context, an inferred one as none, and
    recorded: no type waits on a solution.
  - An inferred witness counts as fitting its requirement: conformance never reads a solved
    context, so a recursive impl never reaches its own body.
  - Its reports are set aside (`entries.tentatively`). Every type read off a body (an inferred
    result, a constant's type) is read from it, unless it typed a named function's value other than
    solved: then from the final pass (`BodyPasses.typed`).
  - Nothing it decides lands in a memo entry the final pass reads: whatever a provisional reading
    changes is keyed by the pass, or not cached.
- **Final:** today's check with every context solved, read as if written. 5553, 5554, provisions,
  captures, the flow and lowering work as for written clauses. A module check judges each
  inferred witness a function's calls choose against the requirement (5101 at the call,
  `witness-contexts.ts`), one rule over a body's made calls, run for every body kind.
- **Reuse:** the final pass is the provisional body, its reports re-emitted, when no inferred
  context mattered to it. That holds when it recorded no need, every edge's callee solved to
  nothing but `__caller`, no edge spread a struct into its callee, and every named function's
  value was typed as solved. This is a check on recorded facts. Bodies outside context-using code
  are checked once.

### Solving
- `closedSets` runs over the provisional records, and one entry closes one strongly connected
  component.
- An edge inside its own component reads the member's items that `closedSets` passes in, never
  the solved table, so plain mutual recursion never reaches the cyclic stand-in.
- A function's items are its own needs. An edge carries the callee's solved needs, substituted by
  the call's type arguments, minus what that call's nearer frames provide and minus `__caller`.
- The solved table then reports:
  - the conflict (same name, two types), at the function, naming both calls;
  - 5552 for `main` or a suite needing a field `none` can't stand for, at the first call bringing
    it in, its context then the error type.
- No provisional pass reads a solved context, so solving never reaches itself in a plain program.
  Only a type read off a final pass (an inferred result naming a function needing a context as a
  value) can lead back into it: the solved table's stand-in then reports 5559, "write a clause",
  and `closedSets` takes a generic cyclic option for its edges table, so such a cycle never
  re-enters an entry without a stand-in.

### Edge cases
- **Lambdas** infer nothing. One writing no clause takes the clause of the type it is expected as
  and reads any other field from around it, so its needs flow up to the named function holding it.
  The expected clause is a cap on what it takes, never an error: `Using{a} { Using{b} { both() } }`
  and `ns.map(fn(n): draw(n))` read past it. Rejected: reporting a field past the cap at the
  lambda, which breaks both; and inferring a context for a lambda with no expected type, which would
  make `f()` a value call lacking it. Taking only the fields used would read the same values and
  add a wrap per lambda.
- **Local functions** infer as a module's do, from their own body alone (P7). Their provisional
  frame is open with records of its own (`ContextRecords.locals`, kept by the pass of the body they
  are written in, whichever kind it is), which solving reads as any function's; their final pass
  reads the solved context, which their type carries. A call by the name, parenthesized or not, is a
  direct call: an edge, though the name holds a value (`value-calls.ts` `localCalled`). Passed, the
  Fitting rule judges them: a field the expected type doesn't give is 5560 at the value.
  - A named function's context is the whole of what its calls take, written or inferred: providers
    around a local function's declaration are not its (`providingFrames`), a call through a value in
    it included. A lambda is the form that captures them.
  - One typed as a value in a result inferred from it takes that type from the final pass, as a
    module's function named as a value does (`typesValuesAsSolved`).
  - One in an annotation's value infers none, annotations being checked once, solved: its call
    reports 5553, and it writes a clause.
  - Rejected (P5): inferring only for one never called directly, leaving another's needs to its
    encloser. A use elsewhere then changed what it read, silently, and a handler calling a local
    helper did not compile.
- **A callee with an open clause** (`using C`, a type parameter) is read at its instantiation. A
  call naming `C` a struct needs its fields as any other call does, so the caller's open frame
  infers them (`openedNamed` in inferred-contexts.test.ista). A call leaving `C` a type parameter
  has no fields to need: it is filled only by a spread (5557), as for a written caller.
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
  `fn f(…) using{view: ReactiveSetup} -> R`, or `using ReactiveSetup` when a shape spells it. That is how
  an author sees an inferred signature.

## hosted-app
- `Setup` becomes `ReactiveSetup` and `Reading` becomes `ReactiveRunner`.
- The kit's `computed.ista` and `state.ista` become the std module `/std/reactives`
  (`src/stdlib/reactives/`): the graph, `State`, `Field`, `Editable`/`Reactive`, `EditTarget`, `ReactiveScope`,
  `ReactiveSetup` and `ReactiveRunner`. The query side stays in the kit, built on it.
- The query side leaves `ReactiveScope`: std's `ReactiveScope` holds the graph and the states alone. The kit's
  `queries.ista` holds a mount's `Queries` (answers, what was asked, each query's ask) in the scope's
  graph, made beside it (`queries(scope)`, `next(scope)` on a remount). A view's setup provides both
  as two context names, `view` and `asking`: the kit's shape `ViewSetup { view: ReactiveScope, asking:
  Queries }`, which `mount` provides and every view-taking type writes. `query` takes `ViewSetup`;
  `state` and `computed` take `ReactiveSetup`, which a `ViewSetup` provides. A view function writing
  no clause takes `asking` from its `query` calls only.
- User code writes no clauses. View functions and setup helpers drop their `using`.
- The kit keeps written clauses only where a clause is the contract:
  - `state`, `computed` (`ReactiveSetup`) and `query` (`ViewSetup`);
  - the reads: `op_call` of `State` and `Computed`, `read`, `_read` and `valueOf`;
  - the trait requirements: `Encoded.toJson`, `Drawn.drawn`, `Prop.handle` and
    `Component.handle`;
  - the function types the kit takes (computed's `eval`, `runs`' handler, `Action.act`, `echo`'s
    value, `mount`'s view).
- A closure that reads is stored as a `Thunk<T>` (/std/reactives) and read through `eval()`, whose
  clause is written, so its caller infers; a call through the value brings nothing in (§6.1
  *Inferring*). `Action`'s `handle`, appkit's `perform` and the kit's `_unasked` write none.
- A local function writes no clause either, whatever `view` its encloser has (`query`'s `keyed` and
  `unanswered`, showcase's `submit`), unless it reads through a stored closure it calls as a value
  (`/std/reactives`' `refresh` and `value`).
- A trait implementation writes no clause: the generated components' `toJson` and `handle`, and the
  kit's `drawn`s.
- The compile-error tests in `phases.test.ts` still hold.
  - Most still fail at the misuse.
  - A view function that only reads now fails where `mount` takes it, as decided.
  - Their messages name the new shapes.
