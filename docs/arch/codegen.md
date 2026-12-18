---
description: how a Definition becomes one JavaScript ES module — entry shapes (simple functions, resumable async frames), parks and resumes, lifetime calls per register, inline primitives, transients and traces; read before changing src/codegen or what lowering emits for a backend
owner: toolchain
status: active
applies_to: src/codegen
last_verified: 2026-12-14
last_updated: 2026-12-18
tags: [codegen, backend, frames, javascript]
---

# Codegen

`src/codegen/emit.ts` turns a Definition into the body of one function of the run, `function(rt)`,
which each run instantiates over itself (docs/arch/runtime.md), so the code is made once per
program and shared by every run (`run/compiled/instantiation.ts`). A built module writes the body as
a function of the module (`build/built-module.ts`), so a browser parses it with the module and evaluates
no text; a host in process makes it with `new Function` (`run/compiled/in-process.ts`). The runtime
library a browser loads (`istalang/live`) reaches no emitter, only the calling convention. Lowering
made every decision (ir-first design, target shape); codegen writes what each instruction says and
nothing else.

The code holds every table only it reads, so the run reads the run tables alone
(docs/arch/definition.md, Run tables): a constant is a literal where it is read, or `k<i>`, made and
shared once before any entry (`literal.ts`); dictionaries are `D` and `I` (below); an extern's
native is bound with its signature (`rt.native(i, signature)`), or, for an extern its instances share, once per instance with the signature its closure's dictionary completes (`rt.sharedNative(i, signature, (cl, slot) => D[cl.dictionary][slot])`, `D` holding each type bare, which completes the signature as `externSignatureOf` does, its calls passing the closure last as a code entry's do); a `rebound` passes its register's
type; and the instantiated code states each plain entry's arity beside its entries (`arities`,
`plainArityOf`), so the run reflects on no function.

## Entries

- **Two predicates, two meanings.** Whether a call starts an execution is the Definition's
  `startsExecution` (`definition/tables/functions.ts`), which compiled code's call and `currentCall`
  read, and the run tables keep as the entry's `frame`, which the run's call (`Run.call`) reads.
  How a plain entry is called, its arity, is the code's statement (`plainArityOf`), never the frame's
  absence. Whether an entry is written over a frame record is the
  backend's `runsOnFrames` (`calling-convention.ts`), which only the entry's shape reads. Every
  entry that starts an execution runs on frames; today no other does.
- **Simple entries** are plain functions, `fN(parameters..., cl)`, `cl` the closure they run as
  (`currentClosure`). A shared entry's prologue reads its dictionary's items, `const d =
  D[cl.dictionary]`, where it reads a slot (`dictionaries.ts`): `D` holds each dictionary's items as
  compiled code reads them, `I` each dictionary's instance closure, which the run makes from the
  dictionaries' entries (`instances([entry…])`, dictionary `at` of `entry`), so a table naming one
  finds the closure code holds; a direct call to a shared entry passes it as `cl` (`I[n]` fixed,
  `d[k]` from a slot whose items all run one entry, `cl` its own), the entry derived from the
  dictionary, never stored beside it; a slot read by pass is
  `d[k][rN]`, its `passes` item an array by pass, `rN` the loop's counter. A call leaving parameters out passes them absent, and the prologue computes
  their defaults (`given`).
- **Async entries** are resumable functions over a frame record, `fN(frame)`: registers come back
  from `frame.registers`, and the body is a `switch (pc)` over the instructions. A `park` stops
  where the call is stopping (to its stop landing), else saves its own label (`frame.parkedAt`, an
  IR label, which a snapshot keeps) and jumps to the one case every park leaves through, which saves
  the registers and returns `PARKED`, so code grows with parks plus registers, never their product
  (a save per park overran V8's arm64 branch range at ~500 awaits); the function maps
  that label to its resume case, `instructions.length + label`, a numbering no one else reads, and
  starts at 0 for a frame that hasn't parked yet. The run resumes the frame with
  the position its wait was decided for (`frame.decision`). Frames are data, the snapshot's own
  shape (design decision 3).
- **Register names** (`registers/names.ts`): registers that never hold values at once share one
  name, so a large entry declares few variables, which swc's mangling (it names variables, never
  merges them) makes one letter each. Interference is the optimizer's
  (definition/analysis/register-facts.ts: a write meeting a live register), plus a source and
  destination of one instruction, plus what holds a value at entry. The catch's registers share
  only among themselves (it lists each name once, which holds what one of them owns or nothing), a
  pinned register keeps its own name, and an entry on a frame record keeps one name per register,
  its frame saving them by position. Code compiled in process and a release build share names, so
  every test runs what ships; a debug build names register `n` `rN`, for its reader, and the
  release-forms sweep holds both builds of each form alike.
