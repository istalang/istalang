---
description: ways to run a Definition beyond today's JavaScript backend (codegen) — a native interpreter and a native binary — with what each gains, the use cases each enables and what each changes in our code and design, plus why durability is snapshots and not memory dumps; read before proposing a new runtime target or changing how the runtime runs code
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-11-30
last_updated: 2026-11-30
tags: [runtime, executors, definition, durability, performance, ideas]
---

# Executors

Ideas and their notes, not a plan: nothing here is scheduled. Today a Definition runs as one JavaScript ES module generated from it (`src/codegen/`, docs/arch/codegen.md), on any JavaScript host. One doc per further executor:

- `native-interpreter.md`: the runtime rewritten in Rust or C, interpreting the Definition.
- `native-binary.md`: machine code from LLVM IR generated from the Definition.

The JavaScript interpreter and the plan to generate JavaScript beside it are archived (`docs/work/done/linker/`): codegen replaced the interpreter. Hosting on Cloudflare Durable Objects, sketched there over the interpreter, would be a plan of its own over live runs, whenever it is scheduled.

## What every executor keeps

Durability is the language's core promise (spec §14). An executor is another way to run a Definition, never another lowering:

- **The Definition stays the deployed unit.** It is kept by content hash and validated when loaded, and every instance is pinned to it for life (docs/arch/definition.md).
- **Frames stay data.** An `ista` frame is a frame record: its registers and the IR label it parked at, numbered as the Definition numbers them, the snapshot's own shape (docs/arch/codegen.md, Entries). Each commit writes the snapshot through the `InstanceStore` (`runtime/store.ts`, `runtime/host/durable-world.ts`).
- **A segment re-run computes the same.** `now()` is the segment's start, random draws are counted in the snapshot and extern constants are pinned (spec §17.2, §19.2). `crashEveryAwait` checks this (§18).
- **Disposal happens where lowering says.** Lowering places every hold and let-go; the run counts and disposes what loses its last holder, and a disposal that runs code is a call made before the execution goes on (docs/arch/runtime.md, Holders and disposal).

Keep these, and a snapshot one executor commits is one any other resumes.

## Why snapshots, not memory dumps

A Go or Rust binary can checkpoint its whole process (CRIU-style) and restore it later. A dump saves a process. A snapshot saves the program's state, in a form the language defines.

| Concern | Process memory dump | Istalang snapshot |
| --- | --- | --- |
| Resuming elsewhere | Needs the same binary, OS, kernel features and CPU architecture; a rebuilt binary can't read an old dump | Canonical JSON pinned to a Definition by hash; any runtime resumes it, and old instances finish on their own code after a deploy |
| When state is saved | Any moment: mid-syscall, mid-write, holding a lock | Only at commit points; a crash between them re-runs the segment from the last commit |
| The outside world | Dead sockets, file descriptors, threads, TLS sessions and timers | Externs and futures: a host call's future is the host's to resolve (docs/arch/boundary.md); a host resource is a `resource` object behind a handle |
| Time and randomness | The clock jumps; deadlines in the heap are stale | Segment start time, counted random draws, pinned extern constants; timers are data the host wakes on |
| Size | The whole address space, garbage and allocator state included | Only what can't be derived: frames and reachable objects, so millions of waiting instances fit a store |
| Granularity | One process per dump | Many instances per runtime, each persisted alone; spawned children are instances of their own |
| Safety checks | None | Deploy checks host extern signatures across deploys; waking checks the snapshot against its Definition |
| Operations | Opaque bytes | `inspect` with `waitingAt` and source spans, `retry`, `terminate` with disposal |
| Crash testing | Impractical | `crashEveryAwait` runs every segment twice and panics if they differ |

A dump is better when any code must be checkpointed, when commits would cost too much, and for compute-heavy batch jobs checkpointed rarely. A native executor that dumped memory would keep the speed and lose every row above, so each executor here keeps the snapshot model.

## The executors

| | JS codegen (today) | Native interpreter | Native binary |
| --- | --- | --- | --- |
| Runs code by | One generated ES module per Definition, which the JS engine compiles | An instruction loop in Rust or C | Machine code from LLVM IR |
| Runs on | Node, or any JS host with `node:crypto` (Workers under `nodejs_compat`) | Any OS and architecture the runtime builds for; embeddable through a C ABI | The same, per target |
| Gains | The reference semantics; inline primitive operators, no per-instruction dispatch | No Node, a small static binary, fast cold start, embeddable | The most CPU, unboxed values once registers are typed |
| Enables | Workflow engines, I/O-bound agents, durable actors on JS hosts | Edge and IoT, robotics and lab automation, mobile and desktop embedding, durable CLI tools | Batch data jobs, financial computation, simulations and game logic |
| Changes to existing code | A host adapter per platform | A conformance spec, JS-defined std semantics settled, a host ABI, a runtime seam for tests | The native interpreter's, plus typed registers in the Definition |
| New code | None | Large: the runtime and the std natives | The largest |

Speed only matters when CPU time between commits outweighs a commit's cost. For I/O-bound work, such as API glue, agents waiting on models or humans, and most workflows, store latency dominates and codegen is enough.

## Shared prerequisites

1. **An executor contract.** What compiled code may ask of the run (the `rt` an emitted module is instantiated over, `runtime/run/`) and the entry shapes it is written in (docs/arch/codegen.md) are, today, one backend's internals. A second executor needs them written down as its contract.
2. **A conformance suite.** Run `test/corpus/`, the runtime tests and the std `.test.ista` suites against every executor. Add golden vectors for `foundation/language/values/` (`==`, map keys, order), canonical JSON, and the text of `Int`, `Float`, `String` and `Decimal`.
3. **Std semantics defined by JavaScript, settled in the spec.** The `strings` module takes "JavaScript's names", `regex` expands `$1` "as JavaScript does", `strings.utf16Length` counts as JavaScript does, JSON keys sort in UTF-16 order (§17.4), and a primitive's text is JavaScript's `String(value)`. A non-JS executor must match them bit for bit.
4. **Delta snapshots,** for executors that make segments compute more. Each commit encodes and writes the whole snapshot (`runtime/host/durable-world.ts`), so large state makes every `await` costly whatever runs the code.

## Suggested order

1. A native interpreter, once a use case needs no-Node deployment or embedding.
2. A native binary on top of the native runtime, once a use case is CPU-bound between commits; then typed registers.
