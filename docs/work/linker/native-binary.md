---
description: compiling a Definition to machine code through LLVM IR, on top of a native runtime — what the Definition already gives a backend, what works against native code, the use cases worth it, and the changes our code and design need; read before proposing native compilation or changing the Definition for a backend
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-12-06
last_updated: 2026-12-06
tags: [runtime, executors, native, llvm, codegen, definition, performance]
---

# Native binary

LLVM IR generated from a Definition and linked against the native runtime (`native-interpreter.md`), so code runs as machine code while the runtime keeps segments, commits, the heap and natives. It needs the native runtime first: generating code is the smaller part of the work.

## What the Definition already gives

- **Monomorphized and closed.** Every generic is compiled per instantiation, every call has one function-table target, and an `any` type is an enum closed over the program, called through a `switch` (definition.md, Decisions). There is no runtime type dispatch to emulate.
- **Linear register code with explicit control flow.** `jump`, `branch`, `switch` and `return` map onto LLVM basic blocks.
- **Typed registers** (IR v4, definition.md). Every register has a type entry, and every type entry states its representation and lifetime class, so a backend can unbox integers and floats and lay structs out by their entries.
- **Explicit suspension.** A stopped frame always stands at a `park`, kept as its label and registers (`definition/instructions/suspension.ts`). Each function becomes a state machine entered by that label, its registers spilled to the frame at each `park` and held in SSA values between them.
- **Explicit lifetimes.** `letGo` stands on every exit path (`definition/instructions/lifetimes.ts`). Destruction points are known ahead of time.
- **Primitive operations as instructions.** Arithmetic, comparison and conversion of `Int`, `Float` and `String` are operations every backend writes inline (`definition/instructions/primitive-ops.ts`), as codegen does in JavaScript; every other extern is a call by its typed key (`definition/keys/extern-key.ts`).
- **Natives never call back into code** (architecture.md, Decisions), so the boundary has no re-entrancy.

## What works against native code

- **`Int` has arbitrary precision** (spec §3.4). It needs a small-integer fast path that checks for overflow and promotes to a bignum.
- **Value semantics** (§7.2). Values are immutable and copied on assignment, and `==` and map keys compare structure. That needs reference counting with copy-on-write, and `foundation/language/values/` ported exactly.
- **Collection after every instruction** (README, What every executor keeps). Compiled code that lets go of a disposable value must reach the collector before going on.
- **Whole-snapshot commits.** Faster code doesn't make a commit cheaper; a program that computes and awaits often needs delta snapshots.

## Use cases worth it

Native code pays only when CPU time between commits outweighs a commit:
- **Batch data jobs:** backfills, migrations, reconciliation, re-indexing. Hours-long runs resume after a crash or deploy, and parsing and transforming between checkpoints is pure CPU.
- **Financial computation:** ledgers, billing runs, settlement. `Decimal`-heavy arithmetic, with segments that re-run identically.
- **Simulations and persistent game worlds:** each entity a durable instance, game logic per tick.
- **Control logic** in robotics and automation, on top of what the native interpreter already gives there.

It is no use for I/O-bound work, and none on Workers: isolates run no OS binaries. Cloudflare Containers can, but give up the isolates' density and cold start.

## Stages

1. **Boxed values.** Generate from today's Definition with every register a tagged value and primitive operations inline. This proves the state machines and snapshot compatibility against the conformance suite.
2. **Unboxed values.** Integers and floats unboxed by their registers' types, structs laid out by their type entries, direct calls between functions that can't suspend. The Definition already carries the types; this needs no IR change.

## Changes to our code and design

Everything `native-interpreter.md` lists, then **delta snapshots** in the runtime and the store, so a commit writes what changed.

The checker, lowering and the Definition need no change.