- **Fuel** (`control/fuel.ts`, §14 *Budgets*): every entry spends a unit of the run's `fuel` as it starts
  running, and every instruction a later one jumps back to spends one as control reaches it, the
  check written inline (`if (--fuel.left < 0) fuel.ranOut();`). Every cycle goes back in instruction
  order, so every loop pays per turn, irreducible or not, and the count is the IR's whichever form
  prints the entry.
- **Recursion** has no depth counter: the host's stack decides, and the run maps a stack overflow
  to the one panic, `A call nests deeper than the runtime allows.` (`runtime/natives/panic.ts`,
  `panicOf`); the spec's floor is 1,000 calls. Its trace starts at the innermost frame standing
  at a `call` (`run/compiled/traces.ts`), since the stack runs out wherever the depth the run began at puts
  it in the cycle, a helper an instruction calls included.

- **Control** is blocks and loops (`control/structured/`) in every entry that runs on no frame
  record and whose control flow is reducible (`definition/analysis/cfg.ts`): Ramsey's "Beyond
  Relooper", each block placed after or under its immediate dominator: a block entered once by an
  arm of the dominator's branch or `switch` under that arm's `if`/`else` or `case`, one entered once
  otherwise right after the dominator's last line, every other wrapped in a labeled block its
  edges `break` out of; a loop's header a labeled `for (;;)` its back edges `continue`. Past a
  nesting depth V8 parses, the entry jumps through `pc` instead. A frame entry, which resumes by
  position, and an irreducible one jump through `pc` in a `for (;;) switch (pc)` instead
  (`control/jumping.ts`), a case only where a line goes somewhere other than the next instruction.
  Either way, one instruction per line.
- **Edges have one seam** (`control/edges.ts`): every control printer writes its edges through the
  `Edges` its line is handed (`to`, `away`, `branch`, `dispatch`), so no printer knows which form it
  prints in. An edge to where finishing the line goes is nothing. The optimizer deletes a `jump` to
  the next instruction before codegen sees it (`compiler/optimizer/transformations/jumps.ts`).

## Lifetimes per register

