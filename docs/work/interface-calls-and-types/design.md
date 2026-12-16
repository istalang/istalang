---
description: final state of interface-calls-and-types — what a start's `calls` means and how it is computed; the shape of an exported constant in the interface
status: active
last_updated: 2026-12-16
---
# Design: interface calls and constant types

Human-approved choices (proposal 28 review, defaults): `calls` replaces `reaches`; coarse
address-taken set (no type filter); a constant carries its root type only.

## Calls

**Meaning.** A start's `calls` lists the host externs some run of it may execute, at any depth,
including through function values another start, a constant or an initializer stored in state.
Sound, over-approximate. A function only named as a value is not called. *By origin*: what the
start's own execution tree runs (what it spawns, the jobs it delegates, values it calls), not what
an activation it rides in serves for other starts (their jobs, spawns, timers): no job-server root.

**Edges** (on the optimized Definition, which the interface already reads):
- *Call edges*: `call` with an instance callee; a start's `function` and `encode`; a type's
  `dispose` and `encoder`; context-constant initializers and every other position the runtime runs.
- *Name positions*: `closure`'s instance, a closure value in a constant. These feed the
  address-taken set, never a call edge. `start.target` is neither (counted as named, every start's
  target would run at any value call).
- Letting go of a function value runs its captures' disposers by runtime type, which nothing
  static names where the value goes. Where a start's code holds a value that may carry a function
  reaching a disposable (`reachesDisposable`, at any depth of its type's parts), every type a closure
  is made capturing joins (read where each closure is made: a shared entry's frame or dictionaries).
  Rooting every type's `dispose` in every start was rejected: the prelude's waits dispose by calling
  what waits, so every start would call every value.
- Dictionary items: a slot is read as a call or a name; the role comes from the reading instruction.
- The per-instruction table (`operandsOf` / `instanceUse` / `SlotUse`) carries the role, so a new
  instruction declares it where it declares its operands. Table positions get the same role
  distinction without listing instruction shapes in the analysis.

**Invocation sites**: a `call` whose callee is a value; a call of a native extern with a parameter
whose declared type is a function type (derived from the extern entry's signature, never a list:
`spawn`, `runtime._isolated`, `_called`, `_jobCalled`, test-only `spawnCrashingEveryAwait`; `_keyOf<F>`
reads its argument and is not one). A `rebound` call counts as a value call, which covers
`testing._bind<F>` without redeclaring it; the property test catches any missed native.

**Address-taken set**: every function the Definition names in a name position, memoized per
Definition.

**Fixpoint** per start: the closure of call edges from the start; if it contains an invocation
site, the address-taken set joins the roots and the closure continues (one more pass suffices since
the set is joined whole). Interface: the host externs among the called functions, sorted.

**Contract**: `definition/analysis/` gains the called-set analysis beside `reached.ts`;
`reachedFromStarts` keeps answering "what a build narrowed to these starts ships" (names included,
since a named function's code must ship) and loses the interface role (its banner says so).
`InterfaceStart.reaches` → `calls`; `interfaceFormat` stays version 1 (no programs exist). Spec §17.3's "the host's externs it
may call at any depth" stays, naming state-carried function values.

**Property**: every extern (std native or host) a run invokes is in the start's called set.

## Constant types

**Shape** (`definition/formats/interface.ts`):
```
constant   = { type: KeyType, schema, value, annotations, locations }
annotation = { type: KeyType, schema, value }
```
`type`/`schema` are built by `describedInterface`'s existing `typed(type, 'write')`, so the named
types land in `types.write` and every part's type is derivable through `$ref`s. No per-part types.

**Refusal**: the export walk's `member` case writes a union member only where the checker's JSON rule
gives the union a codec (an optional, or a union of literals; `checker.json`'s derived forms). Any
other union part fails the build where it is written, with that rule's diagnostic; no second rule.

**Functions**: a function part is written as its start key, so its write-direction schema is a string,
not `{}`.

The silent `?? { kind: 'null' }` fallback in `exportedConstant` becomes `unreachable`; one way to get
a start key (`startableOf`).

## Out of scope

`any(Trait)` values in constants (5026): proposed to the human as a todo item by the root lead.