A register's type gives its lifetime (`definition/tables/type-facts.ts`, `lifetimeOf`): **counted**
registers, every heap value's, get `hold` where a value gains a holder and `letGo`; a new value is
born held by its counted register (the run's builders hold it once unless told the register is
plain, so no `hold` follows a construction); **plain** ones nothing, and no `letGo` names one (the
verifier refuses it), so a let-go is spelled as written. A `letGo` of several registers
is one batched call, as is a `return`'s `releasing`, with its value too in a frame stopping as its
call is disposed (`return STOPPED`); a counted register let go of or moved out is emptied where a
path after reads what it held, so no reader finds what it gave away (`a = letGo(a, b)`, the
runtime's `letGo` giving back nothing): the catch, where an instruction may panic, a let-go codegen
writes, or a `park`, which saves every register (registers/unwinding.ts `readAfter`); any other holds nothing
to let go of, so it is left as it is. A let-go is printed as it stands: the optimizer left it naming
only registers some path reaching it leaves owning (`compiler/optimizer/transformations/exact-releases.ts`). A `copy` that `clone` makes
reads through `cloned`, which gives the value held once more, or in a test build a copy of its own
(proposal 25B, rule 3). A composite constant is pinned as the program is instantiated (`pin`).
`newCell` passes whether its value is counted and whether the cell is (a shared struct's handle may
be plain while the struct it holds is counted), and its `dispose` entry, run as the cell loses its
last holder.

An entry runs inside a `try` whose `catch` hands `unwound` the counted registers that may own where
an instruction may panic (definition/instructions/effects.ts `mayPanic`), and its lend registers, before
rethrowing; one listing none has no `try` (registers/unwinding.ts). A panic a termination passes over (§12)
lets go of what every frame it unwinds through held, which emptying given-away registers makes
exact; any other panic lets go of nothing, the instance frozen as it stood. A runtime helper running
out of the host's stack mid-line is the one panic this doesn't model: no line's own emptyings are
exact then (tracker B267).

## Primitives, places and calls

- Composites are built by the run's builders (`tuple`, `struct`, `variant`, `array`, `closure`), each
  composite's one layout (`definition/values/builders.ts`), never by object literals of their own.
- Primitive operations (`Int` `+`, comparisons, string concatenation, ...; `definition/instructions/
  primitive-ops.ts`) compile to inline JavaScript over the run's representation; an extern lowering
  maps to a primitive (`primitiveOfExtern`) has no native: a call of it is the operation, and a
  function value of it runs an entry that is.
- Places (`load`, `store`, `reference`, `lend`, `endLend`) go through the run (`run/compiled/
  places.ts`), which writes along a path in place where the value is unique
  (`Lifetimes.withPart`); an element step is `{ kind: 'element', key: r<n> }`, built as the line
  runs. A borrowing `load` holds nothing, as lowering loads into an owned register what a write may
  change before the borrow's last use. `endLend` empties its register where a reader follows, and an entry's catch passes
  its lend registers to `unwound` with its counted ones, so a termination ends each open lend once.
- A call of a known entry is a direct call; a call of a function value of up to
  `directCallArities` arguments (calling-convention.ts) goes through the run's `callValue0` to
  `callValue3`, which run a plain entry taking exactly that many at once, with no array
  (`run/compiled/closure-calls.ts`), and any other through `callValue`, as does one handing an
  argument over (`callValue(f, [args], [handed])`), whose callee's entry decides what to hold
  (docs/arch/runtime.md); an async callee starts an execution and gives its future (`Run.start`).
  A register a call hands over (`handed`) is emptied as it is moved in.
- `currentCall` is the frame's execution in async code and `currentExecution()` in simple code.
- `rebound` asks the run (`Slots.rebound`), and writes its register only with an answer, never with
  the run's marker of none (`NOT_REBOUND`); a call that is a start asks nothing, which it learns as
  it enters (`startsHere`), before its prologue may call the function again.
- A transient's cell is shared by function, dictionary and register in the running execution's scope
  (`run/executions/transients.ts`): a call finding one shares it on (`sharedTransient`), one making it shares
  its own (`shareTransient`), and each call's `return` takes back and lets go of its own share
  (`unshareTransient`, spec §7.1). An async call keeps the cells visible where it started until it
  ends, its stop included.
- `emitProgram` takes the order its functions are emitted in: a test's second build of one
  Definition shuffles it, and a snapshot one build commits resumes the same in the other.

## Traces

The code's **debug information** (`program-debug.ts`, `ProgramDebug`) is what only traces,
`waitingAt()` and messages read: which frame each emitted line shows (entry, instruction, whether
it stands at a call; none for a wrapping entry, an `untraced` one (a prelude function private to
it or a `dispose`, the runtime's to call, or one they nest, the language's own machinery, so a panic in it stands where the code
calling it does) or a `rebound`), each function's name, the offsets
its entry and instructions stand at, where its body begins, and each module's line starts. The run
turns a JavaScript stack into the program's trace through it (`run/compiled/traces.ts`), so a panic
names the program's frames, not the module's. After a wait the stack holds only the frames since
the call resumed; the frames awaiting it follow, each at its `park`, read from what the run keeps
for each wait (docs/arch/runtime.md, "Waits"), never from code written per call.

## Release builds

A built module (`build/built-module.ts`) embeds the run tables and the code; a debug build's code
carries its debug information as JSON. `ista build --release` (`releaseModule`) embeds the same tables,
leaves the debug information out, and minifies the whole module with swc (`@swc/core`, a runtime
dependency of the CLI only: the runtime library never imports it). With no debug information the run reads no
stack for a trace, and every trace is empty (spec §12).
